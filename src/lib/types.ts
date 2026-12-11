export interface VideoItem {
  /** 11-character YouTube video ID */
  id: string;
  title: string;
  channelTitle?: string;
  channelId?: string;
  /** ISO date string */
  publishedAt?: string;
  thumbnail?: string;
  /** Duration in seconds (if known) */
  durationSec?: number;
  /** Position inside the source playlist (0-based) */
  position?: number;
  /** True when the video is private / deleted / otherwise unplayable */
  unavailable?: boolean;
  viewCount?: number;
}

export interface PlaylistInfo {
  id: string;
  title: string;
  channelTitle?: string;
  channelId?: string;
  description?: string;
  itemCount?: number;
  thumbnail?: string;
}

export interface ChannelInfo {
  id: string;
  title: string;
  handle?: string;
  description?: string;
  thumbnail?: string;
  uploadsPlaylistId: string;
  videoCount?: number;
  subscriberCount?: number;
  viewCount?: number;
}

export type ChannelRef =
  | { kind: "id"; value: string }
  | { kind: "handle"; value: string }
  | { kind: "username"; value: string }
  | { kind: "custom"; value: string }
  | { kind: "video"; value: string };

export type UploadKind = "all" | "videos" | "shorts" | "live";

export interface Progress {
  loaded: number;
  total?: number;
  stage: string;
}

export type ProgressFn = (p: Progress) => void;

export type ProviderName = "YouTube Data API" | "Invidious" | "Piped" | "RSS" | "YouTube page";

export interface FetchContext {
  signal?: AbortSignal;
  onProgress?: ProgressFn;
}

export class YtError extends Error {
  code: string;
  hint?: string;
  constructor(code: string, message: string, hint?: string) {
    super(message);
    this.name = "YtError";
    this.code = code;
    this.hint = hint;
  }
}
