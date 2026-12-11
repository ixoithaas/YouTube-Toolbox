import { AtSign, Calendar, Check, Copy, Dices, ExternalLink, Eye, History, Play, RotateCcw, Trash2, Users, Video } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorPanel, LoadingPanel, ProviderBadge, Thumb, ToolHeader, useTask } from "@/components/shared";
import { Alert, Badge, Button, Card, Field, Input, Kbd, Segmented, Select, Toggle } from "@/components/ui";
import { formatCompact, formatDate, formatDuration, formatNumber, thumbnailUrl, timeAgo, videoUrl } from "@/lib/format";
import { parseChannelInput } from "@/lib/parse";
import { copyText } from "@/lib/playlist-export";
import { fetchChannel, fetchChannelVideos, hasApiKey, type ChannelResult, type ChannelVideosResult } from "@/lib/provider";
import { getHashParam } from "@/lib/router";
import { useSettings } from "@/lib/settings";
import type { ChannelInfo, UploadKind, VideoItem } from "@/lib/types";
import { findTool } from "@/tools/registry";
import { cn } from "@/utils/cn";

const EXAMPLES = [
  { label: "@veritasium", value: "@veritasium" },
  { label: "@TomScottGo", value: "@TomScottGo" },
  { label: "@NASA", value: "@NASA" },
];

type DurationPreset = "any" | "short" | "medium" | "long" | "xl";
const DURATION_PRESETS: Record<DurationPreset, { label: string; min?: number; max?: number }> = {
  any: { label: "Any length" },
  short: { label: "Under 4 min", max: 240 },
  medium: { label: "4 – 20 min", min: 240, max: 1200 },
  long: { label: "20 – 60 min", min: 1200, max: 3600 },
  xl: { label: "Over 1 hour", min: 3600 },
};

interface LoadResult extends ChannelVideosResult {
  channel: ChannelInfo;
  channelProvider: ChannelResult["provider"];
}

function randomIndex(n: number): number {
  if (n <= 0) return -1;
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % n;
  }
  return Math.floor(Math.random() * n);
}

export default function RandomVideoPicker({ onOpenSettings }: { onOpenSettings: () => void }) {
  const tool = findTool("random-video")!;
  const [settings] = useSettings();
  const [input, setInput] = useState("");
  const [touched, setTouched] = useState(false);
  const [kind, setKind] = useState<UploadKind>("videos");
  const [maxCount, setMaxCount] = useState<string>("1000");
  const [withDurations, setWithDurations] = useState(true);
  const [channel, setChannel] = useState<ChannelInfo | null>(null);
  const task = useTask<LoadResult>();

  // picker state
  const [picked, setPicked] = useState<VideoItem | null>(null);
  const [history, setHistory] = useState<VideoItem[]>([]);
  const [rolling, setRolling] = useState(false);
  const [rollFrame, setRollFrame] = useState<VideoItem | null>(null);
  const [playing, setPlaying] = useState(false);
  const [copied, setCopied] = useState(false);

  // filters
  const [durPreset, setDurPreset] = useState<DurationPreset>("any");
  const [yearFrom, setYearFrom] = useState<string>("");
  const [yearTo, setYearTo] = useState<string>("");
  const [keyword, setKeyword] = useState("");
  const [noRepeats, setNoRepeats] = useState(true);

  const ref = useMemo(() => parseChannelInput(input), [input]);
  const invalid = touched && input.trim().length > 0 && !ref;

  const start = (r = ref) => {
    if (!r) {
      setTouched(true);
      return;
    }
    setChannel(null);
    setPicked(null);
    setHistory([]);
    setPlaying(false);
    const max = maxCount === "all" ? undefined : Number(maxCount);
    void task.run(async (signal, onProgress) => {
      const ch = await fetchChannel(r, { signal, onProgress });
      setChannel(ch.channel);
      const vids = await fetchChannelVideos(ch.channel, { kind, max, withDurations: withDurations && hasApiKey() }, { signal, onProgress });
      return { ...vids, channel: ch.channel, channelProvider: ch.provider, note: vids.note ?? ch.note };
    });
  };

  useEffect(() => {
    const q = getHashParam("q") ?? getHashParam("channel");
    if (q) {
      setInput(q);
      const r = parseChannelInput(q);
      if (r) start(r);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const result = task.status === "done" ? task.data! : null;
  const videos = useMemo(() => (result?.videos ?? []).filter((v) => !v.unavailable), [result]);

  const years = useMemo(() => {
    const ys = new Set<number>();
    for (const v of videos) if (v.publishedAt) ys.add(new Date(v.publishedAt).getFullYear());
    return Array.from(ys).filter((y) => !Number.isNaN(y)).sort((a, b) => a - b);
  }, [videos]);

  const hasDurations = useMemo(() => videos.some((v) => v.durationSec !== undefined), [videos]);

  const pool = useMemo(() => {
    const preset = DURATION_PRESETS[durPreset];
    const kw = keyword.trim().toLowerCase();
    const from = yearFrom ? Number(yearFrom) : undefined;
    const to = yearTo ? Number(yearTo) : undefined;
    return videos.filter((v) => {
      if (preset.min !== undefined || preset.max !== undefined) {
        if (v.durationSec === undefined) return false;
        if (preset.min !== undefined && v.durationSec < preset.min) return false;
        if (preset.max !== undefined && v.durationSec >= preset.max) return false;
      }
      if (from !== undefined || to !== undefined) {
        if (!v.publishedAt) return false;
        const y = new Date(v.publishedAt).getFullYear();
        if (from !== undefined && y < from) return false;
        if (to !== undefined && y > to) return false;
      }
      if (kw && !v.title.toLowerCase().includes(kw)) return false;
      return true;
    });
  }, [videos, durPreset, keyword, yearFrom, yearTo]);

  const seen = useMemo(() => new Set(history.map((h) => h.id)), [history]);
  const freshPool = useMemo(() => (noRepeats ? pool.filter((v) => !seen.has(v.id)) : pool), [pool, noRepeats, seen]);
  const effectivePool = freshPool.length > 0 ? freshPool : pool;
  const exhausted = noRepeats && pool.length > 0 && freshPool.length === 0;

  const rollTimer = useRef<number | null>(null);
  const pick = useCallback(() => {
    if (effectivePool.length === 0 || rolling) return;
    const target = effectivePool[randomIndex(effectivePool.length)];
    setPlaying(false);
    setRolling(true);
    let frames = 0;
    const totalFrames = Math.min(10, Math.max(4, effectivePool.length));
    const tick = () => {
      frames++;
      if (frames >= totalFrames) {
        setRollFrame(null);
        setPicked(target);
        setHistory((h) => [target, ...h.filter((x) => x.id !== target.id)].slice(0, 50));
        setRolling(false);
        return;
      }
      setRollFrame(effectivePool[randomIndex(effectivePool.length)]);
      rollTimer.current = window.setTimeout(tick, 45 + frames * 18);
    };
    tick();
  }, [effectivePool, rolling]);

  useEffect(() => () => {
    if (rollTimer.current) window.clearTimeout(rollTimer.current);
  }, []);

  // keyboard shortcut: R or Space (outside inputs)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (!result) return;
      if (e.key === "r" || e.key === "R" || (e.key === " " && !playing)) {
        e.preventDefault();
        pick();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pick, result, playing]);

  const copyLink = async () => {
    if (!picked) return;
    if (await copyText(videoUrl(picked.id))) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  const shown = rollFrame ?? picked;

  return (
    <div className="space-y-6">
      <ToolHeader tool={tool} />

      <Card className="animate-fade-up p-5 sm:p-6" glow>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            start();
          }}
          className="space-y-4"
        >
          <Field label="Channel URL, @handle, or ID">
            <div className="flex flex-col gap-3 sm:flex-row">
              <Input
                className="flex-1"
                placeholder="https://www.youtube.com/@handle  ·  @handle  ·  UC…  ·  or any video link from the channel"
                value={input}
                invalid={invalid}
                onChange={(e) => {
                  setInput(e.target.value);
                  setTouched(false);
                }}
                onBlur={() => setTouched(true)}
                leftIcon={<AtSign className="h-4 w-4" />}
                autoFocus
              />
              <Button type="submit" size="lg" className="sm:w-44" loading={task.status === "running"} icon={<Dices className="h-4 w-4" />}>
                Load channel
              </Button>
            </div>
          </Field>
          {invalid && <p className="text-xs text-red-300">Couldn't recognise that. Try a channel URL, an @handle, a UC… channel ID, or a video link.</p>}

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Content">
              <Segmented<UploadKind>
                value={kind}
                onChange={setKind}
                size="sm"
                className="w-full [&>button]:flex-1"
                options={[
                  { value: "videos", label: "Videos" },
                  { value: "shorts", label: "Shorts" },
                  { value: "live", label: "Live" },
                  { value: "all", label: "All" },
                ]}
              />
            </Field>
            <Field label="Load up to">
              <Select value={maxCount} onChange={(e) => setMaxCount(e.target.value)}>
                <option value="200">200 newest videos</option>
                <option value="500">500 newest videos</option>
                <option value="1000">1,000 newest videos</option>
                <option value="2500">2,500 newest videos</option>
                <option value="5000">5,000 newest videos</option>
                <option value="all">Everything</option>
              </Select>
            </Field>
            <Field label="Details">
              <div className="flex h-10 items-center">
                <Toggle
                  checked={withDurations && hasApiKey()}
                  disabled={!settings.apiKey}
                  onChange={setWithDurations}
                  label={<span className="text-xs">Fetch durations &amp; views</span>}
                  hint={!settings.apiKey ? <span>API mode only</span> : <span>enables length filter</span>}
                />
              </div>
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            <span>Try:</span>
            {EXAMPLES.map((ex) => (
              <button
                key={ex.value}
                type="button"
                onClick={() => {
                  setInput(ex.value);
                  setTouched(false);
                  start(parseChannelInput(ex.value));
                }}
                className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-zinc-300 transition-colors hover:border-zinc-600 hover:text-white"
              >
                {ex.label}
              </button>
            ))}
          </div>
        </form>
      </Card>

      {!settings.apiKey && task.status === "idle" && (
        <Alert tone="warn" title="Running in Lite mode">
          Channel uploads come from public mirrors that may be offline or capped at the 15 newest videos — not very random.{" "}
          <button onClick={onOpenSettings} className="font-medium text-amber-200 underline underline-offset-2 hover:text-white">
            Add a free API key
          </button>{" "}
          to load a channel's entire back-catalogue.
        </Alert>
      )}

      {task.status === "running" && (
        <div className="space-y-4">
          {channel && <ChannelCard channel={channel} />}
          <LoadingPanel progress={task.progress} onCancel={task.cancel} label="Finding channel" />
        </div>
      )}
      {task.status === "error" && <ErrorPanel error={task.error} onOpenSettings={onOpenSettings} onDismiss={task.reset} />}

      {result && (
        <div className="animate-fade-up space-y-6">
          <ChannelCard channel={result.channel} provider={result.provider} loaded={videos.length} kind={result.usedKind} requestedKind={kind} note={result.note} />

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Picker stage */}
            <div className="space-y-4 lg:col-span-2">
              <Card className="overflow-hidden">
                {shown ? (
                  <div>
                    <div className="relative aspect-video w-full bg-black">
                      {playing && picked && !rolling ? (
                        <iframe
                          key={picked.id}
                          className="absolute inset-0 h-full w-full"
                          src={`https://www.youtube-nocookie.com/embed/${picked.id}?autoplay=1&rel=0`}
                          title={picked.title}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                          allowFullScreen
                        />
                      ) : (
                        <button className="group absolute inset-0 h-full w-full" onClick={() => !rolling && setPlaying(true)} aria-label="Play video">
                          <img src={thumbnailUrl(shown.id, "hq")} alt="" className={cn("h-full w-full object-cover transition-all duration-150", rolling ? "scale-105 blur-[2px] brightness-75" : "group-hover:scale-[1.02]")} />
                          {!rolling && (
                            <span className="absolute inset-0 flex items-center justify-center">
                              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-500/90 text-white shadow-2xl transition-transform group-hover:scale-110">
                                <Play className="ml-1 h-7 w-7 fill-current" />
                              </span>
                            </span>
                          )}
                          {shown.durationSec !== undefined && !rolling && (
                            <span className="absolute bottom-3 right-3 rounded-md bg-black/80 px-2 py-0.5 font-mono text-xs text-white">{formatDuration(shown.durationSec)}</span>
                          )}
                        </button>
                      )}
                    </div>
                    <div className="p-5">
                      <div className={cn("transition-opacity", rolling && "opacity-40")}>
                        <h2 className="font-display text-lg font-semibold leading-snug sm:text-xl">{shown.title}</h2>
                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-zinc-400">
                          {shown.publishedAt && (
                            <span className="inline-flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5" /> {formatDate(shown.publishedAt)} <span className="text-zinc-600">· {timeAgo(shown.publishedAt)}</span>
                            </span>
                          )}
                          {shown.viewCount !== undefined && (
                            <span className="inline-flex items-center gap-1.5">
                              <Eye className="h-3.5 w-3.5" /> {formatCompact(shown.viewCount)} views
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <Button onClick={pick} disabled={rolling || effectivePool.length === 0} icon={<Dices className="h-4 w-4" />}>
                          Pick another
                        </Button>
                        <Button variant="secondary" onClick={() => window.open(videoUrl(shown.id), "_blank", "noopener")} icon={<ExternalLink className="h-4 w-4" />} disabled={rolling}>
                          Open on YouTube
                        </Button>
                        <Button variant="ghost" onClick={copyLink} icon={copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />} disabled={rolling}>
                          {copied ? "Copied" : "Copy link"}
                        </Button>
                        <span className="ml-auto hidden items-center gap-1.5 text-xs text-zinc-500 sm:flex">
                          press <Kbd>R</Kbd> to reroll
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="relative flex flex-col items-center justify-center px-6 py-16 text-center">
                    <div className="bg-grid absolute inset-0" />
                    <div className="relative">
                      <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-violet-500 to-fuchsia-600 shadow-[0_20px_60px_-20px_rgba(168,85,247,0.8)]">
                        <Dices className="h-10 w-10 text-white" />
                      </div>
                      <h2 className="mt-6 font-display text-2xl font-bold">{formatNumber(pool.length)} videos in the hat</h2>
                      <p className="mx-auto mt-2 max-w-md text-sm text-zinc-400">Hit the button and we'll pull one at random. Tweak the filters on the right to narrow things down.</p>
                      <Button size="lg" className="mt-6" onClick={pick} disabled={pool.length === 0} icon={<Dices className="h-5 w-5" />}>
                        Pick a random video
                      </Button>
                      <p className="mt-3 text-xs text-zinc-600">
                        or press <Kbd>R</Kbd>
                      </p>
                    </div>
                  </div>
                )}
              </Card>

              {pool.length === 0 && videos.length > 0 && (
                <Alert tone="warn" title="No videos match your filters.">
                  Loosen the length, year or keyword filters to get candidates back.
                </Alert>
              )}
              {exhausted && (
                <Alert tone="info" title="You've seen every match!">
                  All {formatNumber(pool.length)} matching videos have been picked. Picking again will start repeating — or{" "}
                  <button className="font-medium underline underline-offset-2" onClick={() => setHistory([])}>
                    clear the history
                  </button>
                  .
                </Alert>
              )}
            </div>

            {/* Filters + history */}
            <div className="space-y-4">
              <Card className="p-5">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold">Filters</h3>
                  <span className="text-xs text-zinc-500">
                    {formatNumber(effectivePool.length)} / {formatNumber(videos.length)}
                  </span>
                </div>
                <div className="mt-4 space-y-4">
                  <Field label="Length" hint={!hasDurations ? "Durations unavailable for this load" : undefined}>
                    <Select value={durPreset} onChange={(e) => setDurPreset(e.target.value as DurationPreset)} disabled={!hasDurations}>
                      {(Object.keys(DURATION_PRESETS) as DurationPreset[]).map((k) => (
                        <option key={k} value={k}>
                          {DURATION_PRESETS[k].label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Published">
                    <div className="grid grid-cols-2 gap-2">
                      <Select value={yearFrom} onChange={(e) => setYearFrom(e.target.value)}>
                        <option value="">From any</option>
                        {years.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </Select>
                      <Select value={yearTo} onChange={(e) => setYearTo(e.target.value)}>
                        <option value="">To any</option>
                        {years.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </Field>
                  <Field label="Title contains">
                    <Input className="[&>input]:h-10" placeholder="e.g. interview" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
                  </Field>
                  <Toggle checked={noRepeats} onChange={setNoRepeats} label="Don't repeat videos" hint="Skips anything already picked this session" />
                  {(durPreset !== "any" || yearFrom || yearTo || keyword) && (
                    <button
                      onClick={() => {
                        setDurPreset("any");
                        setYearFrom("");
                        setYearTo("");
                        setKeyword("");
                      }}
                      className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
                    >
                      <RotateCcw className="h-3 w-3" /> Reset filters
                    </button>
                  )}
                </div>
              </Card>

              <Card className="flex max-h-[420px] flex-col overflow-hidden">
                <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-3">
                  <h3 className="flex items-center gap-2 font-display text-base font-semibold">
                    <History className="h-4 w-4 text-zinc-500" /> History
                  </h3>
                  {history.length > 0 && (
                    <button onClick={() => setHistory([])} className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white">
                      <Trash2 className="h-3 w-3" /> Clear
                    </button>
                  )}
                </div>
                {history.length === 0 ? (
                  <p className="px-5 py-8 text-center text-sm text-zinc-500">Picked videos show up here.</p>
                ) : (
                  <ul className="divide-y divide-zinc-800/60 overflow-y-auto">
                    {history.map((v, i) => (
                      <li key={v.id}>
                        <button
                          onClick={() => {
                            setPicked(v);
                            setPlaying(false);
                          }}
                          className={cn("flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-zinc-800/40", picked?.id === v.id && "bg-zinc-800/40")}
                        >
                          <span className="w-4 shrink-0 font-mono text-[11px] text-zinc-600">{i + 1}</span>
                          <Thumb id={v.id} src={v.thumbnail} className="aspect-video w-16 shrink-0 rounded-md" />
                          <span className="line-clamp-2 flex-1 text-[13px] leading-snug text-zinc-300">{v.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ChannelCard({ channel, provider, loaded, kind, requestedKind, note }: { channel: ChannelInfo; provider?: ChannelResult["provider"]; loaded?: number; kind?: UploadKind; requestedKind?: UploadKind; note?: string }) {
  const kindLabel: Record<UploadKind, string> = { all: "uploads", videos: "videos", shorts: "Shorts", live: "live streams" };
  return (
    <Card className="p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          {channel.thumbnail ? (
            <img src={channel.thumbnail} alt="" className="h-16 w-16 shrink-0 rounded-full border border-zinc-800 object-cover" referrerPolicy="no-referrer" />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-xl font-bold text-zinc-400">{channel.title.slice(0, 1)}</div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl font-semibold leading-tight">{channel.title}</h2>
              {provider && <ProviderBadge provider={provider} />}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-400">
              {channel.handle && <span>@{channel.handle}</span>}
              {channel.subscriberCount !== undefined && (
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" /> {formatCompact(channel.subscriberCount)} subscribers
                </span>
              )}
              {channel.videoCount !== undefined && (
                <span className="inline-flex items-center gap-1">
                  <Video className="h-3.5 w-3.5" /> {formatNumber(channel.videoCount)} videos
                </span>
              )}
            </div>
          </div>
        </div>
        {loaded !== undefined && kind && (
          <div className="sm:ml-auto sm:text-right">
            <div className="font-display text-2xl font-bold">{formatNumber(loaded)}</div>
            <div className="text-xs text-zinc-500">{kindLabel[kind]} loaded</div>
            {requestedKind && requestedKind !== kind && <Badge tone="amber" className="mt-1">no {kindLabel[requestedKind]} playlist — showing all uploads</Badge>}
          </div>
        )}
      </div>
      {note && <p className="mt-3 text-xs text-amber-300/90">{note}</p>}
      <a href={`https://www.youtube.com/channel/${channel.id}`} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 font-mono text-[11px] text-zinc-600 hover:text-zinc-300">
        {channel.id} <ExternalLink className="h-3 w-3" />
      </a>
    </Card>
  );
}
