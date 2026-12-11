import { liteGetPlaylist, liteListChannelVideos, liteListHashtagVideos, liteResolveChannel } from "./fallback-api";
import { getSettings } from "./settings";
import type { ChannelInfo, ChannelRef, FetchContext, PlaylistInfo, ProviderName, UploadKind, VideoItem } from "./types";
import * as yt from "./youtube-api";

export interface PlaylistResult {
  info: PlaylistInfo;
  videos: VideoItem[];
  provider: ProviderName;
  note?: string;
}

export interface ChannelResult {
  channel: ChannelInfo;
  provider: ProviderName;
  note?: string;
}

export interface ChannelVideosResult {
  videos: VideoItem[];
  provider: ProviderName;
  usedKind: UploadKind;
  note?: string;
}

export interface HashtagVideosResult {
  videos: VideoItem[];
  provider: ProviderName;
  note?: string;
}

/** The YouTube API's hard cap for one search query is 500 results. */
export const HASHTAG_API_CEILING = 500;

export function hasApiKey(): boolean {
  return getSettings().apiKey.trim().length > 0;
}

export function activeMode(): "api" | "lite" {
  return hasApiKey() ? "api" : "lite";
}

export async function fetchPlaylist(playlistId: string, opts: { max?: number; withDurations?: boolean } = {}, ctx: FetchContext = {}): Promise<PlaylistResult> {
  const key = getSettings().apiKey.trim();
  if (key) {
    ctx.onProgress?.({ loaded: 0, stage: "Loading playlist info" });
    const info = await yt.getPlaylistInfo(key, playlistId, ctx);
    const videos = await yt.listPlaylistVideos(key, playlistId, { max: opts.max, expectedTotal: info.itemCount }, ctx);
    if (opts.withDurations) await yt.enrichVideoDetails(key, videos, ctx);
    return { info, videos, provider: "YouTube Data API" };
  }
  const r = await liteGetPlaylist(playlistId, opts.max, ctx);
  return { ...r.data, provider: r.provider, note: r.note };
}

export async function fetchChannel(ref: ChannelRef, ctx: FetchContext = {}): Promise<ChannelResult> {
  const key = getSettings().apiKey.trim();
  if (key) {
    const channel = await yt.resolveChannel(key, ref, ctx);
    return { channel, provider: "YouTube Data API" };
  }
  const r = await liteResolveChannel(ref, ctx);
  return { channel: r.data, provider: r.provider, note: r.note };
}

export async function fetchChannelVideos(
  channel: ChannelInfo,
  opts: { kind?: UploadKind; max?: number; withDurations?: boolean } = {},
  ctx: FetchContext = {},
): Promise<ChannelVideosResult> {
  const key = getSettings().apiKey.trim();
  const kind = opts.kind ?? "all";
  if (key) {
    const { videos, usedKind } = await yt.listChannelVideos(key, channel, { kind, max: opts.max }, ctx);
    if (opts.withDurations) await yt.enrichVideoDetails(key, videos, ctx);
    return { videos, usedKind, provider: "YouTube Data API" };
  }
  const r = await liteListChannelVideos(channel, kind, opts.max, ctx);
  return { videos: r.data, usedKind: r.provider === "RSS" ? "all" : kind, provider: r.provider, note: r.note };
}

/**
 * List the videos under a hashtag (`https://www.youtube.com/hashtag/<tag>`).
 *
 * With an API key this uses `search.list?q=#tag` (100 quota units per 50
 * results), which is accurate but pricey. In Lite mode it falls back to
 * Invidious' hashtag endpoint and then to scraping the public hashtag page.
 */
export async function fetchHashtagVideos(
  hashtag: string,
  opts: { max?: number; withDurations?: boolean } = {},
  ctx: FetchContext = {},
): Promise<HashtagVideosResult> {
  const key = getSettings().apiKey.trim();
  if (key) {
    ctx.onProgress?.({ loaded: 0, total: opts.max, stage: "Searching hashtag" });
    const videos = await yt.listHashtagVideos(key, hashtag, { max: opts.max }, ctx);
    if (opts.withDurations) await yt.enrichVideoDetails(key, videos, ctx);
    return { videos, provider: "YouTube Data API" };
  }
  const r = await liteListHashtagVideos(hashtag, opts.max, ctx);
  return { videos: r.data, provider: r.provider, note: r.note };
}

/** Human-friendly error extraction for UI. */
export function describeError(e: unknown): { message: string; hint?: string; code?: string } {
  if (e && typeof e === "object" && (e as Error).name === "AbortError") return { message: "Cancelled.", code: "aborted" };
  if (e && typeof e === "object" && "code" in e && "message" in e) {
    const err = e as { code: string; message: string; hint?: string };
    return { message: err.message, hint: err.hint, code: err.code };
  }
  if (e instanceof Error) return { message: e.message || "Something went wrong." };
  return { message: "Something went wrong." };
}
