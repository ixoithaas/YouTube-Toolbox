import { sanitizeFilename, videoUrl } from "./format";
import type { PlaylistInfo, VideoItem } from "./types";

export type ExportFormat = "pls" | "m3u8" | "m3u" | "txt" | "csv" | "json";
export type UrlStyle = "watch" | "short" | "music";

export interface ExportOptions {
  format: ExportFormat;
  urlStyle: UrlStyle;
  /** Prefix titles with the uploader name ("Channel - Title") */
  includeChannel: boolean;
  /** Leave out private / deleted videos */
  skipUnavailable: boolean;
  /** Add tvg-logo="…" attributes (M3U8 / M3U) and Image entries (PLS) */
  includeThumbnails: boolean;
  /** Use Windows line endings */
  crlf: boolean;
}

export const defaultExportOptions: ExportOptions = {
  format: "m3u8",
  urlStyle: "watch",
  includeChannel: false,
  skipUnavailable: true,
  includeThumbnails: false,
  crlf: false,
};

export const FORMAT_META: Record<ExportFormat, { label: string; ext: string; mime: string; blurb: string }> = {
  m3u8: { label: "M3U8", ext: "m3u8", mime: "application/vnd.apple.mpegurl", blurb: "UTF-8 extended M3U — VLC, mpv, Kodi, IPTV players" },
  pls: { label: "PLS", ext: "pls", mime: "audio/x-scpls", blurb: "Classic Winamp / foobar2000 / VLC playlist" },
  m3u: { label: "M3U", ext: "m3u", mime: "audio/x-mpegurl", blurb: "Extended M3U (same as M3U8, .m3u extension)" },
  txt: { label: "TXT", ext: "txt", mime: "text/plain", blurb: "One URL per line — paste anywhere" },
  csv: { label: "CSV", ext: "csv", mime: "text/csv", blurb: "Spreadsheet-friendly: position, id, title, channel, duration, url" },
  json: { label: "JSON", ext: "json", mime: "application/json", blurb: "Structured data for scripts and apps" },
};

function displayTitle(v: VideoItem, includeChannel: boolean): string {
  const t = v.title.replace(/[\r\n]+/g, " ").trim();
  return includeChannel && v.channelTitle ? `${v.channelTitle} - ${t}` : t;
}

function csvCell(s: string | number | undefined): string {
  if (s === undefined || s === null) return "";
  const str = String(s);
  return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function generatePlaylist(info: PlaylistInfo | null, videos: VideoItem[], opts: ExportOptions): { content: string; filename: string; mime: string; count: number } {
  const items = opts.skipUnavailable ? videos.filter((v) => !v.unavailable) : videos;
  const nl = opts.crlf ? "\r\n" : "\n";
  const name = info?.title ?? "YouTube Playlist";
  const lines: string[] = [];

  switch (opts.format) {
    case "pls": {
      lines.push("[playlist]");
      items.forEach((v, i) => {
        const n = i + 1;
        lines.push(`File${n}=${videoUrl(v.id, opts.urlStyle)}`);
        lines.push(`Title${n}=${displayTitle(v, opts.includeChannel)}`);
        lines.push(`Length${n}=${v.durationSec !== undefined ? Math.round(v.durationSec) : -1}`);
        if (opts.includeThumbnails && v.thumbnail) lines.push(`Image${n}=${v.thumbnail}`);
      });
      lines.push(`NumberOfEntries=${items.length}`);
      lines.push("Version=2");
      break;
    }
    case "m3u8":
    case "m3u": {
      lines.push("#EXTM3U");
      lines.push(`#PLAYLIST:${name.replace(/[\r\n]+/g, " ")}`);
      items.forEach((v) => {
        const dur = v.durationSec !== undefined ? Math.round(v.durationSec) : -1;
        const attrs: string[] = [];
        if (opts.includeThumbnails && v.thumbnail) attrs.push(`tvg-logo="${v.thumbnail}"`);
        if (v.channelTitle) attrs.push(`group-title="${v.channelTitle.replace(/"/g, "'")}"`);
        const attrStr = attrs.length ? " " + attrs.join(" ") : "";
        lines.push(`#EXTINF:${dur}${attrStr},${displayTitle(v, opts.includeChannel)}`);
        lines.push(videoUrl(v.id, opts.urlStyle));
      });
      break;
    }
    case "txt": {
      items.forEach((v) => lines.push(videoUrl(v.id, opts.urlStyle)));
      break;
    }
    case "csv": {
      lines.push(["position", "video_id", "title", "channel", "duration_seconds", "published", "url"].join(","));
      items.forEach((v, i) =>
        lines.push(
          [
            csvCell((v.position ?? i) + 1),
            csvCell(v.id),
            csvCell(v.title),
            csvCell(v.channelTitle),
            csvCell(v.durationSec !== undefined ? Math.round(v.durationSec) : ""),
            csvCell(v.publishedAt),
            csvCell(videoUrl(v.id, opts.urlStyle)),
          ].join(","),
        ),
      );
      break;
    }
    case "json": {
      const payload = {
        playlist: info ? { id: info.id, title: info.title, channel: info.channelTitle, itemCount: info.itemCount } : null,
        exportedAt: new Date().toISOString(),
        count: items.length,
        videos: items.map((v, i) => ({
          position: (v.position ?? i) + 1,
          id: v.id,
          title: v.title,
          channel: v.channelTitle,
          durationSeconds: v.durationSec,
          published: v.publishedAt,
          thumbnail: v.thumbnail,
          url: videoUrl(v.id, opts.urlStyle),
        })),
      };
      lines.push(JSON.stringify(payload, null, 2));
      break;
    }
  }

  const meta = FORMAT_META[opts.format];
  return {
    content: lines.join(nl) + (opts.format === "json" ? "" : nl),
    filename: `${sanitizeFilename(name)}.${meta.ext}`,
    mime: meta.mime,
    count: items.length,
  };
}

export function downloadText(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
