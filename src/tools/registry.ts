import { Clock3, FileAudio, Fingerprint, Hash, Image, Link2, Shuffle, Sparkles, type LucideIcon } from "lucide-react";

export interface ToolDef {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  icon: LucideIcon;
  /** Tailwind gradient classes for the icon tile */
  accent: string;
  status: "ready" | "soon";
  keywords: string[];
}

export const TOOLS: ToolDef[] = [
  {
    slug: "playlist-converter",
    name: "Playlist → PLS / M3U8",
    tagline: "Export any YouTube playlist as a playlist file",
    description: "Turn a public YouTube playlist into a .pls, .m3u8 or .m3u file you can open in VLC, mpv, Kodi, foobar2000 and most IPTV players. Also exports TXT, CSV and JSON.",
    icon: FileAudio,
    accent: "from-brand-500 to-rose-600",
    status: "ready",
    keywords: ["pls", "m3u8", "m3u", "export", "vlc", "download"],
  },
  {
    slug: "random-video",
    name: "Random Channel Video",
    tagline: "Pick a random video from any channel",
    description: "Can't decide what to watch? Load a channel's uploads and let the picker choose. Filter by type (videos, Shorts, live), length and year, then spin again.",
    icon: Shuffle,
    accent: "from-violet-500 to-fuchsia-600",
    status: "ready",
    keywords: ["random", "shuffle", "channel", "picker"],
  },
  {
    slug: "random-hashtag-video",
    name: "Random Hashtag Video",
    tagline: "Pick a random video from any YouTube hashtag",
    description: "Give it a hashtag — #ytp, #music, #rickroll, anything with a hashtag page. We load the videos tagged with it and pick one at random. Same picker, same filters, fresh pool.",
    icon: Hash,
    accent: "from-amber-500 to-orange-600",
    status: "ready",
    keywords: ["random", "hashtag", "tag", "shuffle", "picker"],
  },
  {
    slug: "advanced-search",
    name: "Advanced YouTube Search",
    tagline: "A better YouTube search — filter by stats, not vibes",
    description: "Text search plus the filters YouTube buries: minimum views, like ratio, views-per-hour since upload, exact date windows, length, Shorts, min likes/comments and the operators YouTube keeps for itself (after:, before:, minratio:, -word). Sort by hidden gems, merge several orderings and export the lot. Needs a free API key.",
    icon: Sparkles,
    accent: "from-lime-500 to-emerald-600",
    status: "ready",
    keywords: ["search", "filter", "sort", "hidden gems", "ratio", "views per hour", "operators", "export"],
  },
  {
    slug: "thumbnail-grabber",
    name: "Thumbnail Grabber",
    tagline: "Download thumbnails in every resolution",
    description: "Grab the HD thumbnail of any video.",
    icon: Image,
    accent: "from-sky-500 to-cyan-600",
    status: "soon",
    keywords: ["thumbnail"],
  },
  {
    slug: "timestamp-link",
    name: "Timestamp Link Maker",
    tagline: "Share a video starting at the exact second",
    description: "Build start/end links and embed codes.",
    icon: Link2,
    accent: "from-emerald-500 to-teal-600",
    status: "soon",
    keywords: ["timestamp"],
  },
  {
    slug: "channel-id",
    name: "Channel ID Finder",
    tagline: "Turn @handles into UC… IDs",
    description: "Resolve handles and vanity URLs to channel IDs and RSS feeds.",
    icon: Fingerprint,
    accent: "from-yellow-500 to-amber-600",
    status: "soon",
    keywords: ["channel id"],
  },
  {
    slug: "playlist-length",
    name: "Playlist Length Calculator",
    tagline: "Total watch time at any speed",
    description: "See how long a playlist takes at 1×, 1.5× or 2×.",
    icon: Clock3,
    accent: "from-pink-500 to-rose-600",
    status: "soon",
    keywords: ["duration"],
  },
];

export const READY_TOOLS = TOOLS.filter((t) => t.status === "ready");

export function findTool(slug: string | null | undefined): ToolDef | undefined {
  return slug ? TOOLS.find((t) => t.slug === slug) : undefined;
}
