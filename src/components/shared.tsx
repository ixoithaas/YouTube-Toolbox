import { ImageOff, KeyRound, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { thumbnailUrl } from "@/lib/format";
import { describeError } from "@/lib/provider";
import type { Progress, ProviderName } from "@/lib/types";
import type { ToolDef } from "@/tools/registry";
import { cn } from "@/utils/cn";
import { Alert, Badge, Button, ProgressBar } from "./ui";

export function ToolHeader({ tool, children }: { tool: ToolDef; children?: ReactNode }) {
  const Icon = tool.icon;
  return (
    <div className="animate-fade-up">
      <div className="flex items-start gap-4">
        <div className={cn("flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg", tool.accent)}>
          <Icon className="h-7 w-7" />
        </div>
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{tool.name}</h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-[15px]">{tool.description}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

export function ProviderBadge({ provider, className }: { provider: ProviderName; className?: string }) {
  const tone = provider === "YouTube Data API" ? "green" : provider === "RSS" || provider === "YouTube page" ? "amber" : "blue";
  return (
    <Badge tone={tone} className={className}>
      via {provider}
    </Badge>
  );
}

export function LoadingPanel({ progress, onCancel, label }: { progress: Progress | null; onCancel?: () => void; label?: string }) {
  const pct = progress?.total ? (progress.loaded / progress.total) * 100 : undefined;
  return (
    <div className="animate-fade-up rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-medium text-zinc-200">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-brand-500" />
            </span>
            {progress?.stage ?? label ?? "Working…"}
          </div>
          <div className="mt-1 font-mono text-xs text-zinc-500">
            {progress ? (
              <>
                {progress.loaded.toLocaleString()}
                {progress.total ? ` / ${progress.total.toLocaleString()}` : ""} {progress.stage.toLowerCase().includes("duration") ? "videos checked" : "items"}
              </>
            ) : (
              "Connecting…"
            )}
          </div>
        </div>
        {onCancel && (
          <Button variant="outline" size="sm" onClick={onCancel} icon={<Square className="h-3 w-3 fill-current" />}>
            Stop
          </Button>
        )}
      </div>
      <ProgressBar className="mt-4" value={pct} indeterminate={pct === undefined} />
    </div>
  );
}

export function ErrorPanel({ error, onOpenSettings, onDismiss }: { error: unknown; onOpenSettings?: () => void; onDismiss?: () => void }) {
  const d = describeError(error);
  if (d.code === "aborted") return null;
  const keyRelated = ["key", "quota", "disabled", "referrer", "lite-unavailable"].includes(d.code ?? "");
  return (
    <div className="animate-fade-up space-y-3">
      <Alert tone="error" title={d.message} onClose={onDismiss}>
        {d.hint}
      </Alert>
      {keyRelated && onOpenSettings && (
        <Button variant="secondary" size="sm" onClick={onOpenSettings} icon={<KeyRound className="h-3.5 w-3.5" />}>
          Open Settings
        </Button>
      )}
    </div>
  );
}

export function Thumb({ id, src, className, alt = "" }: { id: string; src?: string; className?: string; alt?: string }) {
  // 0 → preferred src, 1 → YouTube fallback, 2 → placeholder
  const [attempt, setAttempt] = useState(0);
  const fallback = thumbnailUrl(id, "mq");
  const url = attempt === 0 && src ? src : fallback;
  const dead = attempt >= 2 || (attempt === 1 && (!src || src === fallback));
  return (
    <div className={cn("relative overflow-hidden bg-zinc-800", className)}>
      {dead ? (
        <div className="flex h-full w-full items-center justify-center text-zinc-600">
          <ImageOff className="h-4 w-4" />
        </div>
      ) : (
        <img key={url} src={url} alt={alt} loading="lazy" decoding="async" onError={() => setAttempt((a) => a + 1)} className="h-full w-full object-cover" />
      )}
    </div>
  );
}

/** Runs an async task with cancellation + progress tracking. */
export function useTask<T>() {
  const [state, setState] = useState<{ status: "idle" | "running" | "done" | "error"; data?: T; error?: unknown }>({ status: "idle" });
  const [progress, setProgress] = useState<Progress | null>(null);
  const ctrl = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    ctrl.current?.abort();
    ctrl.current = null;
  }, []);

  const run = useCallback(
    async (fn: (signal: AbortSignal, onProgress: (p: Progress) => void) => Promise<T>) => {
      ctrl.current?.abort();
      const c = new AbortController();
      ctrl.current = c;
      setProgress(null);
      setState({ status: "running" });
      try {
        const data = await fn(c.signal, (p) => {
          if (!c.signal.aborted) setProgress(p);
        });
        if (c.signal.aborted) return;
        setState({ status: "done", data });
        return data;
      } catch (e) {
        if (c.signal.aborted || (e as Error)?.name === "AbortError") {
          setState((s) => (s.status === "running" ? { status: "idle" } : s));
          return;
        }
        setState({ status: "error", error: e });
      } finally {
        if (ctrl.current === c) ctrl.current = null;
      }
    },
    [],
  );

  const reset = useCallback(() => {
    cancel();
    setState({ status: "idle" });
    setProgress(null);
  }, [cancel]);

  useEffect(() => () => ctrl.current?.abort(), []);

  return { ...state, progress, run, cancel, reset };
}
