import { parseIsoDuration } from "./format";
import { uploadsPlaylistFor } from "./parse";
import { YtError } from "./types";
import type { ChannelInfo, ChannelRef, FetchContext, PlaylistInfo, UploadKind, VideoItem } from "./types";

const BASE = "https://www.googleapis.com/youtube/v3/";

type Json = Record<string, any>;

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
}

async function api(endpoint: string, params: Record<string, string | number | undefined>, key: string, signal?: AbortSignal): Promise<Json> {
  const url = new URL(BASE + endpoint);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  }
  url.searchParams.set("key", key);

  let res: Response;
  try {
    res = await fetch(url.toString(), { signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new YtError("network", "Could not reach the YouTube API. Check your connection.");
  }

  let body: Json = {};
  try {
    body = await res.json();
  } catch {
    /* non-JSON error body */
  }

  if (!res.ok) {
    const err = body?.error ?? {};
    const reason: string = err?.errors?.[0]?.reason ?? err?.status ?? String(res.status);
    const message: string = err?.message ?? `HTTP ${res.status}`;
    switch (reason) {
      case "quotaExceeded":
      case "dailyLimitExceeded":
        throw new YtError("quota", "Your API key's daily quota has been exhausted.", "Quota resets at midnight Pacific Time. You can request more in Google Cloud Console or use a second project.");
      case "keyInvalid":
      case "API_KEY_INVALID":
        throw new YtError("key", "The API key is invalid.", "Double-check the key in Settings — copy it exactly from Google Cloud Console → Credentials.");
      case "accessNotConfigured":
      case "SERVICE_DISABLED":
        throw new YtError("disabled", "YouTube Data API v3 is not enabled for this key's project.", "Open Google Cloud Console → APIs & Services → Library → \"YouTube Data API v3\" → Enable.");
      case "ipRefererBlocked":
      case "API_KEY_HTTP_REFERRER_BLOCKED":
        throw new YtError("referrer", "This API key is restricted and blocked for this website.", "Edit the key's Application restrictions in Google Cloud Console and allow this site's URL (or remove the restriction).");
      case "playlistNotFound":
        throw new YtError("notfound", "Playlist not found. It may be private, deleted, or the ID is wrong.", "Watch Later (WL) and Liked Videos (LL) playlists are private and cannot be read with an API key.");
      case "channelNotFound":
        throw new YtError("notfound", "Channel not found.");
      case "videoNotFound":
        throw new YtError("notfound", "Video not found.");
      case "forbidden":
      case "PERMISSION_DENIED":
        if (/API key not valid/i.test(message)) throw new YtError("key", "The API key is invalid.", "Double-check the key in Settings.");
        throw new YtError("forbidden", message);
      default:
        if (/API key not valid/i.test(message)) throw new YtError("key", "The API key is invalid.", "Double-check the key in Settings.");
        throw new YtError(reason, message);
    }
  }
  return body;
}

function isUnavailableItem(snippet: Json, status?: Json): boolean {
  const title = snippet?.title ?? "";
  if (title === "Private video" || title === "Deleted video") return true;
  if (status?.privacyStatus === "private") return true;
  const thumbs = snippet?.thumbnails;
  if (!thumbs || Object.keys(thumbs).length === 0) return true;
  return false;
}

function pickThumb(thumbs: Json | undefined): string | undefined {
  if (!thumbs) return undefined;
  return thumbs.medium?.url ?? thumbs.high?.url ?? thumbs.default?.url ?? thumbs.standard?.url ?? thumbs.maxres?.url;
}

function mapPlaylistItem(item: Json): VideoItem {
  const sn = item.snippet ?? {};
  const cd = item.contentDetails ?? {};
  return {
    id: sn.resourceId?.videoId ?? cd.videoId,
    title: sn.title ?? "(untitled)",
    channelTitle: sn.videoOwnerChannelTitle ?? sn.channelTitle,
    channelId: sn.videoOwnerChannelId,
    publishedAt: cd.videoPublishedAt ?? sn.publishedAt,
    thumbnail: pickThumb(sn.thumbnails),
    position: sn.position,
    unavailable: isUnavailableItem(sn, item.status),
  };
}

export async function getPlaylistInfo(key: string, playlistId: string, ctx: FetchContext = {}): Promise<PlaylistInfo> {
  const data = await api("playlists", { part: "snippet,contentDetails", id: playlistId, maxResults: 1 }, key, ctx.signal);
  const item = data.items?.[0];
  if (!item) {
    throw new YtError("notfound", "Playlist not found. It may be private, deleted, or the ID is wrong.", "Make sure the playlist is Public or Unlisted. Watch Later / Liked Videos are always private.");
  }
  return {
    id: item.id,
    title: item.snippet?.title ?? "Untitled playlist",
    channelTitle: item.snippet?.channelTitle,
    channelId: item.snippet?.channelId,
    description: item.snippet?.description,
    itemCount: item.contentDetails?.itemCount,
    thumbnail: pickThumb(item.snippet?.thumbnails),
  };
}

export interface ListOptions {
  /** Stop after this many items (undefined = all) */
  max?: number;
  /** Expected total, used for progress reporting */
  expectedTotal?: number;
}

export async function listPlaylistVideos(key: string, playlistId: string, opts: ListOptions = {}, ctx: FetchContext = {}): Promise<VideoItem[]> {
  const out: VideoItem[] = [];
  let pageToken: string | undefined;
  do {
    throwIfAborted(ctx.signal);
    const data = await api(
      "playlistItems",
      { part: "snippet,contentDetails,status", maxResults: 50, playlistId, pageToken },
      key,
      ctx.signal,
    );
    const items: Json[] = data.items ?? [];
    for (const it of items) {
      const v = mapPlaylistItem(it);
      if (v.id) out.push(v);
    }
    pageToken = data.nextPageToken;
    const total = opts.max ? Math.min(opts.max, opts.expectedTotal ?? data.pageInfo?.totalResults ?? Infinity) : (opts.expectedTotal ?? data.pageInfo?.totalResults);
    ctx.onProgress?.({ loaded: out.length, total: Number.isFinite(total) ? total : undefined, stage: "Fetching videos" });
    if (opts.max && out.length >= opts.max) break;
  } while (pageToken);
  return opts.max ? out.slice(0, opts.max) : out;
}

/** Enrich videos with duration & view count (50 per request). Mutates and returns the same array. */
export async function enrichVideoDetails(key: string, videos: VideoItem[], ctx: FetchContext = {}): Promise<VideoItem[]> {
  const targets = videos.filter((v) => !v.unavailable && v.durationSec === undefined);
  const byId = new Map(videos.map((v) => [v.id, v]));
  for (let i = 0; i < targets.length; i += 50) {
    throwIfAborted(ctx.signal);
    const chunk = targets.slice(i, i + 50);
    const data = await api("videos", { part: "contentDetails,statistics", id: chunk.map((v) => v.id).join(","), maxResults: 50 }, key, ctx.signal);
    const seen = new Set<string>();
    for (const it of data.items ?? []) {
      const v = byId.get(it.id);
      if (!v) continue;
      seen.add(it.id);
      v.durationSec = parseIsoDuration(it.contentDetails?.duration);
      const vc = Number(it.statistics?.viewCount);
      if (!Number.isNaN(vc)) v.viewCount = vc;
    }
    // Items missing from the response are unavailable (deleted / region-blocked / private)
    for (const v of chunk) if (!seen.has(v.id)) v.unavailable = true;
    ctx.onProgress?.({ loaded: Math.min(i + 50, targets.length), total: targets.length, stage: "Fetching durations" });
  }
  return videos;
}

function mapChannel(item: Json): ChannelInfo {
  const sn = item.snippet ?? {};
  const st = item.statistics ?? {};
  return {
    id: item.id,
    title: sn.title ?? "Unknown channel",
    handle: sn.customUrl?.startsWith("@") ? sn.customUrl.slice(1) : undefined,
    description: sn.description,
    thumbnail: pickThumb(sn.thumbnails),
    uploadsPlaylistId: item.contentDetails?.relatedPlaylists?.uploads ?? uploadsPlaylistFor(item.id),
    videoCount: st.videoCount !== undefined ? Number(st.videoCount) : undefined,
    subscriberCount: st.hiddenSubscriberCount ? undefined : st.subscriberCount !== undefined ? Number(st.subscriberCount) : undefined,
    viewCount: st.viewCount !== undefined ? Number(st.viewCount) : undefined,
  };
}

const CHANNEL_PARTS = "snippet,contentDetails,statistics";

async function channelBy(key: string, param: Record<string, string>, signal?: AbortSignal): Promise<ChannelInfo | null> {
  const data = await api("channels", { part: CHANNEL_PARTS, maxResults: 1, ...param }, key, signal);
  const item = data.items?.[0];
  return item ? mapChannel(item) : null;
}

export async function resolveChannel(key: string, ref: ChannelRef, ctx: FetchContext = {}): Promise<ChannelInfo> {
  const { signal } = ctx;
  ctx.onProgress?.({ loaded: 0, stage: "Resolving channel" });
  let ch: ChannelInfo | null = null;

  switch (ref.kind) {
    case "id":
      ch = await channelBy(key, { id: ref.value }, signal);
      break;
    case "handle":
      ch = await channelBy(key, { forHandle: ref.value }, signal);
      if (!ch) ch = await channelBy(key, { forUsername: ref.value }, signal);
      break;
    case "username":
      ch = await channelBy(key, { forUsername: ref.value }, signal);
      if (!ch) ch = await channelBy(key, { forHandle: ref.value }, signal);
      break;
    case "custom":
      ch = await channelBy(key, { forHandle: ref.value }, signal);
      if (!ch) ch = await channelBy(key, { forUsername: ref.value }, signal);
      break;
    case "video": {
      const data = await api("videos", { part: "snippet", id: ref.value }, key, signal);
      const cid = data.items?.[0]?.snippet?.channelId;
      if (cid) ch = await channelBy(key, { id: cid }, signal);
      break;
    }
  }

  // Last resort for vanity names: a channel search (costs 100 quota units)
  if (!ch && (ref.kind === "custom" || ref.kind === "handle" || ref.kind === "username")) {
    const data = await api("search", { part: "snippet", type: "channel", q: ref.value, maxResults: 1 }, key, signal);
    const cid = data.items?.[0]?.snippet?.channelId ?? data.items?.[0]?.id?.channelId;
    if (cid) ch = await channelBy(key, { id: cid }, signal);
  }

  if (!ch) throw new YtError("notfound", "Couldn't find that channel.", "Try pasting the full channel URL (e.g. https://www.youtube.com/@handle) or the channel ID starting with UC.");
  return ch;
}

export interface ChannelVideosOptions extends ListOptions {
  kind?: UploadKind;
}

/** List a channel's uploads. Uses the special UULF / UUSH / UULV playlists for filtering by type. */
export async function listChannelVideos(key: string, channel: ChannelInfo, opts: ChannelVideosOptions = {}, ctx: FetchContext = {}): Promise<{ videos: VideoItem[]; usedKind: UploadKind }> {
  const kind = opts.kind ?? "all";
  const playlistId = kind === "all" ? channel.uploadsPlaylistId : uploadsPlaylistFor(channel.id, kind);
  try {
    const videos = await listPlaylistVideos(key, playlistId, { max: opts.max, expectedTotal: kind === "all" ? channel.videoCount : undefined }, ctx);
    return { videos, usedKind: kind };
  } catch (e) {
    // Special playlists don't exist for channels without that content type → fall back to all uploads
    if (kind !== "all" && e instanceof YtError && e.code === "notfound") {
      const videos = await listPlaylistVideos(key, channel.uploadsPlaylistId, { max: opts.max, expectedTotal: channel.videoCount }, ctx);
      return { videos, usedKind: "all" };
    }
    throw e;
  }
}

/**
 * List videos for a hashtag via `search.list?q=%23tag&type=video`.
 *
 * Cost matters here: `search.list` is 100 quota units per 50 results, so the
 * caller decides how many to load. When `max` is left out the search keeps
 * paging until YouTube stops returning results or the API's hard ceiling of
 * 500 results is reached.
 */
export async function listHashtagVideos(key: string, hashtag: string, opts: ListOptions = {}, ctx: FetchContext = {}): Promise<VideoItem[]> {
  const out: VideoItem[] = [];
  const seen = new Set<string>();
  /** search.list can only page through 10 × 50 results (500 total). */
  const ceiling = 500;
  const max = opts.max ? Math.min(opts.max, ceiling) : ceiling;
  let pageToken: string | undefined;
  ctx.onProgress?.({ loaded: 0, total: max, stage: "Searching hashtag" });

  do {
    throwIfAborted(ctx.signal);
    const data = await api(
      "search",
      { part: "snippet", type: "video", q: `#${hashtag}`, order: "date", maxResults: 50, pageToken },
      key,
      ctx.signal,
    );
    for (const it of data.items ?? []) {
      const id = it.id?.videoId;
      if (!id || seen.has(id)) continue;
      const sn = it.snippet ?? {};
      const title = sn.title ?? "(untitled)";
      seen.add(id);
      out.push({
        id,
        title,
        channelTitle: sn.channelTitle,
        channelId: sn.channelId,
        publishedAt: sn.publishedAt,
        thumbnail: pickThumb(sn.thumbnails),
        position: out.length,
        unavailable: title === "Private video" || title === "Deleted video",
      });
    }
    pageToken = data.nextPageToken;
    ctx.onProgress?.({ loaded: out.length, total: max, stage: "Searching hashtag" });
    if (out.length >= max) break;
  } while (pageToken);

  return out.slice(0, max);
}

/** Cheap sanity check used by the settings panel. */
export async function validateApiKey(key: string, signal?: AbortSignal): Promise<void> {
  await api("videos", { part: "id", id: "dQw4w9WgXcQ" }, key, signal);
}

/* ───────────────────────────── Power search ───────────────────────────── */

export interface SearchVideosOptions {
  order?: "relevance" | "date" | "viewCount";
  /** results per page (≤ 50) */
  max?: number;
  /** ISO string — only videos published after this date */
  publishedAfter?: string;
  /** ISO string — only videos published before this date */
  publishedBefore?: string;
}

export interface SearchVideoItem {
  id: string;
  title: string;
  channelTitle?: string;
  channelId?: string;
  publishedAt?: string;
  thumbnail?: string;
}

/**
 * `search.list?type=video&q=…` with optional date window. Calls `onItem` as
 * results stream in and pages until `max` is reached (API ceiling: 500).
 */
export async function searchVideos(
  key: string,
  q: string,
  opts: SearchVideosOptions = {},
  ctx: FetchContext & {
    onItem?: (item: SearchVideoItem) => void;
    /** Called after each 50-result page is received. */
    onPage?: (loaded: number, max: number) => void;
  } = {},
): Promise<SearchVideoItem[]> {
  const out: SearchVideoItem[] = [];
  const seen = new Set<string>();
  const max = Math.min(opts.max ?? 50, 500);
  /** Token for the next page; set from each response and sent on the following call. */
  let nextPageToken: string | undefined;
  do {
    throwIfAborted(ctx.signal);
    const data = await api(
      "search",
      {
        part: "snippet",
        type: "video",
        q,
        order: opts.order ?? "relevance",
        maxResults: Math.min(50, max - out.length),
        publishedAfter: opts.publishedAfter,
        publishedBefore: opts.publishedBefore,
        pageToken: nextPageToken,
      },
      key,
      ctx.signal,
    );
    for (const it of data.items ?? []) {
      const id = it.id?.videoId;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const sn = it.snippet ?? {};
      const item: SearchVideoItem = {
        id,
        title: sn.title ?? "(untitled)",
        channelTitle: sn.channelTitle,
        channelId: sn.channelId,
        publishedAt: sn.publishedAt,
        thumbnail: pickThumb(sn.thumbnails),
      };
      out.push(item);
      ctx.onItem?.(item);
    }
    nextPageToken = data.nextPageToken;
    ctx.onProgress?.({ loaded: out.length, total: max, stage: "Searching" });
    ctx.onPage?.(out.length, max);
  } while (nextPageToken && out.length < max);
  return out;
}

export interface VideoStats {
  id: string;
  durationSec?: number;
  viewCount?: number;
  likeCount?: number;
  commentCount?: number;
  unavailable?: boolean;
}

/** Batch-fetch durations + view/like/comment counts (50 per request). */
export async function enrichVideos(
  key: string,
  videos: { id: string }[],
  ctx: FetchContext & { onStats?: (stats: Map<string, VideoStats>) => void } = {},
): Promise<Map<string, VideoStats>> {
  const stats = new Map<string, VideoStats>();
  const ids = videos.map((v) => v.id);
  const total = ids.length;
  for (let i = 0; i < total; i += 50) {
    throwIfAborted(ctx.signal);
    const chunk = ids.slice(i, i + 50);
    const data = await api("videos", { part: "contentDetails,statistics", id: chunk.join(","), maxResults: 50 }, key, ctx.signal);
    const page = new Map<string, VideoStats>();
    for (const it of data.items ?? []) {
      const vc = Number(it.statistics?.viewCount);
      const lc = Number(it.statistics?.likeCount);
      const cc = Number(it.statistics?.commentCount);
      page.set(it.id, {
        id: it.id,
        durationSec: parseIsoDuration(it.contentDetails?.duration),
        viewCount: Number.isFinite(vc) ? vc : undefined,
        likeCount: Number.isFinite(lc) ? lc : undefined,
        commentCount: Number.isFinite(cc) ? cc : undefined,
      });
    }
    // Missing ids are deleted / private / blocked
    for (const id of chunk) if (!page.has(id)) page.set(id, { id, unavailable: true });
    for (const [id, s] of page) stats.set(id, s);
    ctx.onStats?.(page);
    ctx.onProgress?.({ loaded: Math.min(i + 50, total), total, stage: "Fetching stats" });
  }
  return stats;
}
