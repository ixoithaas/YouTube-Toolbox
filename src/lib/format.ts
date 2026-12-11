/** Parse an ISO 8601 duration (PT1H2M3S) into seconds. */
export function parseIsoDuration(iso: string | undefined | null): number | undefined {
  if (!iso) return undefined;
  const m = iso.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return undefined;
  const [, d, h, mi, s] = m;
  return (Number(d) || 0) * 86400 + (Number(h) || 0) * 3600 + (Number(mi) || 0) * 60 + (Number(s) || 0);
}

/** 125 → "2:05", 3725 → "1:02:05" */
export function formatDuration(sec: number | undefined | null): string {
  if (sec === undefined || sec === null || Number.isNaN(sec)) return "–";
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${m}:${String(r).padStart(2, "0")}`;
}

/** Long form: 3725 → "1h 2m" / 125 → "2m 5s" */
export function formatDurationLong(sec: number | undefined | null): string {
  if (!sec && sec !== 0) return "–";
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${r}s`;
  return `${r}s`;
}

export function formatCompact(n: number | undefined | null): string {
  if (n === undefined || n === null || Number.isNaN(n)) return "–";
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function formatNumber(n: number | undefined | null): string {
  if (n === undefined || n === null || Number.isNaN(n)) return "–";
  return new Intl.NumberFormat("en").format(n);
}

export function formatDate(iso: string | undefined | null): string {
  if (!iso) return "–";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "–";
  return d.toLocaleDateString("en", { year: "numeric", month: "short", day: "numeric" });
}

export function timeAgo(iso: string | undefined | null): string {
  if (!iso) return "";
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return "";
  const diff = Math.max(0, Date.now() - d);
  const units: [number, Intl.RelativeTimeFormatUnit][] = [
    [31536000000, "year"],
    [2592000000, "month"],
    [604800000, "week"],
    [86400000, "day"],
    [3600000, "hour"],
    [60000, "minute"],
  ];
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  for (const [ms, unit] of units) {
    if (diff >= ms) return rtf.format(-Math.floor(diff / ms), unit);
  }
  return "just now";
}

export function sanitizeFilename(name: string, fallback = "playlist"): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

export function videoUrl(id: string, style: "watch" | "short" | "music" | "embed" = "watch"): string {
  switch (style) {
    case "short":
      return `https://youtu.be/${id}`;
    case "music":
      return `https://music.youtube.com/watch?v=${id}`;
    case "embed":
      return `https://www.youtube.com/embed/${id}`;
    default:
      return `https://www.youtube.com/watch?v=${id}`;
  }
}

export function thumbnailUrl(id: string, quality: "default" | "mq" | "hq" | "sd" | "maxres" = "mq"): string {
  const map = { default: "default", mq: "mqdefault", hq: "hqdefault", sd: "sddefault", maxres: "maxresdefault" } as const;
  return `https://i.ytimg.com/vi/${id}/${map[quality]}.jpg`;
}
