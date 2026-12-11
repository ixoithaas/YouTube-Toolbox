/**
 * No-API-key data sources ("Lite mode").
 * These rely on public mirrors (Invidious / Piped) and CORS proxies for YouTube's RSS feeds
 * and hashtag pages.
 * They are best-effort: availability varies, so every operation walks a provider chain.
 */
import { thumbnailUrl } from "./format";
import { isChannelId, uploadsPlaylistFor } from "./parse";
import { parseHashtagPage } from "./hashtag";
import { getSettings } from "./settings";
import { YtError } from "./types";
import type { ChannelInfo, ChannelRef, FetchContext, PlaylistInfo, ProviderName, UploadKind, VideoItem } from "./types";

type Json = Record<string, any>;

const INVIDIOUS_INSTANCES = ["https://yt.chocolatemoo53.com", "https://invidious.nerdvpn.de", "https://inv.nadeko.net", "https://invidious.tiekoetter.com"];
const PIPED_INSTANCES = ["https://pipedapi.kavin.rocks", "https://pipedapi.adminforge.de", "https://api.piped.yt", "https://pipedapi.drgns.space", "https://pipedapi.leptons.xyz"];
const CORS_PROXIES = [
  (u: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  (u: string) => `https://corsproxy.io/?url=${encodeURIComponent(u)}`,
  (u: string) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`,
  (u: string) => `https://api.cors.lol/?url=${encodeURIComponent(u)}`,
];

function invidiousInstances(): string[] {
  const custom = getSettings().customInvidious.trim().replace(/\/+$/, "");
  return custom ? [custom, ...INVIDIOUS_INSTANCES.filter((i) => i !== custom)] : INVIDIOUS_INSTANCES;
}
function pipedInstances(): string[] {
  const custom = getSettings().customPiped.trim().replace(/\/+$/, "");
  return custom ? [custom, ...PIPED_INSTANCES.filter((i) => i !== custom)] : PIPED_INSTANCES;
}

function combineSignals(a?: AbortSignal, timeoutMs = 12000): AbortSignal {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(new DOMException("Timeout", "TimeoutError")), timeoutMs);
  if (a) {
    if (a.aborted) ctrl.abort(a.reason);
    else a.addEventListener("abort", () => ctrl.abort(a.reason), { once: true });
  }
  ctrl.signal.addEventListener("abort", () => clearTimeout(t), { once: true });
  return ctrl.signal;
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
}

async function getJson(url: string, signal?: AbortSignal, timeoutMs = 12000): Promise<Json> {
  const res = await fetch(url, { signal: combineSignals(signal, timeoutMs), headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Invalid JSON");
  }
}

async function getText(url: string, signal?: AbortSignal, timeoutMs = 15000): Promise<string> {
  const res = await fetch(url, { signal: combineSignals(signal, timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/** Fetch an arbitrary URL through the CORS proxy chain. */
async function viaProxy(target: string, signal?: AbortSignal): Promise<string> {
  let lastErr: unknown;
  for (const build of CORS_PROXIES) {
    throwIfAborted(signal);
    try {
      const text = await getText(build(target), signal);
      if (text && text.length > 0) return text;
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      lastErr = e;
    }
  }
  throw lastErr ?? new Error("All proxies failed");
}

/** Try `fn` against each instance until one works. */
async function firstWorking<T>(instances: string[], fn: (base: string) => Promise<T>, signal?: AbortSignal): Promise<T> {
  let lastErr: unknown;
  for (const base of instances) {
    throwIfAborted(signal);
    try {
      return await fn(base);
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      lastErr = e;
    }
  }
  throw lastErr ?? new Error("No instance available");
}

export interface LiteResult<T> {
  data: T;
  provider: ProviderName;
  note?: string;
}

/* ───────────────────────────── Invidious ───────────────────────────── */

function invThumb(v: Json): string | undefined {
  const t = v.videoThumbnails?.find((x: Json) => x.quality === "medium") ?? v.videoThumbnails?.[0];
  return t?.url?.startsWith("/") ? undefined : t?.url;
}

function mapInvVideo(v: Json, i: number): VideoItem {
  return {
    id: v.videoId,
    title: v.title ?? "(untitled)",
    channelTitle: v.author,
    channelId: v.authorId,
    publishedAt: v.published ? new Date(v.published * 1000).toISOString() : undefined,
    thumbnail: invThumb(v) ?? thumbnailUrl(v.videoId),
    durationSec: typeof v.lengthSeconds === "number" ? v.lengthSeconds : undefined,
    position: typeof v.index === "number" ? v.index : i,
    viewCount: typeof v.viewCount === "number" ? v.viewCount : undefined,
    unavailable: v.title === "[Private video]" || v.title === "[Deleted video]" || v.lengthSeconds === 0 && !v.author,
  };
}

async function invPlaylist(playlistId: string, max: number | undefined, ctx: FetchContext): Promise<{ info: PlaylistInfo; videos: VideoItem[] }> {
  return firstWorking(
    invidiousInstances(),
    async (base) => {
      const videos: VideoItem[] = [];
      let info: PlaylistInfo | undefined;
      for (let page = 1; page <= 100; page++) {
        throwIfAborted(ctx.signal);
        const data = await getJson(`${base}/api/v1/playlists/${encodeURIComponent(playlistId)}?page=${page}`, ctx.signal);
        if (data.error) throw new Error(data.error);
        if (!info) {
          info = {
            id: data.playlistId ?? playlistId,
            title: data.title ?? "Untitled playlist",
            channelTitle: data.author,
            channelId: data.authorId,
            description: data.description,
            itemCount: data.videoCount,
            thumbnail: data.playlistThumbnail,
          };
        }
        const batch: Json[] = data.videos ?? [];
        if (batch.length === 0) break;
        for (const v of batch) videos.push(mapInvVideo(v, videos.length));
        ctx.onProgress?.({ loaded: videos.length, total: max ? Math.min(max, info.itemCount ?? Infinity) : info.itemCount, stage: "Fetching videos" });
        if (max && videos.length >= max) break;
        if (info.itemCount && videos.length >= info.itemCount) break;
      }
      if (!info) throw new Error("Empty response");
      // dedupe (some instances overlap pages)
      const seen = new Set<string>();
      const unique = videos.filter((v) => (seen.has(v.id) ? false : (seen.add(v.id), true)));
      return { info, videos: max ? unique.slice(0, max) : unique };
    },
    ctx.signal,
  );
}

function mapInvChannel(c: Json): ChannelInfo {
  const thumb = c.authorThumbnails?.find((t: Json) => t.width >= 100) ?? c.authorThumbnails?.at(-1);
  return {
    id: c.authorId,
    title: c.author ?? "Unknown channel",
    handle: c.authorUrl?.match(/\/@([^/]+)/)?.[1],
    description: c.description,
    thumbnail: thumb?.url,
    uploadsPlaylistId: uploadsPlaylistFor(c.authorId),
    subscriberCount: typeof c.subCount === "number" ? c.subCount : undefined,
    viewCount: typeof c.totalViews === "number" ? c.totalViews : undefined,
  };
}

async function invResolveChannel(ref: ChannelRef, ctx: FetchContext): Promise<ChannelInfo> {
  return firstWorking(
    invidiousInstances(),
    async (base) => {
      let ucid: string | undefined;
      if (ref.kind === "id") ucid = ref.value;
      else if (ref.kind === "video") {
        const v = await getJson(`${base}/api/v1/videos/${ref.value}?fields=authorId`, ctx.signal);
        ucid = v.authorId;
      } else {
        const path = ref.kind === "handle" ? `@${ref.value}` : ref.kind === "username" ? `user/${ref.value}` : `c/${ref.value}`;
        const r = await getJson(`${base}/api/v1/resolveurl?url=${encodeURIComponent(`https://www.youtube.com/${path}`)}`, ctx.signal);
        ucid = r.ucid;
        if (!ucid) {
          const s = await getJson(`${base}/api/v1/search?q=${encodeURIComponent(ref.value)}&type=channel`, ctx.signal);
          ucid = (s as Json[]).find((x) => x.type === "channel")?.authorId;
        }
      }
      if (!ucid) throw new Error("Channel not found");
      const c = await getJson(`${base}/api/v1/channels/${ucid}`, ctx.signal);
      if (c.error) throw new Error(c.error);
      return mapInvChannel(c);
    },
    ctx.signal,
  );
}

async function invChannelTab(base: string, ucid: string, tab: "videos" | "shorts" | "streams", max: number | undefined, acc: VideoItem[], ctx: FetchContext) {
  let continuation: string | undefined;
  let guard = 0;
  do {
    throwIfAborted(ctx.signal);
    const url = `${base}/api/v1/channels/${ucid}/${tab}?sort_by=newest${continuation ? `&continuation=${encodeURIComponent(continuation)}` : ""}`;
    const data = await getJson(url, ctx.signal);
    if (data.error) throw new Error(data.error);
    const batch: Json[] = data.videos ?? [];
    for (const v of batch) acc.push(mapInvVideo(v, acc.length));
    continuation = data.continuation;
    ctx.onProgress?.({ loaded: acc.length, total: max, stage: `Fetching ${tab}` });
    if (max && acc.length >= max) break;
    if (batch.length === 0) break;
  } while (continuation && ++guard < 400);
}

async function invChannelVideos(channel: ChannelInfo, kind: UploadKind, max: number | undefined, ctx: FetchContext): Promise<VideoItem[]> {
  return firstWorking(
    invidiousInstances(),
    async (base) => {
      const acc: VideoItem[] = [];
      const tabs: ("videos" | "shorts" | "streams")[] = kind === "all" ? ["videos", "shorts", "streams"] : kind === "videos" ? ["videos"] : kind === "shorts" ? ["shorts"] : ["streams"];
      let ok = false;
      for (const tab of tabs) {
        try {
          await invChannelTab(base, channel.id, tab, max, acc, ctx);
          ok = true;
        } catch (e) {
          if ((e as Error).name === "AbortError") throw e;
          if (tabs.length === 1) throw e;
        }
      }
      if (!ok) throw new Error("No tabs available");
      const seen = new Set<string>();
      const unique = acc.filter((v) => (seen.has(v.id) ? false : (seen.add(v.id), true)));
      if (kind === "all") unique.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
      return max ? unique.slice(0, max) : unique;
    },
    ctx.signal,
  );
}

/* ─────────────────────────────── Piped ─────────────────────────────── */

function pipedId(url: string | undefined): string | undefined {
  return url?.match(/[?&]v=([A-Za-z0-9_-]{11})/)?.[1];
}

function mapPipedVideo(s: Json, i: number): VideoItem | null {
  const id = pipedId(s.url);
  if (!id) return null;
  return {
    id,
    title: s.title ?? "(untitled)",
    channelTitle: s.uploaderName,
    channelId: s.uploaderUrl?.match(/UC[A-Za-z0-9_-]{22}/)?.[0],
    publishedAt: typeof s.uploaded === "number" && s.uploaded > 0 ? new Date(s.uploaded).toISOString() : undefined,
    thumbnail: s.thumbnail ?? thumbnailUrl(id),
    durationSec: typeof s.duration === "number" && s.duration >= 0 ? s.duration : undefined,
    position: i,
    viewCount: typeof s.views === "number" && s.views >= 0 ? s.views : undefined,
    unavailable: s.title === "[Private video]" || s.title === "[Deleted video]",
  };
}

async function pipedPlaylist(playlistId: string, max: number | undefined, ctx: FetchContext): Promise<{ info: PlaylistInfo; videos: VideoItem[] }> {
  return firstWorking(
    pipedInstances(),
    async (base) => {
      const first = await getJson(`${base}/playlists/${encodeURIComponent(playlistId)}`, ctx.signal);
      if (first.error) throw new Error(first.error);
      const info: PlaylistInfo = {
        id: playlistId,
        title: first.name ?? "Untitled playlist",
        channelTitle: first.uploader,
        channelId: first.uploaderUrl?.match(/UC[A-Za-z0-9_-]{22}/)?.[0],
        description: first.description,
        itemCount: first.videos,
        thumbnail: first.thumbnailUrl,
      };
      const videos: VideoItem[] = [];
      const push = (arr: Json[]) => {
        for (const s of arr) {
          const v = mapPipedVideo(s, videos.length);
          if (v) videos.push(v);
        }
        ctx.onProgress?.({ loaded: videos.length, total: max ? Math.min(max, info.itemCount ?? Infinity) : info.itemCount, stage: "Fetching videos" });
      };
      push(first.relatedStreams ?? []);
      let next: string | undefined = first.nextpage;
      let guard = 0;
      while (next && (!max || videos.length < max) && ++guard < 400) {
        throwIfAborted(ctx.signal);
        const page: Json = await getJson(`${base}/nextpage/playlists/${encodeURIComponent(playlistId)}?nextpage=${encodeURIComponent(next)}`, ctx.signal);
        push(page.relatedStreams ?? []);
        next = page.nextpage;
      }
      return { info, videos: max ? videos.slice(0, max) : videos };
    },
    ctx.signal,
  );
}

function mapPipedChannel(c: Json, fallbackId?: string): ChannelInfo {
  const id = c.id ?? fallbackId;
  return {
    id,
    title: c.name ?? "Unknown channel",
    description: c.description,
    thumbnail: c.avatarUrl,
    uploadsPlaylistId: uploadsPlaylistFor(id),
    subscriberCount: typeof c.subscriberCount === "number" && c.subscriberCount >= 0 ? c.subscriberCount : undefined,
  };
}

async function pipedFetchChannel(base: string, ref: ChannelRef, signal?: AbortSignal): Promise<Json> {
  const attempts: string[] = [];
  switch (ref.kind) {
    case "id":
      attempts.push(`/channel/${ref.value}`);
      break;
    case "handle":
      attempts.push(`/c/@${ref.value}`, `/c/${ref.value}`, `/user/${ref.value}`);
      break;
    case "username":
      attempts.push(`/user/${ref.value}`, `/c/@${ref.value}`, `/c/${ref.value}`);
      break;
    case "custom":
      attempts.push(`/c/${ref.value}`, `/c/@${ref.value}`, `/user/${ref.value}`);
      break;
    case "video": {
      const s = await getJson(`${base}/streams/${ref.value}`, signal);
      const id = s.uploaderUrl?.match(/UC[A-Za-z0-9_-]{22}/)?.[0];
      if (!id) throw new Error("Channel not found via video");
      attempts.push(`/channel/${id}`);
    }
  }
  let lastErr: unknown;
  for (const p of attempts) {
    try {
      const c = await getJson(base + p, signal);
      if (c.error) throw new Error(c.error);
      if (c.id || c.name) return c;
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      lastErr = e;
    }
  }
  throw lastErr ?? new Error("Channel not found");
}

async function pipedResolveChannel(ref: ChannelRef, ctx: FetchContext): Promise<ChannelInfo> {
  return firstWorking(
    pipedInstances(),
    async (base) => {
      const c = await pipedFetchChannel(base, ref, ctx.signal);
      return mapPipedChannel(c, ref.kind === "id" ? ref.value : undefined);
    },
    ctx.signal,
  );
}

async function pipedChannelVideos(channel: ChannelInfo, kind: UploadKind, max: number | undefined, ctx: FetchContext): Promise<VideoItem[]> {
  return firstWorking(
    pipedInstances(),
    async (base) => {
      const c = await getJson(`${base}/channel/${channel.id}`, ctx.signal);
      if (c.error) throw new Error(c.error);
      const videos: VideoItem[] = [];
      const push = (arr: Json[], stage: string) => {
        for (const s of arr) {
          const v = mapPipedVideo(s, videos.length);
          if (v) videos.push(v);
        }
        ctx.onProgress?.({ loaded: videos.length, total: max, stage });
      };

      const wantVideos = kind === "all" || kind === "videos";
      if (wantVideos) {
        push(c.relatedStreams ?? [], "Fetching videos");
        let next: string | undefined = c.nextpage;
        let guard = 0;
        while (next && (!max || videos.length < max) && ++guard < 400) {
          throwIfAborted(ctx.signal);
          const page: Json = await getJson(`${base}/nextpage/channel/${channel.id}?nextpage=${encodeURIComponent(next)}`, ctx.signal);
          push(page.relatedStreams ?? [], "Fetching videos");
          next = page.nextpage;
        }
      }

      const tabNames = kind === "all" ? ["shorts", "livestreams"] : kind === "shorts" ? ["shorts"] : kind === "live" ? ["livestreams"] : [];
      for (const name of tabNames) {
        const tab = (c.tabs as Json[] | undefined)?.find((t) => t.name === name);
        if (!tab?.data) continue;
        try {
          let page: Json = await getJson(`${base}/channels/tabs?data=${encodeURIComponent(tab.data)}`, ctx.signal);
          push(page.content ?? [], `Fetching ${name}`);
          let guard = 0;
          while (page.nextpage && (!max || videos.length < max) && ++guard < 400) {
            throwIfAborted(ctx.signal);
            page = await getJson(`${base}/channels/tabs?data=${encodeURIComponent(tab.data)}&nextpage=${encodeURIComponent(page.nextpage)}`, ctx.signal);
            push(page.content ?? [], `Fetching ${name}`);
          }
        } catch (e) {
          if ((e as Error).name === "AbortError") throw e;
          if (!wantVideos) throw e;
        }
      }

      const seen = new Set<string>();
      const unique = videos.filter((v) => (seen.has(v.id) ? false : (seen.add(v.id), true)));
      if (kind === "all") unique.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
      return max ? unique.slice(0, max) : unique;
    },
    ctx.signal,
  );
}

/* ──────────────────────────────── RSS ──────────────────────────────── */

function parseFeed(xml: string): { title: string; author?: string; channelId?: string; entries: VideoItem[] } {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("Invalid feed");
  const get = (el: Element | Document, tag: string) => el.getElementsByTagName(tag)[0]?.textContent?.trim() ?? undefined;
  const feed = doc.documentElement;
  const title = get(feed, "title") ?? "Untitled";
  const author = feed.getElementsByTagName("author")[0]?.getElementsByTagName("name")[0]?.textContent?.trim();
  const channelId = get(feed, "yt:channelId") ?? feed.getElementsByTagName("author")[0]?.getElementsByTagName("uri")[0]?.textContent?.match(/UC[A-Za-z0-9_-]{22}/)?.[0];
  const entries: VideoItem[] = [];
  const list = Array.from(doc.getElementsByTagName("entry"));
  list.forEach((entry, i) => {
    const id = get(entry, "yt:videoId");
    if (!id) return;
    const views = entry.getElementsByTagName("media:statistics")[0]?.getAttribute("views");
    entries.push({
      id,
      title: get(entry, "title") ?? "(untitled)",
      channelTitle: entry.getElementsByTagName("author")[0]?.getElementsByTagName("name")[0]?.textContent?.trim(),
      channelId: get(entry, "yt:channelId"),
      publishedAt: get(entry, "published"),
      thumbnail: entry.getElementsByTagName("media:thumbnail")[0]?.getAttribute("url") ?? thumbnailUrl(id),
      position: i,
      viewCount: views ? Number(views) : undefined,
    });
  });
  return { title, author, channelId, entries };
}

const RSS_NOTE = "RSS feeds only expose the 15 most recent videos. Add a free API key in Settings for complete results.";

async function rssPlaylist(playlistId: string, ctx: FetchContext): Promise<{ info: PlaylistInfo; videos: VideoItem[] }> {
  const xml = await viaProxy(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`, ctx.signal);
  const feed = parseFeed(xml);
  ctx.onProgress?.({ loaded: feed.entries.length, total: feed.entries.length, stage: "Fetching videos" });
  return {
    info: { id: playlistId, title: feed.title, channelTitle: feed.author, channelId: feed.channelId, itemCount: undefined },
    videos: feed.entries,
  };
}

async function scrapeChannelId(path: string, signal?: AbortSignal): Promise<string> {
  const html = await viaProxy(`https://www.youtube.com/${path}`, signal);
  const m =
    html.match(/"channelId":"(UC[A-Za-z0-9_-]{22})"/) ??
    html.match(/"externalId":"(UC[A-Za-z0-9_-]{22})"/) ??
    html.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})/) ??
    html.match(/itemprop="identifier" content="(UC[A-Za-z0-9_-]{22})"/);
  if (!m) throw new Error("Could not find channel ID on page");
  return m[1];
}

async function rssResolveChannel(ref: ChannelRef, ctx: FetchContext): Promise<ChannelInfo> {
  let ucid: string;
  switch (ref.kind) {
    case "id":
      ucid = ref.value;
      break;
    case "video": {
      // oEmbed is CORS-enabled and gives the uploader URL
      const o = await getJson(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${ref.value}`)}&format=json`, ctx.signal);
      const authorUrl: string = o.author_url ?? "";
      const m = authorUrl.match(/UC[A-Za-z0-9_-]{22}/);
      ucid = m ? m[0] : await scrapeChannelId(authorUrl.replace(/^https?:\/\/(www\.)?youtube\.com\//, ""), ctx.signal);
      break;
    }
    case "handle":
      ucid = await scrapeChannelId(`@${encodeURIComponent(ref.value)}`, ctx.signal);
      break;
    case "username":
      ucid = await scrapeChannelId(`user/${encodeURIComponent(ref.value)}`, ctx.signal);
      break;
    case "custom":
      ucid = await scrapeChannelId(`c/${encodeURIComponent(ref.value)}`, ctx.signal);
      break;
  }
  if (!isChannelId(ucid)) throw new Error("Bad channel id");
  const xml = await viaProxy(`https://www.youtube.com/feeds/videos.xml?channel_id=${ucid}`, ctx.signal);
  const feed = parseFeed(xml);
  return {
    id: ucid,
    title: feed.author ?? feed.title,
    uploadsPlaylistId: uploadsPlaylistFor(ucid),
    handle: ref.kind === "handle" ? ref.value : undefined,
  };
}

async function rssChannelVideos(channel: ChannelInfo, ctx: FetchContext): Promise<VideoItem[]> {
  const xml = await viaProxy(`https://www.youtube.com/feeds/videos.xml?channel_id=${channel.id}`, ctx.signal);
  const feed = parseFeed(xml);
  ctx.onProgress?.({ loaded: feed.entries.length, total: feed.entries.length, stage: "Fetching videos" });
  return feed.entries;
}

/* ────────────────────────────── Hashtags ───────────────────────────── */

function dedupeVideos(videos: VideoItem[], max: number | undefined): VideoItem[] {
  const seen = new Set<string>();
  const unique = videos.filter((v) => (seen.has(v.id) ? false : (seen.add(v.id), true)));
  return max ? unique.slice(0, max) : unique;
}

/** Invidious serves hashtag pages at /api/v1/hashtag/:tag (60 results per page). */
async function invHashtagVideos(hashtag: string, max: number | undefined, ctx: FetchContext): Promise<VideoItem[]> {
  return firstWorking(
    invidiousInstances(),
    async (base) => {
      const acc: VideoItem[] = [];
      const pageLimit = max ? Math.ceil(max / 60) : 100;
      for (let page = 1; page <= pageLimit; page++) {
        throwIfAborted(ctx.signal);
        const data = await getJson(`${base}/api/v1/hashtag/${encodeURIComponent(hashtag)}?page=${page}`, ctx.signal);
        if (data.error) throw new Error(String(data.error));
        if (!Array.isArray(data.results)) throw new Error("Unexpected response");
        for (const item of data.results) {
          // The endpoint can also return channels; only videos are pickable.
          if (!item?.videoId) continue;
          acc.push(mapInvVideo(item, acc.length));
        }
        ctx.onProgress?.({ loaded: acc.length, total: max, stage: "Fetching hashtag videos" });
        if ((data.results as Json[]).length === 0) break;
        if (max && acc.length >= max) break;
      }
      const unique = dedupeVideos(acc, max);
      if (unique.length === 0) throw new Error("No videos returned");
      return unique;
    },
    ctx.signal,
  );
}

/** Scrape the public youtube.com/hashtag/:tag page through the CORS proxy chain. */
async function pageHashtagVideos(hashtag: string, max: number | undefined, ctx: FetchContext): Promise<VideoItem[]> {
  const html = await viaProxy(`https://www.youtube.com/hashtag/${encodeURIComponent(hashtag)}`, ctx.signal);
  const videos = dedupeVideos(parseHashtagPage(html).filter((v) => !v.unavailable), max);
  if (videos.length === 0) throw new Error("No videos found on hashtag page");
  ctx.onProgress?.({ loaded: videos.length, total: videos.length, stage: "Fetching hashtag videos" });
  return videos;
}

const HASHTAG_PROXY_NOTE =
  "Hashtag results were scraped from YouTube's public hashtag page, which only shows the most recent ~48 videos and publishes relative dates (\"2 years ago\"). Add a free API key in Settings for accurate dates and up to 500 results.";

/* ─────────────────────────── Provider chain ────────────────────────── */

const unavailableError = (subject = "Lite mode") =>
  new YtError(
    "lite-unavailable",
    "None of the free public data sources are reachable right now.",
    `${subject} depends on community-run mirrors and CORS proxies that are often rate-limited or offline. Add a free YouTube Data API key in Settings for fast, reliable results.`,
  );

async function chain<T>(steps: { name: ProviderName; run: () => Promise<T>; note?: string }[], signal?: AbortSignal, subject?: string): Promise<LiteResult<T>> {
  for (const step of steps) {
    throwIfAborted(signal);
    try {
      const data = await step.run();
      return { data, provider: step.name, note: step.note };
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      console.warn(`[lite] ${step.name} failed:`, e);
    }
  }
  throw unavailableError(subject);
}

export function liteGetPlaylist(playlistId: string, max: number | undefined, ctx: FetchContext) {
  return chain<{ info: PlaylistInfo; videos: VideoItem[] }>(
    [
      { name: "Invidious", run: () => invPlaylist(playlistId, max, ctx) },
      { name: "Piped", run: () => pipedPlaylist(playlistId, max, ctx) },
      { name: "RSS", run: () => rssPlaylist(playlistId, ctx), note: RSS_NOTE },
    ],
    ctx.signal,
  );
}

export function liteResolveChannel(ref: ChannelRef, ctx: FetchContext) {
  ctx.onProgress?.({ loaded: 0, stage: "Resolving channel" });
  return chain<ChannelInfo>(
    [
      { name: "Invidious", run: () => invResolveChannel(ref, ctx) },
      { name: "Piped", run: () => pipedResolveChannel(ref, ctx) },
      { name: "RSS", run: () => rssResolveChannel(ref, ctx) },
    ],
    ctx.signal,
  );
}

export function liteListChannelVideos(channel: ChannelInfo, kind: UploadKind, max: number | undefined, ctx: FetchContext) {
  return chain<VideoItem[]>(
    [
      { name: "Invidious", run: () => invChannelVideos(channel, kind, max, ctx) },
      { name: "Piped", run: () => pipedChannelVideos(channel, kind, max, ctx) },
      { name: "RSS", run: () => rssChannelVideos(channel, ctx), note: RSS_NOTE + (kind !== "all" ? " Content-type filters are not available in RSS mode." : "") },
    ],
    ctx.signal,
  );
}

export function liteListHashtagVideos(hashtag: string, max: number | undefined, ctx: FetchContext) {
  return chain<VideoItem[]>(
    [
      { name: "Invidious", run: () => invHashtagVideos(hashtag, max, ctx) },
      { name: "YouTube page", run: () => pageHashtagVideos(hashtag, max, ctx), note: HASHTAG_PROXY_NOTE },
    ],
    ctx.signal,
    "Hashtag search",
  );
}
