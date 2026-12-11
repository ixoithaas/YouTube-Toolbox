import type { ChannelRef } from "./types";

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{22}$/;
const PLAYLIST_ID_RE = /^(PL|UU|LL|FL|RD|OL|WL|UULF|UUSH|UULV|UUMO|UUPV)[A-Za-z0-9_-]*$/;

function tryUrl(input: string): URL | null {
  let s = input.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) {
    if (/^(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(s)) s = "https://" + s;
    else return null;
  }
  try {
    return new URL(s);
  } catch {
    return null;
  }
}

/** Extract a playlist ID from a URL or raw ID. Returns null if nothing usable found. */
export function parsePlaylistInput(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const url = tryUrl(raw);
  if (url) {
    const list = url.searchParams.get("list");
    if (list && /^[A-Za-z0-9_-]{10,}$/.test(list)) return list;
    // youtube.com/playlist/PL... isn't standard, but be lenient
    const m = url.pathname.match(/\/(?:playlist|embed\/videoseries)\/?([A-Za-z0-9_-]{10,})?/);
    if (m && m[1]) return m[1];
    return null;
  }
  if (/^[A-Za-z0-9_-]{10,}$/.test(raw) && (PLAYLIST_ID_RE.test(raw) || raw.length >= 13)) return raw;
  return null;
}

/** Extract a video ID from a URL or raw ID. */
export function parseVideoInput(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const url = tryUrl(raw);
  if (url) {
    if (/youtu\.be$/i.test(url.hostname)) {
      const id = url.pathname.split("/").filter(Boolean)[0];
      return id && VIDEO_ID_RE.test(id) ? id : null;
    }
    const v = url.searchParams.get("v");
    if (v && VIDEO_ID_RE.test(v)) return v;
    const m = url.pathname.match(/\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
    return null;
  }
  return VIDEO_ID_RE.test(raw) ? raw : null;
}

/** Figure out what kind of channel reference the user typed. */
export function parseChannelInput(input: string): ChannelRef | null {
  const raw = input.trim();
  if (!raw) return null;

  const url = tryUrl(raw);
  if (url) {
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length === 0) return null;

    const first = decodeURIComponent(parts[0]);
    if (first.startsWith("@")) return { kind: "handle", value: first.slice(1) };
    if (first === "channel" && parts[1] && CHANNEL_ID_RE.test(parts[1])) return { kind: "id", value: parts[1] };
    if (first === "c" && parts[1]) return { kind: "custom", value: decodeURIComponent(parts[1]) };
    if (first === "user" && parts[1]) return { kind: "username", value: decodeURIComponent(parts[1]) };

    // Video URLs → resolve the channel through the video
    const vid = parseVideoInput(raw);
    if (vid) return { kind: "video", value: vid };

    // youtube.com/SomeName legacy vanity URL
    const reserved = new Set(["watch", "playlist", "feed", "results", "shorts", "live", "embed", "channel", "c", "user"]);
    if (parts.length === 1 && !reserved.has(first)) return { kind: "custom", value: first };
    return null;
  }

  if (raw.startsWith("@")) return { kind: "handle", value: raw.slice(1) };
  if (CHANNEL_ID_RE.test(raw)) return { kind: "id", value: raw };
  if (VIDEO_ID_RE.test(raw) && !/\s/.test(raw)) return { kind: "video", value: raw };
  if (/^[A-Za-z0-9._-]{3,}$/.test(raw)) return { kind: "handle", value: raw };
  return null;
}

export function isChannelId(s: string): boolean {
  return CHANNEL_ID_RE.test(s);
}

export function uploadsPlaylistFor(channelId: string, kind: "all" | "videos" | "shorts" | "live" = "all"): string {
  const base = channelId.slice(2);
  switch (kind) {
    case "videos":
      return "UULF" + base;
    case "shorts":
      return "UUSH" + base;
    case "live":
      return "UULV" + base;
    default:
      return "UU" + base;
  }
}

export function describeChannelRef(ref: ChannelRef): string {
  switch (ref.kind) {
    case "id":
      return `channel ID ${ref.value}`;
    case "handle":
      return `@${ref.value}`;
    case "username":
      return `user ${ref.value}`;
    case "custom":
      return `custom URL /c/${ref.value}`;
    case "video":
      return `video ${ref.value}`;
  }
}
