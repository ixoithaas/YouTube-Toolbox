import { ArrowRight, KeyRound, Lock, Sparkles, Zap } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { TOOLS } from "@/tools/registry";
import { cn } from "@/utils/cn";

export default function Home({ navigate, onOpenSettings }: { navigate: (p: string) => void; onOpenSettings: () => void }) {
  const [settings] = useSettings();
  const api = settings.apiKey.trim().length > 0;
  const ready = TOOLS.filter((t) => t.status === "ready");
  const soon = TOOLS.filter((t) => t.status === "soon");

  return (
    <div className="space-y-12">
      {/* Hero */}
      <section className="relative animate-fade-up overflow-hidden rounded-3xl border border-zinc-800/80 bg-zinc-900/40 px-6 py-12 sm:px-12 sm:py-16">
        <div className="bg-grid absolute inset-0" />
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 h-72 w-72 rounded-full bg-fuchsia-500/10 blur-3xl" />
        <div className="relative max-w-2xl">
          <Badge tone="brand" className="mb-4">
            <Sparkles className="h-3 w-3" /> {ready.length} tools live · more on the way
          </Badge>
          <h1 className="font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl">
            Small, sharp tools for <span className="bg-gradient-to-r from-brand-400 to-rose-400 bg-clip-text text-transparent">YouTube</span> power users.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-zinc-400 sm:text-lg">
            Export playlists to files your media player understands, let fate pick what to watch next, and more. No sign-up, no server — everything runs right here in your browser.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Button size="lg" onClick={() => navigate(ready[0].slug)} icon={<ArrowRight className="h-4 w-4" />}>
              Open {ready[0].name}
            </Button>
            {!api ? (
              <Button size="lg" variant="outline" onClick={onOpenSettings} icon={<KeyRound className="h-4 w-4" />}>
                Add a free API key
              </Button>
            ) : (
              <Badge tone="green" className="h-9 px-3 text-xs">
                <Lock className="h-3 w-3" /> API mode active
              </Badge>
            )}
          </div>
        </div>
      </section>

      {/* Tools */}
      <section className="space-y-5">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight">Tools</h2>
            <p className="mt-1 text-sm text-zinc-500">Pick one to get started.</p>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {ready.map((t, i) => {
            const Icon = t.icon;
            return (
              <button
                key={t.slug}
                onClick={() => navigate(t.slug)}
                style={{ animationDelay: `${i * 70}ms` }}
                className="group relative animate-fade-up overflow-hidden rounded-2xl border border-zinc-800/80 bg-zinc-900/50 p-6 text-left transition-all hover:-translate-y-0.5 hover:border-zinc-700 hover:bg-zinc-900/80 hover:shadow-[0_30px_60px_-30px_rgba(0,0,0,0.8)]"
              >
                <div className={cn("pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-gradient-to-br opacity-0 blur-3xl transition-opacity duration-500 group-hover:opacity-30", t.accent)} />
                <div className="relative flex items-start gap-4">
                  <div className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg", t.accent)}>
                    <Icon className="h-6 w-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-lg font-semibold">{t.name}</h3>
                    <p className="text-sm text-zinc-400">{t.tagline}</p>
                    <p className="mt-3 text-sm leading-relaxed text-zinc-500">{t.description}</p>
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {t.keywords.slice(0, 4).map((k) => (
                        <span key={k} className="rounded-md bg-zinc-800/80 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                          {k}
                        </span>
                      ))}
                    </div>
                  </div>
                  <ArrowRight className="mt-1 h-5 w-5 shrink-0 text-zinc-600 transition-all group-hover:translate-x-1 group-hover:text-white" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Coming soon */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-zinc-300">Coming soon</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {soon.map((t) => {
            const Icon = t.icon;
            return (
              <div key={t.slug} className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/20 p-4 opacity-70">
                <div className="flex items-center gap-3">
                  <div className={cn("flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br text-white grayscale", t.accent)}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-zinc-300">{t.name}</div>
                    <div className="truncate text-xs text-zinc-500">{t.tagline}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* How it works */}
      <section className="grid gap-4 rounded-2xl border border-zinc-800/80 bg-zinc-900/30 p-6 sm:grid-cols-3 sm:p-8">
        {[
          { icon: Lock, title: "Private by design", body: "There's no backend. Your API key and everything you look up stay in this browser tab." },
          { icon: Zap, title: "Two engines", body: "Bring a free YouTube Data API key for full, fast results — or use Lite mode, which taps public mirrors with no setup." },
          { icon: Sparkles, title: "Built to grow", body: "Each tool is self-contained. New utilities drop into the sidebar as they're finished." },
        ].map(({ icon: Icon, title, body }) => (
          <div key={title} className="flex gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300">
              <Icon className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold">{title}</div>
              <p className="mt-1 text-sm leading-relaxed text-zinc-500">{body}</p>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
