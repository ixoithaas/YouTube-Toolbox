/**
 * Power search orchestration: run query variants, enrich, score and filter.
 *
 * Everything here needs an API key; there is deliberately no Lite fallback
 * (mirror search is too unreliable to call "better than YouTube").
 */
import { videoUrl } from "./format";
import { relevanceScore, type QueryFilters, type SortKey } from "./query";
import { getSettings } from "./settings";
import * as yt from "./youtube-api";

export interface SearchHit {
  id: string;
  title: string;
  channelTitle?: string;
  channelId?: string;
  /** ISO upload date */
  publishedAt?: string;
  thumbnail?: string;
  durationSec?: number;
  viewCount?: number;
  likeCount?: number;
  commentCount?: number;
  /** likes / views (0–1) */
  ratio?: number;
  /** views / hours since upload */
  perHour?: number;
  /** 0–1 share of the query terms found in the title */
  relevance?: number;
  /** query variant that surfaced this video */
  via: string;
  unavailable?: boolean;
}

export interface SearchOptions {
  /** Total results to pull per query variant (API pages of 50 are combined). */
  perQuery: number;
  /** how many alternative orderings to merge (1 = just the default) */
  variants: number;
  /** canonical sort used for the "best" variant */
  sort: SortKey;
  /** enrich with durations + stats (costs 1 unit per 50 videos) */
  enrich: boolean;
  /**
   * Deep mode: page one ordering all the way to `perQuery` results (up to the
   * API's hard ceiling of 500) instead of merging several shallow ones.
   */
  deep: boolean;
}

/** search.list hard ceiling: 10 pages × 50 results per query. */
export const SEARCH_RESULT_CEILING = 500;

export interface SearchProgress {
  queries: number;
  done: number;
  label: string;
  hits: number;
}

export interface SearchOutcome {
  hits: SearchHit[];
  /** variant labels actually used, with hit counts */
  sources: { label: string; count: number }[];
  /** the effective search strings */
  queries: string[];
  /** number of videos returned by the API before any filtering */
  fetched: number;
}

const API_SORT: Record<SortKey, "relevance" | "date" | "viewCount"> = {
  relevance: "relevance",
  views: "viewCount",
  ratio: "relevance",
  perhour: "relevance",
  newest: "date",
  oldest: "date",
  likes: "relevance",
  comments: "relevance",
  duration: "relevance",
};

function hoursSince(iso: string | undefined, now: number): number | undefined {
  if (!iso) return undefined;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return undefined;
  return Math.max(1, (now - t) / 36e5);
}

export function computeDerived(hit: SearchHit, now = Date.now()): void {
  const hours = hoursSince(hit.publishedAt, now);
  if (hit.viewCount !== undefined && hours !== undefined) hit.perHour = hit.viewCount / hours;
  if (hit.likeCount !== undefined && hit.viewCount !== undefined && hit.viewCount > 0) hit.ratio = hit.likeCount / hit.viewCount;
}

/** Build the search strings to send to the API for a parsed query. */
export function buildQueries(f: QueryFilters, sort: SortKey, variants: number): { label: string; q: string; order: "relevance" | "date" | "viewCount" }[] {
  const base = f.text || (f.hashtag ? `#${f.hashtag}` : "");
  const out: { label: string; q: string; order: "relevance" | "date" | "viewCount" }[] = [];
  const seen = new Set<string>();

  const add = (label: string, q: string, order: "relevance" | "date" | "viewCount") => {
    const key = `${q}|${order}`;
    if (!q.trim() || seen.has(key)) return;
    seen.add(key);
    out.push({ label, q, order });
  };

  const primary = API_SORT[sort];
  add(primary === "viewCount" ? "Most viewed" : primary === "date" ? "Newest" : "Best match", base, primary);

  if (variants > 1 && out.length < variants) add("Most viewed", base, "viewCount");
  if (variants > 2 && out.length < variants) add("Newest", base, "date");
  // A second relevance pass with the channel/variant words returns different pools.
  if (variants > 3 && f.include.length > 0 && out.length < variants) add(`+${f.include.join(" +")}`, `${base} ${f.include.join(" ")}`.trim(), "relevance");

  return out;
}

export interface RunSearchArgs {
  filters: QueryFilters;
  options: SearchOptions;
  signal?: AbortSignal;
  onProgress?: (p: SearchProgress) => void;
}

/** Run the search: variants → dedupe → enrich → derive → score. */
export async function runSearch({ filters, options, signal, onProgress }: RunSearchArgs): Promise<SearchOutcome> {
  const key = getSettings().apiKey.trim();
  if (!key) throw new Error("Advanced YouTube Search needs a YouTube Data API key.");
  // Deep mode keeps a single ordering so the whole quota budget goes into depth;
  // merging orderings pays 100 units per variant for only 50 results each.
  const variants = buildQueries(filters, options.sort, options.deep ? 1 : options.variants);
  const perQuery = Math.max(1, Math.min(SEARCH_RESULT_CEILING, options.perQuery));
  const byId = new Map<string, SearchHit>();
  const sources: { label: string; count: number }[] = [];

  let done = 0;
  for (const v of variants) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    onProgress?.({ queries: variants.length, done, label: v.label, hits: byId.size });
    let before = 0;
    await yt.searchVideos(
      key,
      v.q,
      { order: v.order, max: perQuery },
      {
        signal,
        onProgress: () => undefined,
        onPage: (loaded, max) =>
          onProgress?.({
            queries: variants.length,
            done,
            label: `${v.label} · ${loaded}${max < SEARCH_RESULT_CEILING ? `/${max}` : ""}`,
            hits: byId.size,
          }),
        onItem: (it) => {
          if (!it.id || byId.has(it.id)) return;
          byId.set(it.id, {
            id: it.id,
            title: it.title,
            channelTitle: it.channelTitle,
            channelId: it.channelId,
            publishedAt: it.publishedAt,
            thumbnail: it.thumbnail,
            via: v.label,
          });
          before++;
        },
      },
    );
    sources.push({ label: v.label, count: before });
    done++;
    onProgress?.({ queries: variants.length, done, label: v.label, hits: byId.size });
  }

  const hits = Array.from(byId.values());
  const fetched = hits.length;

  if (options.enrich && hits.length > 0) {
    onProgress?.({ queries: variants.length, done, label: "Stats & durations", hits: hits.length });
    await yt.enrichVideos(
      key,
      hits.map((h) => ({ id: h.id })),
      {
        signal,
        onProgress: (p) => onProgress?.({ queries: variants.length, done, label: `Stats (${p.loaded}/${p.total ?? "?"})`, hits: hits.length }),
        onStats: (stats) => {
          for (const [id, s] of stats) {
            const h = byId.get(id);
            if (!h) continue;
            h.durationSec = s.durationSec;
            h.viewCount = s.viewCount;
            h.likeCount = s.likeCount;
            h.commentCount = s.commentCount;
            if (s.unavailable) h.unavailable = true;
          }
        },
      },
    );
  }

  const now = Date.now();
  for (const h of hits) {
    computeDerived(h, now);
    const rel = relevanceScore(h.title, filters.terms);
    h.relevance = options.sort === "relevance" && filters.terms.length === 0 ? 1 : rel;
  }

  return { hits, sources, queries: variants.map((v) => v.q), fetched };
}

/* ───────────────────────────── filtering & sorting ───────────────────────────── */

export interface ActiveFilters extends QueryFilters {
  /** client-side view range (in addition to the query operator) */
  minViewsUi?: number;
  maxViewsUi?: number;
  minRatioUi?: number;
  durationUi?: "any" | "short" | "medium" | "long" | "xl";
  yearFrom?: number;
  yearTo?: number;
  /** text substring match */
  titleContains?: string;
  /** hide videos without like/comment data */
  requireStats?: boolean;
}

export const DURATION_RANGES = {
  any: { min: undefined, max: undefined },
  short: { min: undefined, max: 240 },
  medium: { min: 240, max: 1200 },
  long: { min: 1200, max: 3600 },
  xl: { min: 3600, max: undefined },
} as const;

export function matchesFilters(h: SearchHit, f: ActiveFilters): boolean {
  if (h.unavailable) return false;

  const after = f.after ? new Date(f.after).getTime() : undefined;
  const before = f.before ? new Date(f.before).getTime() : undefined;
  if (after !== undefined || before !== undefined) {
    if (!h.publishedAt) return false;
    const t = new Date(h.publishedAt).getTime();
    if (after !== undefined && t < after) return false;
    if (before !== undefined && t >= before) return false;
  }
  if (f.yearFrom !== undefined || f.yearTo !== undefined) {
    if (!h.publishedAt) return false;
    const y = new Date(h.publishedAt).getFullYear();
    if (f.yearFrom !== undefined && y < f.yearFrom) return false;
    if (f.yearTo !== undefined && y > f.yearTo) return false;
  }

  if (f.minViews !== undefined && (h.viewCount === undefined || h.viewCount < f.minViews)) return false;
  if (f.maxViewsUi !== undefined && h.viewCount !== undefined && h.viewCount > f.maxViewsUi) return false;
  if (f.minViewsUi !== undefined && (h.viewCount === undefined || h.viewCount < f.minViewsUi)) return false;

  if (f.minRatio !== undefined && (h.ratio === undefined || h.ratio < f.minRatio)) return false;
  if (f.minRatioUi !== undefined && (h.ratio === undefined || h.ratio < f.minRatioUi)) return false;
  if (f.minLikes !== undefined && (h.likeCount === undefined || h.likeCount < f.minLikes)) return false;
  if (f.minComments !== undefined && (h.commentCount === undefined || h.commentCount < f.minComments)) return false;
  if (f.minPerHour !== undefined && (h.perHour === undefined || h.perHour < f.minPerHour)) return false;

  if (f.durationUi && f.durationUi !== "any") {
    const range = DURATION_RANGES[f.durationUi];
    if (h.durationSec === undefined) return false;
    if (range.min !== undefined && h.durationSec < range.min) return false;
    if (range.max !== undefined && h.durationSec >= range.max) return false;
  }
  if (f.minLength !== undefined && (h.durationSec === undefined || h.durationSec < f.minLength)) return false;
  if (f.maxLength !== undefined && (h.durationSec === undefined || h.durationSec > f.maxLength)) return false;

  if (f.shorts === "only" && (h.durationSec === undefined || h.durationSec > 180)) return false;
  if (f.shorts === "exclude" && h.durationSec !== undefined && h.durationSec <= 180) return false;

  if (f.minRelevance !== undefined && (h.relevance === undefined || h.relevance < f.minRelevance)) return false;

  if (f.requireStats && h.viewCount === undefined) return false;

  const title = h.title.toLowerCase();
  if (f.titleContains) {
    const needle = f.titleContains.toLowerCase().trim();
    if (needle && !title.includes(needle)) return false;
  }
  if (f.exclude.length > 0 && f.exclude.some((w) => title.includes(w))) return false;
  if (f.include.length > 0 && !f.include.every((w) => title.toLowerCase().includes(w))) return false;

  return true;
}

export function sortHits(hits: SearchHit[], sort: SortKey): SearchHit[] {
  const out = hits.slice();
  const num = (v: number | undefined) => (v === undefined ? -Infinity : v);
  switch (sort) {
    case "views":
      out.sort((a, b) => num(b.viewCount) - num(a.viewCount));
      break;
    case "ratio":
      out.sort((a, b) => num(b.ratio) - num(a.ratio));
      break;
    case "perhour":
      out.sort((a, b) => num(b.perHour) - num(a.perHour));
      break;
    case "likes":
      out.sort((a, b) => num(b.likeCount) - num(a.likeCount));
      break;
    case "comments":
      out.sort((a, b) => num(b.commentCount) - num(a.commentCount));
      break;
    case "duration":
      out.sort((a, b) => num(b.durationSec) - num(a.durationSec));
      break;
    case "newest":
      out.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
      break;
    case "oldest":
      out.sort((a, b) => (a.publishedAt ?? "9999").localeCompare(b.publishedAt ?? "9999"));
      break;
    case "relevance":
    default:
      out.sort((a, b) => num(b.relevance) - num(a.relevance));
      break;
  }
  return out;
}

/* ───────────────────────────── saved searches & export ───────────────────────────── */

export interface SavedSearch {
  id: string;
  name: string;
  /** the raw query string, operators included */
  query: string;
  sort: SortKey;
  /** JSON of the ActiveFilters sans text terms (UI filters only) */
  filters: string;
  savedAt: string;
}

const SAVED_KEY = "tubekit.powersearch.saved.v1";

export function loadSavedSearches(): SavedSearch[] {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    const parsed = raw ? (JSON.parse(raw) as SavedSearch[]) : [];
    return Array.isArray(parsed) ? parsed.filter((s) => s && typeof s.query === "string") : [];
  } catch {
    return [];
  }
}

export function persistSavedSearches(list: SavedSearch[]) {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    /* ignore quota / private-mode errors */
  }
}

/** A compact deep link that reproduces a search: #/advanced-search?q=…&sort=… */
export function searchDeepLink(query: string, sort: SortKey): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/advanced-search?q=${encodeURIComponent(query)}${sort !== "relevance" ? `&sort=${sort}` : ""}`;
}

export function exportHitsCsv(hits: SearchHit[]): string {
  const head = ["id", "title", "channel", "published", "views", "likes", "comments", "like_ratio", "views_per_hour", "duration_sec", "url"];
  const cell = (s: string | number | undefined) => {
    if (s === undefined || s === null) return "";
    const str = String(s);
    return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const lines = [head.join(",")];
  for (const h of hits) {
    lines.push(
      [
        h.id,
        h.title,
        h.channelTitle,
        h.publishedAt,
        h.viewCount,
        h.likeCount,
        h.commentCount,
        h.ratio !== undefined ? (h.ratio * 100).toFixed(2) + "%" : "",
        h.perHour !== undefined ? Math.round(h.perHour) : "",
        h.durationSec,
        videoUrl(h.id),
      ]
        .map(cell)
        .join(","),
    );
  }
  return lines.join("\n");
}
