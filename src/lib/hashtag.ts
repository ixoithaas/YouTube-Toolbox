/**
 * Hashtag helpers: input parsing plus a small parser for YouTube's public
 * /hashtag/<tag> page (used as a no-API-key fallback).
 *
 * YouTube hashtags may contain letters (any language), digits and underscores,
 * must include at least one letter, and can't contain spaces or punctuation.
 */
import type { VideoItem } from "./types";

const HASHTAG_RE = /^[\p{L}\p{N}_]{1,100}$/u;

type Json = Record<string, any>;

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Normalise a raw tag ("#ytp", "ytp", " YTP ") into its canonical form, or null when invalid. */
export function normalizeHashtag(raw: string): string | null {
  const s = safeDecode(raw).trim().replace(/^#+/, "");
  if (!HASHTAG_RE.test(s)) return null;
  // A hashtag made only of digits isn't valid on YouTube.
  if (!/\p{L}/u.test(s)) return null;
  return s;
}

/** Extract a hashtag from a full URL, a scheme-less URL, "#tag" or a bare tag. */
export function parseHashtagInput(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;

  let s = raw;
  if (!/^https?:\/\//i.test(s) && /^(?:www\.|m\.|music\.)?youtube\.com\//i.test(s)) s = "https://" + s;

  if (/^https?:\/\//i.test(s)) {
    let url: URL;
    try {
      url = new URL(s);
    } catch {
      return null;
    }
    if (!/(^|\.)youtube\.com$/i.test(url.hostname)) return null;
    const m = url.pathname.match(/\/hashtag\/([^/?#]+)/i);
    return m ? normalizeHashtag(m[1]) : null;
  }

  return normalizeHashtag(raw);
}

/* ─────────────────────────── InnerTube page parsing ─────────────────────────── */

function textOf(field: unknown): string | undefined {
  if (!field || typeof field !== "object") return undefined;
  const f = field as { simpleText?: unknown; runs?: { text?: unknown }[] };
  if (typeof f.simpleText === "string") return f.simpleText;
  if (Array.isArray(f.runs)) {
    const joined = f.runs.map((r) => (typeof r?.text === "string" ? r.text : "")).join("");
    return joined || undefined;
  }
  return undefined;
}

/** "12:34" → 754, "1:02:03" → 3723. Returns undefined for "LIVE" and other non-durations. */
export function parseDurationText(text: string | undefined): number | undefined {
  if (!text) return undefined;
  const m = text.trim().match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);
  if (!m) return undefined;
  return (Number(m[1] ?? 0) || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** "1,234,567 views" → 1234567, "1.2M views" → 1200000, "No views" → 0. */
export function parseViewCount(text: string | undefined): number | undefined {
  if (!text) return undefined;
  const t = text.trim();
  if (/^no views/i.test(t)) return 0;
  const m = t.match(/([\d.,]+)\s*([KMB])?/i);
  if (!m) return undefined;
  const num = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(num)) return undefined;
  const mult = m[2] ? { K: 1e3, M: 1e6, B: 1e9 }[m[2].toUpperCase() as "K" | "M" | "B"] : 1;
  return Math.round(num * mult);
}

const RELATIVE_UNITS: [RegExp, number][] = [
  [/\b(?:years?|yrs?)\b/i, 365 * 864e5],
  [/\bmonths?\b/i, 30 * 864e5],
  [/\bweeks?\b|\bwks?\b/i, 7 * 864e5],
  [/\bdays?\b/i, 864e5],
  [/\bhours?\b|\bhrs?\b/i, 36e5],
  [/\bminutes?\b|\bmins?\b/i, 6e4],
  [/\bseconds?\b|\bsecs?\b/i, 1e3],
];

/**
 * "Streamed 2 years ago" → approximate ISO date. YouTube only gives relative
 * timestamps on the hashtag grid, so the result is accurate to the day at best.
 */
export function parseRelativeDate(text: string | undefined, now = Date.now()): string | undefined {
  if (!text) return undefined;
  const t = text.trim();
  if (!/ago/i.test(t) || /^live\b/i.test(t)) return undefined;
  const m = t.match(/(\d+)\s*([A-Za-z]+)/);
  if (!m) return undefined;
  const unit = RELATIVE_UNITS.find(([re]) => re.test(m[2]));
  if (!unit) return undefined;
  return new Date(now - Number(m[1]) * unit[1]).toISOString();
}

/** Pull the ytInitialData JSON blob out of a YouTube HTML page. */
function extractInitialData(html: string): unknown {
  const marker = html.search(/ytInitialData"?\s*[=:]/);
  if (marker === -1) return null;
  const start = html.indexOf("{", marker);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function collectVideoRenderers(node: unknown, out: Json[], depth = 0) {
  if (!node || typeof node !== "object" || depth > 80) return;
  if (Array.isArray(node)) {
    for (const child of node) collectVideoRenderers(child, out, depth + 1);
    return;
  }
  const obj = node as Json;
  for (const key of ["videoRenderer", "gridVideoRenderer"]) {
    const r = obj[key];
    if (r && typeof r === "object" && typeof r.videoId === "string") out.push(r);
  }
  for (const key in obj) {
    const child = obj[key];
    if (child && typeof child === "object") collectVideoRenderers(child, out, depth + 1);
  }
}

function mapRenderer(v: Json, position: number): VideoItem | null {
  const id = typeof v.videoId === "string" ? v.videoId : "";
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;

  const byline = (v.ownerText ?? v.longBylineText ?? v.shortBylineText) as Json | undefined;
  const channelId: string | undefined = byline?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId;
  const thumbs = (v.thumbnail?.thumbnails as { url?: string; width?: number }[] | undefined) ?? [];
  const sorted = [...thumbs].sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
  const thumb = sorted.find((t) => (t.width ?? 0) <= 640) ?? sorted[0];
  const thumbUrl = thumb?.url ? (thumb.url.startsWith("//") ? `https:${thumb.url}` : thumb.url) : undefined;
  const title = textOf(v.title) ?? "(untitled)";

  return {
    id,
    title,
    channelTitle: textOf(byline),
    channelId,
    publishedAt: parseRelativeDate(textOf(v.publishedTimeText)),
    thumbnail: thumbUrl,
    durationSec: parseDurationText(textOf(v.lengthText)),
    position,
    viewCount: parseViewCount(textOf(v.viewCountText) ?? textOf(v.shortViewCountText)),
    unavailable: title === "[Private video]" || title === "[Deleted video]",
  };
}

/** Parse a youtube.com/hashtag/<tag> HTML page into a list of videos. */
export function parseHashtagPage(html: string): VideoItem[] {
  const data = extractInitialData(html);
  if (!data) return [];
  const renderers: Json[] = [];
  collectVideoRenderers(data, renderers);
  const out: VideoItem[] = [];
  const seen = new Set<string>();
  for (const r of renderers) {
    const v = mapRenderer(r, out.length);
    if (v && !seen.has(v.id)) {
      seen.add(v.id);
      out.push(v);
    }
  }
  return out;
}
