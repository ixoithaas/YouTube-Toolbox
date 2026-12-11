import { BookOpen, KeyRound, LayoutGrid, Menu, Settings2, ShieldCheck, X, Zap } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useSettings } from "@/lib/settings";
import { TOOLS } from "@/tools/registry";
import { cn } from "@/utils/cn";
import { Badge } from "./ui";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-rose-600 shadow-[0_8px_24px_-8px_rgba(255,59,59,0.8)]">
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="currentColor">
          <path d="M9 7.5v9l8-4.5z" />
        </svg>
        <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-zinc-950 bg-emerald-400" />
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className="font-display text-lg font-bold tracking-tight">
            Tube<span className="text-brand-400">Kit</span>
          </div>
          <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-zinc-500">YouTube toolbox</div>
        </div>
      )}
    </div>
  );
}

function ModeCard({ onOpenSettings }: { onOpenSettings: () => void }) {
  const [settings] = useSettings();
  const api = settings.apiKey.trim().length > 0;
  return (
    <button
      onClick={onOpenSettings}
      className={cn(
        "group w-full rounded-xl border p-3 text-left transition-colors",
        api ? "border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10" : "border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10",
      )}
    >
      <div className="flex items-center gap-2">
        {api ? <ShieldCheck className="h-4 w-4 text-emerald-400" /> : <Zap className="h-4 w-4 text-amber-400" />}
        <span className="text-sm font-semibold">{api ? "API mode" : "Lite mode"}</span>
        <Settings2 className="ml-auto h-4 w-4 text-zinc-500 transition-colors group-hover:text-zinc-200" />
      </div>
      <p className="mt-1 text-xs leading-relaxed text-zinc-400">{api ? "Using your YouTube Data API key. Full, fast results." : "No API key set. Using public mirrors — add a free key for reliable, complete results."}</p>
      {!api && (
        <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-amber-300">
          <KeyRound className="h-3 w-3" /> Add API key
        </span>
      )}
    </button>
  );
}

function NavItems({ route, navigate, onNavigate }: { route: string; navigate: (p: string) => void; onNavigate?: () => void }) {
  return (
    <nav className="space-y-1">
      <button
        onClick={() => {
          navigate("");
          onNavigate?.();
        }}
        className={cn(
          "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
          route === "" ? "bg-zinc-800 text-white" : "text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-100",
        )}
      >
        <LayoutGrid className="h-4 w-4" />
        All tools
      </button>
      <div className="px-3 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-600">Tools</div>
      {TOOLS.map((t) => {
        const active = route === t.slug;
        const Icon = t.icon;
        const soon = t.status === "soon";
        return (
          <button
            key={t.slug}
            disabled={soon}
            onClick={() => {
              navigate(t.slug);
              onNavigate?.();
            }}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors",
              active ? "bg-zinc-800 text-white" : "text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-100",
              soon && "cursor-not-allowed opacity-50 hover:bg-transparent hover:text-zinc-400",
            )}
          >
            <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-white", t.accent, soon && "grayscale")}>
              <Icon className="h-3.5 w-3.5" />
            </span>
            <span className="flex-1 truncate">{t.name}</span>
            {soon && <span className="text-[10px] uppercase tracking-wider text-zinc-600">soon</span>}
          </button>
        );
      })}
    </nav>
  );
}

export function Layout({ route, navigate, onOpenSettings, children }: { route: string; navigate: (p: string) => void; onOpenSettings: () => void; children: ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  const [settings] = useSettings();
  const api = settings.apiKey.trim().length > 0;

  useEffect(() => {
    document.body.style.overflow = drawer ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [drawer]);

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-72 shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950/60 px-4 py-5 backdrop-blur lg:flex">
        <button onClick={() => navigate("")} className="px-2 text-left">
          <Logo />
        </button>
        <div className="mt-8 flex-1 overflow-y-auto">
          <NavItems route={route} navigate={navigate} />
        </div>
        <div className="space-y-3 pt-4">
          <ModeCard onOpenSettings={onOpenSettings} />
          <div className="flex items-center justify-between px-1 text-[11px] text-zinc-600">
            <span>Runs 100% in your browser</span>
            <a href="https://developers.google.com/youtube/v3" target="_blank" rel="noreferrer" className="hover:text-zinc-400" aria-label="YouTube Data API docs">
              <BookOpen className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </aside>

      {/* Mobile header */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-zinc-800/80 bg-zinc-950/80 px-4 py-3 backdrop-blur lg:hidden">
          <button onClick={() => navigate("")}>
            <Logo />
          </button>
          <div className="flex items-center gap-2">
            <button onClick={onOpenSettings} className={cn("flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium", api ? "border-emerald-500/30 text-emerald-300" : "border-amber-500/30 text-amber-300")}>
              {api ? <ShieldCheck className="h-3.5 w-3.5" /> : <Zap className="h-3.5 w-3.5" />}
              {api ? "API" : "Lite"}
            </button>
            <button onClick={() => setDrawer(true)} className="rounded-lg p-2 text-zinc-300 hover:bg-zinc-800" aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </header>

        {drawer && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setDrawer(false)} />
            <div className="absolute inset-y-0 right-0 flex w-80 max-w-[85vw] flex-col border-l border-zinc-800 bg-zinc-950 px-4 py-5 shadow-2xl">
              <div className="flex items-center justify-between px-2">
                <Logo />
                <button onClick={() => setDrawer(false)} className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800" aria-label="Close menu">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-6 flex-1 overflow-y-auto">
                <NavItems route={route} navigate={navigate} onNavigate={() => setDrawer(false)} />
              </div>
              <ModeCard
                onOpenSettings={() => {
                  setDrawer(false);
                  onOpenSettings();
                }}
              />
            </div>
          </div>
        )}

        {/* Desktop top bar */}
        <div className="hidden items-center justify-end gap-3 px-8 pt-5 lg:flex">
          <Badge tone={api ? "green" : "amber"}>{api ? "API mode" : "Lite mode"}</Badge>
          <button onClick={onOpenSettings} className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-white">
            <Settings2 className="h-3.5 w-3.5" />
            Settings
          </button>
        </div>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-20 pt-6 sm:px-6 lg:px-8">{children}</main>

        <footer className="border-t border-zinc-800/60 px-6 py-6 text-center text-xs text-zinc-600">
          TubeKit is an independent project and is not affiliated with YouTube or Google. All processing happens locally in your browser.
        </footer>
      </div>
    </div>
  );
}
