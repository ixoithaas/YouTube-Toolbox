import { ArrowRight, Hash, KeyRound } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { RandomPicker } from "@/components/RandomPicker";
import { ErrorPanel, LoadingPanel, ProviderBadge, ToolHeader, useTask } from "@/components/shared";
import { Alert, Badge, Button, Card, Field, Input, Select, Toggle } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { parseHashtagInput } from "@/lib/hashtag";
import { fetchHashtagVideos, hasApiKey, HASHTAG_API_CEILING, type HashtagVideosResult } from "@/lib/provider";
import { getHashParam } from "@/lib/router";
import { useSettings } from "@/lib/settings";
import { findTool } from "@/tools/registry";

/** Hand-picked tags that have busy, existing YouTube hashtag pages. */
const EXAMPLES = [
  { label: "#ytp", value: "ytp" },
  { label: "#music", value: "music" },
  { label: "#rickroll", value: "rickroll" },
  { label: "#cats", value: "cats" },
  { label: "#shorts", value: "shorts" },
];

const MAX_OPTIONS = [
  { value: "100", label: "100 newest videos" },
  { value: "200", label: "200 newest videos" },
  { value: "300", label: "300 newest videos" },
  { value: "400", label: "400 newest videos" },
  { value: "500", label: "500 newest videos" },
  { value: "all", label: "Everything (up to 500)" },
];

function Loading({ progress, onCancel }: { progress: Parameters<typeof LoadingPanel>[0]["progress"]; onCancel: () => void }) {
  return (
    <div className="space-y-4">
      <LoadingPanel progress={progress} onCancel={onCancel} label="Searching hashtag" />
      {!progress && (
        <Card className="p-5">
          <div className="grid animate-pulse gap-4 sm:grid-cols-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="skeleton aspect-video w-32 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-3 w-full rounded" />
                  <div className="skeleton h-3 w-2/3 rounded" />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

export default function RandomHashtagPicker({ onOpenSettings }: { onOpenSettings: () => void }) {
  const tool = findTool("random-hashtag-video")!;
  const [settings] = useSettings();
  const [input, setInput] = useState("");
  const [touched, setTouched] = useState(false);
  const [maxCount, setMaxCount] = useState<string>("200");
  const [withDurations, setWithDurations] = useState(true);
  const [showList, setShowList] = useState(false);
  const task = useTask<HashtagVideosResult>();

  const tag = useMemo(() => parseHashtagInput(input), [input]);
  const invalid = touched && input.trim().length > 0 && !tag;
  const api = hasApiKey();

  /** Load a tag (raw text or URL). `max` is only honoured in API mode. */
  const startTag = (raw: string) => {
    const t = parseHashtagInput(raw);
    if (!t) {
      setTouched(true);
      return;
    }
    const max = api && maxCount !== "all" ? Math.min(Number(maxCount) || 200, HASHTAG_API_CEILING) : undefined;
    setInput(t);
    setTouched(false);
    setShowList(false);
    void task.run((signal, onProgress) =>
      fetchHashtagVideos(t, { max, withDurations: withDurations && api }, { signal, onProgress }),
    );
  };

  // Deep link support: #/random-hashtag-video?q=ytp (also accepts a full URL or "#ytp").
  useEffect(() => {
    const q = getHashParam("q") ?? getHashParam("hashtag");
    if (q) startTag(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const result = task.status === "done" ? task.data! : null;
  const videos = useMemo(() => (result?.videos ?? []).filter((v) => !v.unavailable), [result]);
  const truncated = api && videos.length >= HASHTAG_API_CEILING;

  return (
    <div className="space-y-6">
      <ToolHeader tool={tool} />

      <Card className="animate-fade-up p-5 sm:p-6" glow>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            startTag(input);
          }}
          className="space-y-4"
        >
          <Field label="Hashtag URL or tag">
            <div className="flex flex-col gap-3 sm:flex-row">
              <Input
                className="flex-1"
                placeholder="https://www.youtube.com/hashtag/ytp  ·  #ytp  ·  ytp"
                value={input}
                invalid={invalid}
                onChange={(e) => {
                  setInput(e.target.value);
                  setTouched(false);
                }}
                onBlur={() => setTouched(true)}
                leftIcon={<Hash className="h-4 w-4" />}
                autoFocus
              />
              <Button type="submit" size="lg" className="sm:w-44" loading={task.status === "running"} icon={<ArrowRight className="h-4 w-4" />}>
                Load hashtag
              </Button>
            </div>
          </Field>
          {invalid && (
            <p className="text-xs text-red-300">
              Couldn't recognise that tag. Hashtags can use letters, numbers and underscores (e.g. <code className="font-mono">#ytp</code>) — paste a hashtag page URL or just the tag.
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Search results">
              <Select value={maxCount} onChange={(e) => setMaxCount(e.target.value)}>
                {MAX_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Details" hint={!api ? "Durations & views need an API key" : undefined}>
              <div className="flex h-10 items-center">
                <Toggle
                  checked={withDurations && api}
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
                onClick={() => startTag(ex.value)}
                className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-zinc-300 transition-colors hover:border-zinc-600 hover:text-white"
              >
                {ex.label}
              </button>
            ))}
          </div>
        </form>
      </Card>

      {!api && task.status === "idle" && (
        <Alert tone="warn" title="Running in Lite mode">
          Without a key, hashtag videos come from public mirrors or YouTube's hashtag page, which only shows the most recent ~48 videos.{" "}
          <button onClick={onOpenSettings} className="font-medium text-amber-200 underline underline-offset-2 hover:text-white">
            Add a free API key
          </button>{" "}
          to search up to 500 results with accurate dates and view counts.
        </Alert>
      )}

      {task.status === "running" && <Loading progress={task.progress} onCancel={task.cancel} />}
      {task.status === "error" && <ErrorPanel error={task.error} onOpenSettings={onOpenSettings} onDismiss={task.reset} />}

      {result && (
        <div className="animate-fade-up space-y-6">
          <Card className="p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-lg">
                  <Hash className="h-8 w-8" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-xl font-semibold leading-tight">#{parseHashtagInput(input) ?? "hashtag"}</h2>
                    <ProviderBadge provider={result.provider} />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-400">
                    <span>{formatNumber(videos.length)} videos loaded</span>
                    {truncated && <Badge tone="amber">{HASHTAG_API_CEILING}-result API cap</Badge>}
                  </div>
                </div>
              </div>
              <div className="sm:ml-auto">
                <a
                  href={`https://www.youtube.com/hashtag/${encodeURIComponent(tag ?? "")}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white"
                >
                  View on YouTube <ArrowRight className="h-3 w-3" />
                </a>
              </div>
            </div>
            {result.note && <p className="mt-3 text-xs text-amber-300/90">{result.note}</p>}
          </Card>

          <RandomPicker
            key={tag ?? "hashtag"}
            videos={videos}
            showChannel
            accent="from-amber-500 to-orange-600"
            shadow="rgba(245,158,11,0.8)"
            emptyHint="Hit the button and we'll pull one of these tagged videos at random. Filter by length, year or title to narrow the hat."
          />

          <Card className="overflow-hidden">
            <button onClick={() => setShowList((v) => !v)} className="flex w-full items-center justify-between px-5 py-3 text-left">
              <span className="font-display text-base font-semibold">All loaded videos ({formatNumber(videos.length)})</span>
              <span className="text-xs text-zinc-500">{showList ? "Hide" : "Show"}</span>
            </button>
            {showList && (
              <ul className="max-h-[480px] divide-y divide-zinc-800/60 overflow-y-auto border-t border-zinc-800/60">
                {videos.slice(0, 500).map((v, i) => (
                  <li key={v.id}>
                    <a
                      href={`https://www.youtube.com/watch?v=${v.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-zinc-800/40"
                    >
                      <span className="w-6 shrink-0 text-right font-mono text-[11px] text-zinc-600">{i + 1}</span>
                      <img
                        src={v.thumbnail ?? `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="aspect-video w-20 shrink-0 rounded-md bg-zinc-800 object-cover"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 block text-[13px] leading-snug text-zinc-300">{v.title}</span>
                        {v.channelTitle && <span className="mt-0.5 block truncate text-[11px] text-zinc-500">{v.channelTitle}</span>}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {!api && task.status === "done" && (
        <p className="flex items-center gap-1.5 text-xs text-zinc-600">
          <KeyRound className="h-3 w-3" /> Tip: a free YouTube Data API key unlocks longer hashtag lists and accurate dates.
        </p>
      )}
    </div>
  );
}
