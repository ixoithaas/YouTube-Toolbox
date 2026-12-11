import { AtSign, Dices, ExternalLink, Users, Video } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { RandomPicker } from "@/components/RandomPicker";
import { ErrorPanel, LoadingPanel, ProviderBadge, ToolHeader, useTask } from "@/components/shared";
import { Alert, Badge, Button, Card, Field, Input, Segmented, Select, Toggle } from "@/components/ui";
import { formatCompact, formatNumber } from "@/lib/format";
import { parseChannelInput } from "@/lib/parse";
import { fetchChannel, fetchChannelVideos, hasApiKey, type ChannelResult, type ChannelVideosResult } from "@/lib/provider";
import { getHashParam } from "@/lib/router";
import { useSettings } from "@/lib/settings";
import type { ChannelInfo, UploadKind } from "@/lib/types";
import { findTool } from "@/tools/registry";

const EXAMPLES = [
  { label: "@veritasium", value: "@veritasium" },
  { label: "@TomScottGo", value: "@TomScottGo" },
  { label: "@NASA", value: "@NASA" },
];

interface LoadResult extends ChannelVideosResult {
  channel: ChannelInfo;
  channelProvider: ChannelResult["provider"];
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

  const ref = useMemo(() => parseChannelInput(input), [input]);
  const invalid = touched && input.trim().length > 0 && !ref;

  const start = (r = ref) => {
    if (!r) {
      setTouched(true);
      return;
    }
    setChannel(null);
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

          <RandomPicker videos={videos} showChannel={false} />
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
