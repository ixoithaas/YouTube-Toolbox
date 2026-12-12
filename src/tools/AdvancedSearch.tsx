import {
  ArrowUpDown,
  Check,
  Copy,
  Dices,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  Info,
  KeyRound,
  LayoutGrid,
  Play,
  Save,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Tag,
  ThumbsUp,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorPanel, ProviderBadge, ToolHeader, useTask } from "@/components/shared";
import { Badge, Button, Card, Field, Input, Segmented, Select, Toggle } from "@/components/ui";
import { formatCompact, formatDuration, formatNumber, thumbnailUrl, timeAgo, videoUrl } from "@/lib/format";
import { copyText, downloadText } from "@/lib/playlist-export";
import { parseQuery, SORT_META, stripOperators, type QueryFilters, type SortKey } from "@/lib/query";
import { getHashParam } from "@/lib/router";
import {
  DURATION_RANGES,
  exportHitsCsv,
  loadSavedSearches,
  matchesFilters,
  persistSavedSearches,
  runSearch,
  searchDeepLink,
  sortHits,
  type ActiveFilters,
  type SavedSearch,
  type SearchHit,
  type SearchOptions,
  type SearchOutcome,
  type SearchProgress,
} from "@/lib/search";
import { useSettings } from "@/lib/settings";
import { findTool } from "@/tools/registry";
import { cn } from "@/utils/cn";

const QUERY_EXAMPLES = [
  { label: "Hidden gems", query: "lofi beats after:2020-01-01 minviews:5000 minratio:4% -shorts" },
  { label: "Top of the pile", query: "cooking tips minviews:1000000 sort:views" },
  { label: "Fresh & rising", query: "guitar cover after:2024-01-01 sort:perhour" },
  { label: "Long-form only", query: "documentary minlength:20m" },
  { label: "Something else", query: "budget travel minperhour:50 -shorts" },
];

const OPERATOR_CHEATS = [
  ["after:2024-01-01", "Uploaded on/after this date (also 2024 or 2024-06)"],
  ["before:2023-06", "Uploaded before this date"],
  ["minviews:100k", "At least 100,000 views"],
  ["minratio:4%", "At least 4 likes per 100 views"],
  ["minlikes:1k", "At least 1,000 likes"],
  ["mincomments:50", "At least 50 comments"],
  ["minlength:10m / maxlength:90s", "Length in minutes, seconds, 1h2m or 4:30"],
  ["minperhour:500", "At least 500 views for every hour since upload"],
  ["after: before: +word -word", "Force-include and exclude words"],
  ["sort:perhour", "relevance · views · ratio · perhour · newest · oldest · likes · comments"],
  ["shorts / -shorts", "Only Shorts, or hide them"],
];

/**
 * `search.list` returns at most 50 per page but pages up to 500 per query, so
 * these are totals: the API layer fetches consecutive pages of 50.
 */
const PAGE_OPTIONS = ["10", "25", "50", "100", "200", "300", "500"];

interface UiFilters {
  duration: keyof typeof DURATION_RANGES;
  viewsFrom: string;
  viewsTo: string;
  ratioFrom: string;
  likesFrom: string;
  commentsFrom: string;
  perHourFrom: string;
  yearFrom: string;
  yearTo: string;
  keyword: string;
  excludeWords: string;
  requireStats: boolean;
  shortsMode: "any" | "only" | "exclude";
}

const DEFAULT_UI: UiFilters = {
  duration: "any",
  viewsFrom: "",
  viewsTo: "",
  ratioFrom: "",
  likesFrom: "",
  commentsFrom: "",
  perHourFrom: "",
  yearFrom: "",
  yearTo: "",
  keyword: "",
  excludeWords: "",
  requireStats: false,
  shortsMode: "any",
};

function toQuantity(s: string): number | undefined {
  const t = s.trim().replace(/,/g, "");
  if (!t) return undefined;
  const m = t.match(/^(\d+(?:\.\d+)?)\s*([kmb])?$/i);
  if (!m) return undefined;
  const n = Number(m[1]);
  const mult = m[2] ? { k: 1e3, m: 1e6, b: 1e9 }[m[2].toLowerCase() as "k" | "m" | "b"] : 1;
  return Number.isFinite(n) ? n * mult : undefined;
}

/** Merge the query-string operators with the filter panel. */
function combineFilters(parsed: QueryFilters, ui: UiFilters): ActiveFilters {
  const minRatioText = ui.ratioFrom.trim();
  const ratioN = minRatioText ? toQuantity(minRatioText.replace(/%$/, "")) : undefined;
  const excludeWords = ui.excludeWords
    .split(/[,;]+/)
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean);
  return {
    ...parsed,
    durationUi: ui.duration,
    minLikes: toQuantity(ui.likesFrom) ?? parsed.minLikes,
    minComments: toQuantity(ui.commentsFrom) ?? parsed.minComments,
    minPerHour: toQuantity(ui.perHourFrom) ?? parsed.minPerHour,
    exclude: [...parsed.exclude, ...excludeWords.filter((w) => !parsed.exclude.includes(w))],
    minViewsUi: toQuantity(ui.viewsFrom),
    maxViewsUi: toQuantity(ui.viewsTo),
    minRatioUi: ratioN !== undefined ? (minRatioText.endsWith("%") ? ratioN / 100 : ratioN > 1 ? ratioN / 100 : ratioN) : undefined,
    yearFrom: ui.yearFrom ? Number(ui.yearFrom) : undefined,
    yearTo: ui.yearTo ? Number(ui.yearTo) : undefined,
    titleContains: ui.keyword || undefined,
    requireStats: ui.requireStats,
    shorts: ui.shortsMode === "any" ? parsed.shorts : ui.shortsMode,
  };
}

function RangeInput({ label, value, placeholder, onChange }: { label: string; value: string; placeholder: string; onChange: (v: string) => void }) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={label}
      className="h-9 w-full min-w-0 rounded-md border border-zinc-800 bg-zinc-950/60 px-2 text-xs text-zinc-200 placeholder:text-zinc-600 hover:border-zinc-700 focus:border-brand-500/70 focus:outline-none"
    />
  );
}

function Metric({ className, icon, children, title }: { className?: string; icon: React.ReactNode; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex items-center gap-1", className)}>
      {icon}
      {children}
    </span>
  );
}

export default function AdvancedSearch({ onOpenSettings }: { onOpenSettings: (tab?: "api" | "goals") => void }) {
  const tool = findTool("advanced-search")!;
  const [settings] = useSettings();
  const api = settings.apiKey.trim().length > 0;

  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("relevance");
  const [perQuery, setPerQuery] = useState("50");
  const [variants, setVariants] = useState(true);
  const [deep, setDeep] = useState(false);
  const [enrich, setEnrich] = useState(true);
  const [ui, setUi] = useState<UiFilters>(DEFAULT_UI);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [showCheats, setShowCheats] = useState(false);
  const [live, setLive] = useState(false);
  const [view, setView] = useState<"cards" | "table">("cards");
  const [displayLimit, setDisplayLimit] = useState(60);
  const [saved, setSaved] = useState<SavedSearch[]>(() => loadSavedSearches());
  const [saveName, setSaveName] = useState("");
  const [savingOpen, setSavingOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const [error, setError] = useState<{ err: unknown } | null>(null);
  const [running, setRunning] = useState<SearchProgress | null>(null);
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null);
  const task = useTask<SearchOutcome>();

  const parsed = useMemo(() => parseQuery(query), [query]);
  const active = useMemo(() => combineFilters(parsed, ui), [parsed, ui]);

  const search = useCallback(
    async (opts?: { queryOverride?: string; sortOverride?: SortKey }) => {
      const q = opts?.queryOverride ?? query;
      const pr = parseQuery(q);
      if (!api) return;
      const o: SearchOptions = {
        perQuery: Number(perQuery) || 50,
        variants: variants ? 3 : 1,
        deep,
        sort: (opts?.sortOverride ?? sort) as SortKey,
        enrich,
      };
      setError(null);
      setOutcome(null);
      setDisplayLimit(60);
      setPlaying(null);
      setRunning({ queries: 1, done: 0, label: "Starting", hits: 0 });
      try {
        const res = await runSearch({ filters: pr, options: o, onProgress: (prog) => setRunning(prog) });
        setOutcome(res);
      } catch (e) {
        if ((e as Error)?.name !== "AbortError") setError({ err: e });
      } finally {
        setRunning(null);
      }
    },
    [api, query, ui, perQuery, variants, deep, sort, enrich, settings.apiKey],
  );

  // Deep links: #/advanced-search?q=…&sort=newest&filter=<base64url json>. Applied
  // once on mount; a later effect runs the search so it sees the linked state.
  const deepLink = useRef<{ q: string; sort?: SortKey } | null>(null);
  useEffect(() => {
    const q = getHashParam("q");
    const s = getHashParam("sort");
    const f = getHashParam("filter");
    if (!q) return;
    setQuery(q);
    const sortValue = s && s in SORT_META ? (s as SortKey) : undefined;
    if (sortValue) setSort(sortValue);
    if (f) {
      try {
        setUi((prev) => ({ ...prev, ...(JSON.parse(atob(f.replace(/-/g, "+").replace(/_/g, "/"))) as Partial<UiFilters>) }));
      } catch {
        /* ignore malformed filter */
      }
    }
    deepLink.current = { q, sort: sortValue };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const d = deepLink.current;
    if (!d) return;
    deepLink.current = null;
    void search({ queryOverride: d.q, sortOverride: d.sort });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, sort, ui]);

  // Live search: re-run when the query/filters settle (min 2 chars).
  const liveTimer = useRef<number | null>(null);
  useEffect(() => {
    if (!live || !api || query.trim().length < 2) return;
    if (liveTimer.current) window.clearTimeout(liveTimer.current);
    liveTimer.current = window.setTimeout(() => void search(), 700);
    return () => {
      if (liveTimer.current) window.clearTimeout(liveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, api, query, ui, sort, perQuery, variants, deep, enrich]);

  const hits = outcome?.hits ?? [];
  const filtered = useMemo(() => sortHits(hits.filter((h) => matchesFilters(h, active)), sort), [hits, active, sort]);
  const shown = filtered.slice(0, displayLimit);

  const handleSave = () => {
    const name = saveName.trim() || query.trim().slice(0, 60) || "Untitled search";
    const entry: SavedSearch = {
      id: `s${Date.now()}`,
      name,
      query,
      sort,
      filters: JSON.stringify(ui),
      savedAt: new Date().toISOString(),
    };
    const next = [entry, ...saved].slice(0, 50);
    setSaved(next);
    persistSavedSearches(next);
    setSavingOpen(false);
    setSaveName("");
  };

  const applySaved = (s: SavedSearch) => {
    setQuery(s.query);
    setSort(s.sort);
    try {
      setUi({ ...DEFAULT_UI, ...(JSON.parse(s.filters) as UiFilters) });
    } catch {
      /* ignore */
    }
    void search({ queryOverride: s.query, sortOverride: s.sort });
  };

  const removeSaved = (id: string) => {
    const next = saved.filter((s) => s.id !== id);
    setSaved(next);
    persistSavedSearches(next);
  };

  const copyShare = async () => {
    const filterParam = encodeURIComponent(btoa(JSON.stringify(ui)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""));
    const link = `${searchDeepLink(query, sort)}${ui !== DEFAULT_UI ? `&filter=${filterParam}` : ""}`;
    if (await copyText(link)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  const copyAllLinks = async () => {
    if (await copyText(shown.map((h) => videoUrl(h.id)).join("\n"))) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  const exportCsv = () => downloadText(exportHitsCsv(filtered), "powersearch.csv", "text/csv");
  const exportTxt = () => downloadText(filtered.map((h) => `${h.title} — ${h.channelTitle ?? ""}\n${videoUrl(h.id)}`).join("\n\n"), "powersearch.txt", "text/plain");

  /** "Feeling lucky": open a random hit from the current filtered pool. */
  const randomHit = () => {
    if (filtered.length === 0) return;
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const pick = filtered[buf[0] % filtered.length];
    window.open(videoUrl(pick.id), "_blank", "noopener");
  };

  const toggleSort = (key: SortKey) => {
    setSort(key);
    if (outcome) {
      // Re-sort instantly; a fresh search is only needed for API-side ordering.
      if (key !== "relevance" && key !== "views" && key !== "newest") void search({ sortOverride: key });
    }
  };

  const clearAll = () => {
    setQuery("");
    setUi(DEFAULT_UI);
    setSort("relevance");
    setOutcome(null);
    setError(null);
  };

  const runningLabel = task.status === "running" ? "Running" : running ? `${running.label} · ${running.done}/${running.queries} queries · ${formatNumber(running.hits)} videos` : "";

  return (
    <div className="space-y-6">
      <ToolHeader tool={tool}>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <Badge tone="amber">
            <KeyRound className="h-3 w-3" /> API key required
          </Badge>
          <span className="text-zinc-500">Advanced YouTube Search calls the YouTube Data API. Add a free key in Settings to unlock it.</span>
        </div>
      </ToolHeader>

      {!api && (
        <Card className="animate-fade-up overflow-hidden p-6" glow>
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-lg">
              <KeyRound className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold">Advanced YouTube Search needs a free YouTube Data API key</h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-zinc-400">
                Unlike the other tools, this one has no Lite fallback: it relies on the API's exact stats (views, likes, comments, upload dates) to filter and rank. A default
                free key allows roughly 3–4 searches a day — plenty to try it out.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => onOpenSettings("api")} icon={<KeyRound className="h-4 w-4" />}>
                  Add an API key
                </Button>
                <Button variant="outline" onClick={() => setShowCheats((v) => !v)} icon={<Info className="h-4 w-4" />}>
                  See what you can do
                </Button>
              </div>
            </div>
          </div>
        </Card>
      )}

      {api ? (
        <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
          {/* ───────────── left: query, results ───────────── */}
          <div className="min-w-0 space-y-5">
            <Card className="animate-fade-up p-5" glow>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void search();
                }}
                className="space-y-4"
              >
                <Field label="Search YouTube — with operators">
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Input
                      className="flex-1"
                      placeholder='e.g. lofi beats after:2020 minviews:5k -shorts "exact phrase"'
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      leftIcon={<Search className="h-4 w-4" />}
                      rightSlot={
                        query ? (
                          <button type="button" onClick={clearAll} className="rounded-md p-1.5 text-zinc-500 hover:text-zinc-200" aria-label="Clear query">
                            <X className="h-4 w-4" />
                          </button>
                        ) : undefined
                      }
                      autoFocus
                    />
                    <Button type="submit" size="lg" className="sm:w-40" loading={running !== null} icon={<Sparkles className="h-4 w-4" />}>
                      Search
                    </Button>
                  </div>
                </Field>

                {parsed.hashtag && (
                  <p className="flex items-center gap-1.5 text-xs text-zinc-500">
                    <Tag className="h-3 w-3" /> Hashtag query — results come from YouTube's #{parsed.hashtag} feed.
                  </p>
                )}
                {parsed.include.length > 0 || parsed.exclude.length > 0 || parsed.after || parsed.before || parsed.minViews !== undefined ? (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-zinc-500">Recognised:</span>
                    {parsed.after && <Badge tone="blue">after {parsed.after.slice(0, 10)}</Badge>}
                    {parsed.before && <Badge tone="blue">before {parsed.before.slice(0, 10)}</Badge>}
                    {parsed.minViews !== undefined && <Badge tone="blue">≥ {formatCompact(parsed.minViews)} views</Badge>}
                    {parsed.minRatio !== undefined && <Badge tone="blue">≥ {(parsed.minRatio * 100).toFixed(1)}% ratio</Badge>}
                    {parsed.minLikes !== undefined && <Badge tone="blue">≥ {formatCompact(parsed.minLikes)} likes</Badge>}
                    {parsed.minComments !== undefined && <Badge tone="blue">≥ {formatCompact(parsed.minComments)} comments</Badge>}
                    {parsed.minLength !== undefined && <Badge tone="blue">min {formatDuration(parsed.minLength)}</Badge>}
                    {parsed.maxLength !== undefined && <Badge tone="blue">max {formatDuration(parsed.maxLength)}</Badge>}
                    {parsed.minPerHour !== undefined && <Badge tone="blue">≥ {formatCompact(parsed.minPerHour)} views/hour</Badge>}
                    {parsed.shorts === "only" && <Badge tone="blue">Shorts only</Badge>}
                    {parsed.shorts === "exclude" && <Badge tone="blue">no Shorts</Badge>}
                    {parsed.include.map((w) => (
                      <Badge key={`+${w}`} tone="green">
                        +{w}
                      </Badge>
                    ))}
                    {parsed.exclude.map((w) => (
                      <Badge key={`-${w}`} tone="amber">
                        {"−"}
                        {w}
                      </Badge>
                    ))}
                    <button type="button" onClick={() => setShowCheats((v) => !v)} className="ml-1 underline underline-offset-2 text-zinc-500 hover:text-zinc-200">
                      {showCheats ? "hide operators" : "operator help"}
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setShowCheats((v) => !v)} className="text-[11px] text-zinc-500 underline underline-offset-2 hover:text-zinc-200">
                    {showCheats ? "hide operators" : "Learn the operators (after:, minratio:, -shorts …)"}
                  </button>
                )}

                {showCheats && (
                  <div className="grid gap-x-6 gap-y-1.5 rounded-xl border border-zinc-800/80 bg-zinc-950/40 p-4 sm:grid-cols-2">
                    {OPERATOR_CHEATS.map(([op, desc]) => (
                      <div key={op} className="flex items-baseline gap-2 text-xs">
                        <code className="shrink-0 rounded bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">{op}</code>
                        <span className="text-zinc-500">{desc}</span>
                      </div>
                    ))}
                  </div>
                )}
              </form>
            </Card>

            {/* Toolbar */}
            {(outcome || running) && (
              <div className="animate-fade-up flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 text-sm text-zinc-400">
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                  {error ? "Search failed" : running ? runningLabel : `${formatNumber(filtered.length)} of ${formatNumber(hits.length)} results match`}
                </div>
                {Boolean(outcome) && <ProviderBadge provider="YouTube Data API" />}
                {Boolean(outcome) && filtered.length < hits.length && !running && <span className="text-xs text-zinc-500">({formatNumber(hits.length - filtered.length)} filtered out)</span>}
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <Segmented
                    value={view}
                    onChange={setView}
                    size="sm"
                    options={[
                      { value: "cards", label: <LayoutGrid className="h-3.5 w-3.5" />, title: "Card view" },
                      { value: "table", label: <Table2 className="h-3.5 w-3.5" />, title: "Table view" },
                    ]}
                  />
                  <Button variant="outline" size="sm" onClick={randomHit} disabled={!filtered.length} icon={<Dices className="h-3.5 w-3.5" />} title="Open a random result from the current pool">
                    Lucky
                  </Button>
                  <Button variant="outline" size="sm" onClick={copyAllLinks} disabled={!shown.length} icon={copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}>
                    {copied ? "Copied" : "Links"}
                  </Button>
                  <Button variant="outline" size="sm" onClick={copyShare} disabled={!query} icon={<Share2 className="h-3.5 w-3.5" />}>
                    Share
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setSavingOpen(true)} disabled={!query} icon={<Save className="h-3.5 w-3.5" />}>
                    Save
                  </Button>
                  <div className="flex items-center rounded-lg border border-zinc-800">
                    <Button variant="ghost" size="sm" className="rounded-r-none" onClick={exportCsv} disabled={!filtered.length} icon={<Download className="h-3.5 w-3.5" />} title="Download CSV">
                      CSV
                    </Button>
                    <span className="h-4 w-px bg-zinc-800" />
                    <Button variant="ghost" size="sm" className="rounded-l-none" onClick={exportTxt} disabled={!filtered.length} title="Download title + link list">
                      TXT
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {error && <ErrorPanel error={error.err} onOpenSettings={onOpenSettings} onDismiss={() => setError(null)} />}

            {running && <ProgressStrip progress={running} />}

            {savingOpen && (
              <Card className="animate-fade-up flex flex-wrap items-center gap-2 p-3">
                <Input className="min-w-40 flex-1 [&>input]:h-9" placeholder="Name this search" value={saveName} onChange={(e) => setSaveName(e.target.value)} autoFocus />
                <Button size="sm" onClick={handleSave} icon={<Save className="h-3.5 w-3.5" />}>
                  Save
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSavingOpen(false)}>
                  Cancel
                </Button>
              </Card>
            )}

            {outcome && !running && (
              <>
                {filtered.length === 0 ? (
                  <Card className="relative overflow-hidden p-10 text-center">
                    <div className="bg-grid absolute inset-0" />
                    <div className="relative">
                      <SlidersHorizontal className="mx-auto h-10 w-10 text-zinc-600" />
                      <h2 className="mt-4 font-display text-xl font-bold">{hits.length === 0 ? "No results from YouTube" : "No results pass your filters"}</h2>
                      <p className="mx-auto mt-2 max-w-md text-sm text-zinc-400">
                        {hits.length === 0
                          ? "Try broader wording, or drop the operators. Bare numbers are interpreted as operators — quote them if you mean literal text."
                          : `${formatNumber(hits.length)} videos came back but ${formatNumber(hits.length - filtered.length)} were filtered out. Loosen the view, ratio, date or length filters.`}
                      </p>
                      {hits.length > 0 && (
                        <Button className="mt-5" variant="outline" onClick={() => setUi(DEFAULT_UI)} icon={<X className="h-4 w-4" />}>
                          Reset filters
                        </Button>
                      )}
                    </div>
                  </Card>
                ) : view === "cards" ? (
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {shown.map((h) => (
                      <HitCard key={h.id} hit={h} playing={playing === h.id} onPlay={() => setPlaying((p) => (p === h.id ? null : h.id))} onHide={() => setOutcome((o) => (o ? { ...o, hits: o.hits.filter((x) => x.id !== h.id) } : o))} />
                    ))}
                  </div>
                ) : (
                  <ResultsTable hits={shown} />
                )}

                {filtered.length > shown.length && (
                  <div className="flex justify-center">
                    <Button variant="outline" onClick={() => setDisplayLimit((n) => n + 100)} icon={<ArrowUpDown className="h-4 w-4" />}>
                      Show {Math.min(100, filtered.length - shown.length)} more
                      <span className="ml-1 text-zinc-500">
                        ({formatNumber(shown.length)}/{formatNumber(filtered.length)})
                      </span>
                    </Button>
                  </div>
                )}

                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-zinc-600">
                  <span>
                    {outcome.queries.map((q, i) => (
                      <Fragment key={i}>
                        {i > 0 && " · "}
                        <span className="font-mono">{q}</span>
                      </Fragment>
                    ))}
                  </span>
                  {outcome.sources.length > 1 && <span>Merged from {outcome.sources.map((s) => `${s.label} (${s.count})`).join(", ")}</span>}
                </p>
              </>
            )}

            {!outcome && !running && (
              <Card className="relative overflow-hidden p-10 text-center">
                <div className="bg-grid absolute inset-0" />
                <div className="relative">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-lime-500 to-emerald-600 shadow-[0_20px_60px_-20px_rgba(132,204,22,0.8)]">
                    <Sparkles className="h-8 w-8 text-white" />
                  </div>
                  <h2 className="mt-5 font-display text-xl font-bold">Search like YouTube won't</h2>
                  <p className="mx-auto mt-2 max-w-md text-sm text-zinc-400">
                    YouTube buries views, likes and dates. Here you can filter by ratio, views-per-hour, exact dates and more — then sort by "hidden gem".
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    {QUERY_EXAMPLES.map((ex) => (
                      <button
                        key={ex.label}
                        onClick={() => {
                          setQuery(ex.query);
                          void search({ queryOverride: ex.query });
                        }}
                        className="rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:border-zinc-600 hover:text-white"
                      >
                        {ex.label}
                      </button>
                    ))}
                  </div>
                </div>
              </Card>
            )}
          </div>

          {/* ───────────── right: filters ───────────── */}
          <aside className="min-w-0 space-y-4">
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-display text-base font-semibold">
                  <SlidersHorizontal className="h-4 w-4 text-zinc-500" /> Filters
                </h3>
                <button onClick={() => setUi(DEFAULT_UI)} className="text-xs text-zinc-500 hover:text-zinc-200">
                  Reset
                </button>
              </div>
              <div className="mt-4 space-y-4">
                <Field label="Sort by">
                  <Select value={sort} onChange={(e) => toggleSort(e.target.value as SortKey)}>
                    {(Object.keys(SORT_META) as SortKey[]).map((k) => (
                      <option key={k} value={k}>
                        {SORT_META[k].label}
                      </option>
                    ))}
                  </Select>
                  <p className="text-[11px] text-zinc-500">{SORT_META[sort].hint}</p>
                </Field>

                <Field label="Length">
                  <Select value={ui.duration} onChange={(e) => setUi({ ...ui, duration: e.target.value as UiFilters["duration"] })}>
                    <option value="any">Any length</option>
                    <option value="short">Under 4 min</option>
                    <option value="medium">4 – 20 min</option>
                    <option value="long">20 – 60 min</option>
                    <option value="xl">Over 1 hour</option>
                  </Select>
                </Field>

                <Field label="Shorts">
                  <Segmented
                    value={ui.shortsMode}
                    onChange={(v) => setUi({ ...ui, shortsMode: v })}
                    size="sm"
                    className="w-full [&>button]:flex-1"
                    options={[
                      { value: "any", label: "Any" },
                      { value: "exclude", label: "Hide" },
                      { value: "only", label: "Only" },
                    ]}
                  />
                </Field>

                <div className="grid grid-cols-2 gap-2">
                  <Field label="Views from">
                    <RangeInput label="Minimum views" value={ui.viewsFrom} placeholder="e.g. 10k" onChange={(v) => setUi({ ...ui, viewsFrom: v })} />
                  </Field>
                  <Field label="Views to">
                    <RangeInput label="Maximum views" value={ui.viewsTo} placeholder="e.g. 500k" onChange={(v) => setUi({ ...ui, viewsTo: v })} />
                  </Field>
                </div>

                <Field label="Min like ratio">
                  <RangeInput label="Minimum like ratio" value={ui.ratioFrom} placeholder="e.g. 4% (likes ÷ views)" onChange={(v) => setUi({ ...ui, ratioFrom: v })} />
                </Field>

                <div className="grid grid-cols-2 gap-2">
                  <Field label="Year from">
                    <RangeInput label="Year from" value={ui.yearFrom} placeholder="e.g. 2022" onChange={(v) => setUi({ ...ui, yearFrom: v })} />
                  </Field>
                  <Field label="Year to">
                    <RangeInput label="Year to" value={ui.yearTo} placeholder="e.g. 2025" onChange={(v) => setUi({ ...ui, yearTo: v })} />
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Field label="Likes from">
                    <RangeInput label="Minimum likes" value={ui.likesFrom} placeholder="e.g. 1k" onChange={(v) => setUi({ ...ui, likesFrom: v })} />
                  </Field>
                  <Field label="Comments from">
                    <RangeInput label="Minimum comments" value={ui.commentsFrom} placeholder="e.g. 50" onChange={(v) => setUi({ ...ui, commentsFrom: v })} />
                  </Field>
                </div>

                <Field label="Views / hour from">
                  <RangeInput label="Minimum views per hour" value={ui.perHourFrom} placeholder="e.g. 100 (a hidden-gem filter)" onChange={(v) => setUi({ ...ui, perHourFrom: v })} />
                </Field>

                <Field label="Title contains">
                  <RangeInput label="Title contains" value={ui.keyword} placeholder="optional keyword" onChange={(v) => setUi({ ...ui, keyword: v })} />
                </Field>

                <Field label="Exclude title words">
                  <RangeInput label="Exclude title words" value={ui.excludeWords} placeholder="e.g. reaction, shorts, live" onChange={(v) => setUi({ ...ui, excludeWords: v })} />
                </Field>

                <button onClick={() => setAdvancedOpen((v) => !v)} className="flex w-full items-center justify-between text-xs font-medium text-zinc-400 hover:text-zinc-200">
                  <span className="flex items-center gap-1.5">
                    <Gauge className="h-3.5 w-3.5" /> Advanced
                  </span>
                  <span className="text-zinc-600">{advancedOpen ? "hide" : "show"}</span>
                </button>

                {advancedOpen && (
                  <div className="space-y-4 border-t border-zinc-800/80 pt-4">
                    <Field label="Results per query" hint="YouTube returns 50 per page; larger totals page automatically (API ceiling: 500 per query).">
                      <Select value={perQuery} onChange={(e) => setPerQuery(e.target.value)}>
                        {PAGE_OPTIONS.map((n) => (
                          <option key={n} value={n}>
                            {Number(n) > 50 ? `${n} results (${Math.ceil(Number(n) / 50)} API pages)` : `${n} results`}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Toggle
                      checked={deep}
                      onChange={setDeep}
                      label={<span className="text-xs">Deep search one ordering (up to 500)</span>}
                      hint={
                        <span>
                          Depth over breadth: pages all the way to “Results per query” on your chosen sort. Uses ~100 units per 50 results and turns off merging, so{" "}
                          {Number(perQuery) > 50 ? `≈${Math.ceil(Number(perQuery) / 50) * 100} units` : "a 50-result search"} for this search.
                        </span>
                      }
                    />
                    <Toggle checked={enrich} onChange={setEnrich} label={<span className="text-xs">Fetch stats &amp; durations</span>} hint={<span>1 quota unit per 50 videos — required for ratio, duration and Shorts filters</span>} />
                    <Toggle checked={variants} onChange={setVariants} disabled={deep} label={<span className="text-xs">Merge extra orderings</span>} hint={<span>{deep ? "Off in deep mode — depth and merging can't share the quota." : "Pull relevance + most-viewed + newest pools for better coverage (costs 100 units per extra)"}</span>} />
                    <Toggle checked={live} onChange={setLive} label={<span className="text-xs">Live search</span>} hint={<span>Re-run as you type (uses more quota!)</span>} />
                    <Toggle checked={ui.requireStats} onChange={(v) => setUi({ ...ui, requireStats: v })} label={<span className="text-xs">Only videos with stats</span>} hint={<span>Hide results where likes/views are unavailable</span>} />
                    <p className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5 text-[11px] leading-relaxed text-amber-200/80">
                      <KeyRound className="mr-1 inline h-3 w-3" />
                      Quota: every query costs 100 units per API page (50 results) + 1 per 50 stats. A default free key (10,000/day) allows about 3–4 full 500-result deep
                      searches, or ~20 shallow 50-result ones.
                    </p>
                  </div>
                )}
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="flex items-center gap-2 font-display text-base font-semibold">
                <Save className="h-4 w-4 text-zinc-500" /> Saved searches
              </h3>
              {saved.length === 0 ? (
                <p className="mt-3 text-xs text-zinc-500">Save a search (query + filters) to reuse it later. Saved searches live in this browser.</p>
              ) : (
                <ul className="mt-3 space-y-1.5">
                  {saved.map((s) => (
                    <li key={s.id} className="group flex items-center gap-1.5 rounded-lg border border-zinc-800/70 bg-zinc-950/40 px-2 py-1.5">
                      <button onClick={() => applySaved(s)} className="min-w-0 flex-1 text-left">
                        <span className="block truncate text-xs font-medium text-zinc-200">{s.name}</span>
                        <span className="block truncate font-mono text-[10px] text-zinc-600">{stripOperators(s.query) || s.query || "—"}</span>
                      </button>
                      <button onClick={() => removeSaved(s.id)} className="rounded p-1 text-zinc-600 opacity-0 transition-opacity hover:text-red-300 group-hover:opacity-100" aria-label={`Delete ${s.name}`}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </aside>
        </div>
      ) : null}

      {!api && showCheats && (
        <Card className="p-5">
          <h3 className="flex items-center gap-2 font-display text-base font-semibold">
            <Sparkles className="h-4 w-4 text-zinc-500" /> What Advanced YouTube Search adds
          </h3>
          <div className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {OPERATOR_CHEATS.map(([op, desc]) => (
              <div key={op} className="flex items-baseline gap-2 text-xs">
                <code className="shrink-0 rounded bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">{op}</code>
                <span className="text-zinc-500">{desc}</span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function ProgressStrip({ progress }: { progress: SearchProgress }) {
  return (
    <div className="animate-fade-up flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 px-4 py-3">
      <span className="relative flex h-2.5 w-2.5 shrink-0">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm text-zinc-300">
        {progress.label}
        <span className="text-zinc-500"> · {progress.done}/{progress.queries} queries · {formatNumber(progress.hits)} videos</span>
      </span>
    </div>
  );
}

function metricColor(ratio: number | undefined): string {
  if (ratio === undefined) return "text-zinc-500";
  if (ratio >= 0.05) return "text-emerald-300";
  if (ratio >= 0.02) return "text-lime-300";
  if (ratio >= 0.01) return "text-amber-300";
  return "text-zinc-500";
}

function HitCard({ hit, playing, onPlay, onHide }: { hit: SearchHit; playing: boolean; onPlay: () => void; onHide: () => void }) {
  return (
    <Card className="group flex flex-col overflow-hidden">
      <div className="relative aspect-video w-full bg-black">
        {playing ? (
          <iframe
            className="absolute inset-0 h-full w-full"
            src={`https://www.youtube-nocookie.com/embed/${hit.id}?autoplay=1&rel=0`}
            title={hit.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        ) : (
          <button className="absolute inset-0 h-full w-full" onClick={onPlay} aria-label="Play video">
            <img src={hit.thumbnail ?? thumbnailUrl(hit.id, "hq")} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]" />
            <span className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/20">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/70 text-white opacity-0 transition-opacity group-hover:opacity-100">
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              </span>
            </span>
            {hit.durationSec !== undefined && <span className="absolute bottom-2 right-2 rounded bg-black/85 px-1.5 py-0.5 font-mono text-[11px] text-white">{formatDuration(hit.durationSec)}</span>}
            {hit.durationSec !== undefined && hit.durationSec <= 180 && <span className="absolute left-2 top-2 rounded bg-rose-600/90 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">Short</span>}
          </button>
        )}
        <button onClick={onHide} className="absolute right-2 top-2 rounded-md bg-black/70 p-1 text-zinc-300 opacity-0 transition-opacity hover:text-white group-hover:opacity-100" title="Hide this result" aria-label="Hide this result">
          <EyeOff className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="flex flex-1 flex-col p-3">
        <a href={videoUrl(hit.id)} target="_blank" rel="noreferrer" className="line-clamp-2 text-sm font-medium leading-snug text-zinc-100 hover:text-white">
          {hit.title}
        </a>
        {hit.channelTitle && (
          <a
            href={hit.channelId ? `https://www.youtube.com/channel/${hit.channelId}` : `https://www.youtube.com/results?search_query=${encodeURIComponent(hit.channelTitle)}`}
            target="_blank"
            rel="noreferrer"
            className="mt-1 truncate text-xs text-zinc-500 hover:text-zinc-300"
          >
            {hit.channelTitle}
          </a>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-400">
          {hit.publishedAt && <Metric icon={<span className="text-zinc-600">·</span>} title={new Date(hit.publishedAt).toLocaleDateString()}>{timeAgo(hit.publishedAt)}</Metric>}
          {hit.viewCount !== undefined && (
            <Metric icon={<Eye className="h-3 w-3" />} title="Views">
              {formatCompact(hit.viewCount)}
            </Metric>
          )}
          {hit.likeCount !== undefined && (
            <Metric icon={<ThumbsUp className="h-3 w-3" />} title="Likes">
              {formatCompact(hit.likeCount)}
            </Metric>
          )}
          {hit.ratio !== undefined && (
            <Metric className={cn("font-medium", metricColor(hit.ratio))} icon={<Gauge className="h-3 w-3" />} title={`${(hit.ratio * 100).toFixed(2)}% of viewers liked this`}>
              {(hit.ratio * 100).toFixed(1)}%
            </Metric>
          )}
          {hit.perHour !== undefined && (
            <Metric icon={<TrendingUp className="h-3 w-3" />} title="Views per hour since upload">
              {formatCompact(Math.round(hit.perHour))}/h
            </Metric>
          )}
        </div>
        <div className="mt-2 flex items-center justify-between border-t border-zinc-800/60 pt-2">
          <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-600">via {hit.via}</span>
          <a href={videoUrl(hit.id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-200">
            YouTube <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    </Card>
  );
}

function ResultsTable({ hits }: { hits: SearchHit[] }) {
  return (
    <Card className="overflow-hidden">
      <div className="max-h-[70vh] overflow-auto">
        <table className="w-full min-w-[820px] border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-zinc-950/95 text-[10px] uppercase tracking-wider text-zinc-500 backdrop-blur">
            <tr className="border-b border-zinc-800">
              <th className="px-3 py-2 font-medium">#</th>
              <th className="px-3 py-2 font-medium">Title</th>
              <th className="px-3 py-2 font-medium">Channel</th>
              <th className="px-3 py-2 text-right font-medium">Views</th>
              <th className="px-3 py-2 text-right font-medium">Likes</th>
              <th className="px-3 py-2 text-right font-medium">Ratio</th>
              <th className="px-3 py-2 text-right font-medium">Views/h</th>
              <th className="px-3 py-2 text-right font-medium">Length</th>
              <th className="px-3 py-2 font-medium">Uploaded</th>
            </tr>
          </thead>
          <tbody>
            {hits.map((h, i) => (
              <tr key={h.id} className="border-b border-zinc-800/50 hover:bg-zinc-800/30">
                <td className="px-3 py-1.5 font-mono text-[10px] text-zinc-600">{i + 1}</td>
                <td className="max-w-[22rem] px-3 py-1.5">
                  <a href={videoUrl(h.id)} target="_blank" rel="noreferrer" className="line-clamp-2 text-[13px] text-zinc-200 hover:text-white" title={h.title}>
                    {h.title}
                  </a>
                </td>
                <td className="max-w-[10rem] truncate px-3 py-1.5 text-zinc-400">{h.channelTitle ?? "—"}</td>
                <td className="px-3 py-1.5 text-right text-zinc-300">{h.viewCount !== undefined ? formatCompact(h.viewCount) : "—"}</td>
                <td className="px-3 py-1.5 text-right text-zinc-400">{h.likeCount !== undefined ? formatCompact(h.likeCount) : "—"}</td>
                <td className={cn("px-3 py-1.5 text-right font-medium", metricColor(h.ratio))}>{h.ratio !== undefined ? `${(h.ratio * 100).toFixed(1)}%` : "—"}</td>
                <td className="px-3 py-1.5 text-right text-zinc-400">{h.perHour !== undefined ? formatCompact(Math.round(h.perHour)) : "—"}</td>
                <td className="px-3 py-1.5 text-right font-mono text-[11px] text-zinc-400">{h.durationSec !== undefined ? formatDuration(h.durationSec) : "—"}</td>
                <td className="whitespace-nowrap px-3 py-1.5 text-zinc-500">{timeAgo(h.publishedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
