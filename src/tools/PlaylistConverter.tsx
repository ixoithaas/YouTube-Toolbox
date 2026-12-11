import { ArrowRight, Check, CheckSquare, Clock, Copy, Download, EyeOff, Link, ListMusic, Search, Square, User } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ErrorPanel, LoadingPanel, ProviderBadge, Thumb, ToolHeader, useTask } from "@/components/shared";
import { Alert, Button, Card, Field, Input, Segmented, Select, Stat, Toggle } from "@/components/ui";
import { formatDuration, formatDurationLong, formatNumber, videoUrl } from "@/lib/format";
import { parsePlaylistInput } from "@/lib/parse";
import { copyText, defaultExportOptions, downloadText, FORMAT_META, generatePlaylist, type ExportFormat, type ExportOptions, type UrlStyle } from "@/lib/playlist-export";
import { fetchPlaylist, hasApiKey, type PlaylistResult } from "@/lib/provider";
import { getHashParam } from "@/lib/router";
import { useSettings } from "@/lib/settings";
import { findTool } from "@/tools/registry";
import { cn } from "@/utils/cn";

const EXAMPLES = [
  { label: "Lo-fi beats", id: "PLOzDu-MXXLliO9fBNZOQTBDddoA3FzZUo" },
  { label: "Kurzgesagt", id: "PLFs4vir_WsTwEd-nJgVJCZPNL3HALHHpF" },
  { label: "Google Developers", id: "PLOU2XLYxmsIJGErt5rrCqaSGTMyyqNt2H" },
];

const PREVIEW_LINES = 160;

export default function PlaylistConverter({ onOpenSettings }: { onOpenSettings: () => void }) {
  const tool = findTool("playlist-converter")!;
  const [settings] = useSettings();
  const [input, setInput] = useState("");
  const [touched, setTouched] = useState(false);
  const [withDurations, setWithDurations] = useState(true);
  const [opts, setOpts] = useState<ExportOptions>(defaultExportOptions);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");
  const [copied, setCopied] = useState(false);
  const task = useTask<PlaylistResult>();
  const inputRef = useRef<HTMLInputElement>(null);

  const playlistId = useMemo(() => parsePlaylistInput(input), [input]);
  const invalid = touched && input.trim().length > 0 && !playlistId;

  const start = (id: string | null = playlistId) => {
    if (!id) {
      setTouched(true);
      return;
    }
    setExcluded(new Set());
    setFilter("");
    void task.run((signal, onProgress) => fetchPlaylist(id, { withDurations: withDurations && hasApiKey() }, { signal, onProgress }));
  };

  // Deep link support: #/playlist-converter?list=PL…
  useEffect(() => {
    const q = getHashParam("list") ?? getHashParam("q");
    if (q) {
      setInput(q);
      const id = parsePlaylistInput(q);
      if (id) start(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const result = task.status === "done" ? task.data! : null;
  const videos = result?.videos ?? [];
  const selected = useMemo(() => videos.filter((v) => !excluded.has(v.id)), [videos, excluded]);
  const generated = useMemo(() => (result ? generatePlaylist(result.info, selected, opts) : null), [result, selected, opts]);

  const stats = useMemo(() => {
    const unavailable = videos.filter((v) => v.unavailable).length;
    const known = videos.filter((v) => !v.unavailable && v.durationSec !== undefined);
    const total = known.reduce((s, v) => s + (v.durationSec ?? 0), 0);
    return { unavailable, totalDuration: known.length ? total : undefined, knownCount: known.length };
  }, [videos]);

  const visible = useMemo(() => {
    const f = filter.trim().toLowerCase();
    if (!f) return videos;
    return videos.filter((v) => v.title.toLowerCase().includes(f) || v.channelTitle?.toLowerCase().includes(f) || v.id.toLowerCase() === f);
  }, [videos, filter]);

  const toggleVideo = (id: string) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const previewText = useMemo(() => {
    if (!generated) return "";
    const lines = generated.content.split(/\r?\n/);
    if (lines.length <= PREVIEW_LINES) return generated.content;
    return lines.slice(0, PREVIEW_LINES).join("\n") + `\n… ${formatNumber(lines.length - PREVIEW_LINES)} more lines (download or copy to get the full file)`;
  }, [generated]);

  const onCopy = async () => {
    if (!generated) return;
    if (await copyText(generated.content)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <div className="space-y-6">
      <ToolHeader tool={tool} />

      {/* Input */}
      <Card className="animate-fade-up p-5 sm:p-6" glow>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            start();
          }}
          className="space-y-4"
        >
          <Field label="Playlist URL or ID">
            <div className="flex flex-col gap-3 sm:flex-row">
              <Input
                ref={inputRef}
                className="flex-1"
                placeholder="https://www.youtube.com/playlist?list=PL…"
                value={input}
                invalid={invalid}
                onChange={(e) => {
                  setInput(e.target.value);
                  setTouched(false);
                }}
                onBlur={() => setTouched(true)}
                leftIcon={<Link className="h-4 w-4" />}
                autoFocus
              />
              <Button type="submit" size="lg" className="sm:w-44" loading={task.status === "running"} icon={<ArrowRight className="h-4 w-4" />}>
                Convert
              </Button>
            </div>
          </Field>
          {invalid && <p className="text-xs text-red-300">That doesn't look like a playlist link. Paste a URL containing <code className="font-mono">list=</code> or a raw playlist ID.</p>}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              <span>Try:</span>
              {EXAMPLES.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => {
                    setInput(`https://www.youtube.com/playlist?list=${ex.id}`);
                    setTouched(false);
                    start(ex.id);
                  }}
                  className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-zinc-300 transition-colors hover:border-zinc-600 hover:text-white"
                >
                  {ex.label}
                </button>
              ))}
            </div>
            <Toggle
              checked={withDurations && hasApiKey()}
              disabled={!settings.apiKey}
              onChange={setWithDurations}
              label={<span className="text-xs">Fetch durations</span>}
              hint={!settings.apiKey ? <span>API mode only</span> : undefined}
            />
          </div>
        </form>
      </Card>

      {!settings.apiKey && task.status === "idle" && (
        <Alert tone="warn" title="Running in Lite mode">
          Without an API key, playlists are fetched through public mirrors, which can be slow or offline, and may be limited to 15 videos.{" "}
          <button onClick={onOpenSettings} className="font-medium text-amber-200 underline underline-offset-2 hover:text-white">
            Add a free API key
          </button>{" "}
          for complete, instant results.
        </Alert>
      )}

      {task.status === "running" && <LoadingPanel progress={task.progress} onCancel={task.cancel} label="Loading playlist" />}
      {task.status === "error" && <ErrorPanel error={task.error} onOpenSettings={onOpenSettings} onDismiss={task.reset} />}

      {result && generated && (
        <div className="animate-fade-up space-y-6">
          {/* Playlist summary */}
          <Card className="overflow-hidden">
            <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
              {(result.info.thumbnail || videos[0]) && (
                <Thumb id={videos[0]?.id ?? ""} src={result.info.thumbnail ?? videos[0]?.thumbnail} className="aspect-video w-full shrink-0 rounded-xl sm:w-48" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <ProviderBadge provider={result.provider} />
                  <span className="font-mono text-[11px] text-zinc-500">{result.info.id}</span>
                </div>
                <h2 className="mt-2 font-display text-xl font-semibold leading-snug sm:text-2xl">{result.info.title}</h2>
                {result.info.channelTitle && (
                  <div className="mt-1 flex items-center gap-1.5 text-sm text-zinc-400">
                    <User className="h-3.5 w-3.5" /> {result.info.channelTitle}
                  </div>
                )}
                {result.note && <p className="mt-2 text-xs text-amber-300/90">{result.note}</p>}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-px border-t border-zinc-800/80 bg-zinc-800/60 sm:grid-cols-4">
              <div className="bg-zinc-950/60 px-5 py-3">
                <div className="text-[11px] uppercase tracking-wider text-zinc-500">Videos</div>
                <div className="font-display text-lg font-semibold">{formatNumber(videos.length)}</div>
              </div>
              <div className="bg-zinc-950/60 px-5 py-3">
                <div className="text-[11px] uppercase tracking-wider text-zinc-500">In export</div>
                <div className="font-display text-lg font-semibold">{formatNumber(generated.count)}</div>
              </div>
              <div className="bg-zinc-950/60 px-5 py-3">
                <div className="text-[11px] uppercase tracking-wider text-zinc-500">Unavailable</div>
                <div className={cn("font-display text-lg font-semibold", stats.unavailable > 0 && "text-amber-300")}>{formatNumber(stats.unavailable)}</div>
              </div>
              <div className="bg-zinc-950/60 px-5 py-3">
                <div className="text-[11px] uppercase tracking-wider text-zinc-500">Total length</div>
                <div className="font-display text-lg font-semibold">{stats.totalDuration !== undefined ? formatDurationLong(stats.totalDuration) : "–"}</div>
              </div>
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-5">
            {/* Export options + preview */}
            <div className="space-y-6 lg:col-span-3">
              <Card className="p-5 sm:p-6">
                <h3 className="font-display text-base font-semibold">Export options</h3>
                <div className="mt-4 space-y-5">
                  <Field label="Format">
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {(Object.keys(FORMAT_META) as ExportFormat[]).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setOpts((o) => ({ ...o, format: f }))}
                          className={cn(
                            "rounded-lg border px-2 py-2 text-sm font-semibold transition-all",
                            opts.format === f ? "border-brand-500/60 bg-brand-500/10 text-white shadow-[0_0_0_3px_rgba(255,59,59,0.08)]" : "border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200",
                          )}
                        >
                          {FORMAT_META[f].label}
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-zinc-500">{FORMAT_META[opts.format].blurb}</p>
                  </Field>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Link style">
                      <Select value={opts.urlStyle} onChange={(e) => setOpts((o) => ({ ...o, urlStyle: e.target.value as UrlStyle }))}>
                        <option value="watch">youtube.com/watch?v=…</option>
                        <option value="short">youtu.be/…</option>
                        <option value="music">music.youtube.com/watch?v=…</option>
                      </Select>
                    </Field>
                    <Field label="Line endings">
                      <Segmented
                        value={opts.crlf ? "crlf" : "lf"}
                        onChange={(v) => setOpts((o) => ({ ...o, crlf: v === "crlf" }))}
                        options={[
                          { value: "lf", label: "LF (Unix/Mac)" },
                          { value: "crlf", label: "CRLF (Windows)" },
                        ]}
                        className="w-full [&>button]:flex-1"
                      />
                    </Field>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Toggle checked={opts.skipUnavailable} onChange={(v) => setOpts((o) => ({ ...o, skipUnavailable: v }))} label="Skip private & deleted videos" hint={stats.unavailable ? `${stats.unavailable} found` : "none found"} />
                    <Toggle checked={opts.includeChannel} onChange={(v) => setOpts((o) => ({ ...o, includeChannel: v }))} label="Prefix titles with channel" hint="“Channel – Title”" />
                    <Toggle
                      checked={opts.includeThumbnails}
                      onChange={(v) => setOpts((o) => ({ ...o, includeThumbnails: v }))}
                      label="Include thumbnails"
                      hint={opts.format === "pls" ? "ImageN= entries" : "tvg-logo attributes"}
                      disabled={!["pls", "m3u8", "m3u"].includes(opts.format)}
                    />
                  </div>
                </div>
              </Card>

              <Card className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 px-5 py-3">
                  <div className="flex items-center gap-2 text-sm">
                    <ListMusic className="h-4 w-4 text-zinc-500" />
                    <span className="font-mono text-zinc-300">{generated.filename}</span>
                    <span className="text-xs text-zinc-500">· {(new Blob([generated.content]).size / 1024).toFixed(1)} KB</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="secondary" onClick={onCopy} icon={copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}>
                      {copied ? "Copied" : "Copy"}
                    </Button>
                    <Button size="sm" onClick={() => downloadText(generated.content, generated.filename, generated.mime)} icon={<Download className="h-3.5 w-3.5" />} disabled={generated.count === 0}>
                      Download
                    </Button>
                  </div>
                </div>
                <pre className="max-h-[420px] overflow-auto bg-zinc-950/70 p-5 font-mono text-[12px] leading-relaxed text-zinc-300 whitespace-pre">{previewText}</pre>
              </Card>

              {!withDurations || !hasApiKey() ? (
                <p className="flex items-start gap-2 text-xs text-zinc-500">
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {hasApiKey() ? (
                    <>Durations weren't fetched — lengths are written as -1. Turn on “Fetch durations” and convert again to include them.</>
                  ) : (
                    <>In Lite mode some sources don't expose durations; unknown lengths are written as -1, which players treat as “unknown”.</>
                  )}
                </p>
              ) : null}
            </div>

            {/* Video list */}
            <Card className="flex max-h-[860px] flex-col overflow-hidden lg:col-span-2">
              <div className="space-y-3 border-b border-zinc-800/80 p-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold">Videos</h3>
                  <div className="flex items-center gap-1">
                    <button onClick={() => setExcluded(new Set())} className="rounded-md px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-white">
                      Select all
                    </button>
                    <button onClick={() => setExcluded(new Set(videos.map((v) => v.id)))} className="rounded-md px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-white">
                      None
                    </button>
                  </div>
                </div>
                <Input className="[&>input]:h-9" placeholder="Filter videos…" value={filter} onChange={(e) => setFilter(e.target.value)} leftIcon={<Search className="h-3.5 w-3.5" />} />
              </div>
              <ul className="flex-1 divide-y divide-zinc-800/60 overflow-y-auto">
                {visible.map((v, i) => {
                  const on = !excluded.has(v.id);
                  return (
                    <li key={`${v.id}-${i}`} className={cn("flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-zinc-800/30", !on && "opacity-50")}>
                      <button onClick={() => toggleVideo(v.id)} className="shrink-0 text-zinc-400 hover:text-white" aria-label={on ? "Exclude" : "Include"}>
                        {on ? <CheckSquare className="h-4 w-4 text-brand-400" /> : <Square className="h-4 w-4" />}
                      </button>
                      <span className="w-7 shrink-0 text-right font-mono text-[11px] text-zinc-600">{(v.position ?? i) + 1}</span>
                      <Thumb id={v.id} src={v.thumbnail} className="aspect-video w-20 shrink-0 rounded-md" />
                      <div className="min-w-0 flex-1">
                        <a href={videoUrl(v.id)} target="_blank" rel="noreferrer" className={cn("line-clamp-2 text-[13px] leading-snug hover:text-brand-300", v.unavailable ? "italic text-zinc-500" : "text-zinc-200")}>
                          {v.title}
                        </a>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-zinc-500">
                          {v.unavailable ? (
                            <span className="inline-flex items-center gap-1 text-amber-400">
                              <EyeOff className="h-3 w-3" /> unavailable
                            </span>
                          ) : (
                            <>
                              {v.channelTitle && <span className="truncate">{v.channelTitle}</span>}
                              {v.durationSec !== undefined && <span className="font-mono">{formatDuration(v.durationSec)}</span>}
                            </>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
                {visible.length === 0 && <li className="px-4 py-10 text-center text-sm text-zinc-500">No videos match “{filter}”.</li>}
              </ul>
              <div className="border-t border-zinc-800/80 px-4 py-2 text-[11px] text-zinc-500">
                {formatNumber(selected.length)} of {formatNumber(videos.length)} selected
              </div>
            </Card>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="How to use" value="VLC / mpv" sub="File → Open File → pick the .m3u8 or .pls. VLC streams YouTube via its built-in script." />
            <Stat label="Kodi & IPTV apps" value="M3U8" sub="Use the M3U8 format with thumbnails for the nicest list view." />
            <Stat label="Spreadsheets" value="CSV / JSON" sub="Analyse or archive the playlist with positions, IDs and durations." />
          </div>
        </div>
      )}
    </div>
  );
}
