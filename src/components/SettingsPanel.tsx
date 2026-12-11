import { CheckCircle2, ExternalLink, Eye, EyeOff, KeyRound, Settings2, ShieldCheck, X, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { useSettings } from "@/lib/settings";
import { validateApiKey } from "@/lib/youtube-api";
import { describeError } from "@/lib/provider";
import { Alert, Badge, Button, Field, Input } from "./ui";

export function SettingsPanel({ open, onClose, focus }: { open: boolean; onClose: () => void; focus?: "api" | "goals" }) {
  const [settings, update] = useSettings();
  const [key, setKey] = useState(settings.apiKey);
  const [show, setShow] = useState(false);
  const [inv, setInv] = useState(settings.customInvidious);
  const [piped, setPiped] = useState(settings.customPiped);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; hint?: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [highlight, setHighlight] = useState(false);

  // When opened from a tool that needs the key, point at it and flash the section.
  useEffect(() => {
    if (open && focus === "api") {
      setHighlight(true);
      const t = setTimeout(() => setHighlight(false), 2200);
      return () => clearTimeout(t);
    }
  }, [open, focus]);

  useEffect(() => {
    if (open) {
      setKey(settings.apiKey);
      setInv(settings.customInvidious);
      setPiped(settings.customPiped);
      setTestResult(null);
      setSaved(false);
    }
  }, [open, settings.apiKey, settings.customInvidious, settings.customPiped]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;

  const save = () => {
    update({ apiKey: key.trim(), customInvidious: inv.trim(), customPiped: piped.trim() });
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };

  const test = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      await validateApiKey(key.trim());
      setTestResult({ ok: true, message: "Key works! YouTube Data API v3 responded successfully." });
    } catch (e) {
      const d = describeError(e);
      setTestResult({ ok: false, message: d.message, hint: d.hint });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Settings">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-zinc-800 bg-zinc-950 shadow-2xl animate-pop sm:rounded-3xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-800/80 bg-zinc-950/90 px-6 py-4 backdrop-blur">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-800">
              <Settings2 className="h-4.5 w-4.5 text-zinc-300" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold">Settings</h2>
              <p className="text-xs text-zinc-500">Stored only in this browser. Nothing is sent anywhere except YouTube.</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-white" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-8 px-6 py-6">
          {/* Mode explainer */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className={`rounded-xl border p-4 ${settings.apiKey ? "border-emerald-500/40 bg-emerald-500/5" : "border-zinc-800 bg-zinc-900/40"}`}>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <span className="text-sm font-semibold">API mode</span>
                {settings.apiKey && <Badge tone="green">active</Badge>}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">Official YouTube Data API v3. Fast, complete playlists, durations, every upload of a channel. Free: 10,000 units/day ≈ hundreds of thousands of videos.</p>
            </div>
            <div className={`rounded-xl border p-4 ${!settings.apiKey ? "border-amber-500/40 bg-amber-500/5" : "border-zinc-800 bg-zinc-900/40"}`}>
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-400" />
                <span className="text-sm font-semibold">Lite mode</span>
                {!settings.apiKey && <Badge tone="amber">active</Badge>}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">No key needed. Uses community mirrors (Invidious / Piped) and RSS feeds. Slower and may be unavailable or capped at 15 videos.</p>
            </div>
          </div>

          {/* API key */}
          <section id="settings-api-key" className={`space-y-3 rounded-xl transition-shadow duration-500 ${highlight ? "ring-2 ring-brand-500/70 ring-offset-4 ring-offset-zinc-950" : ""}`}>
            <Field label="YouTube Data API v3 key">
              <Input
                type={show ? "text" : "password"}
                autoComplete="off"
                spellCheck={false}
                placeholder="AIzaSy••••••••••••••••••••••••••••••••"
                value={key}
                onChange={(e) => {
                  setKey(e.target.value);
                  setTestResult(null);
                }}
                leftIcon={<KeyRound className="h-4 w-4" />}
                rightSlot={
                  <button type="button" onClick={() => setShow((s) => !s)} className="rounded-md p-2 text-zinc-500 hover:text-zinc-200" aria-label={show ? "Hide key" : "Show key"}>
                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                }
              />
            </Field>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={save} icon={saved ? <CheckCircle2 className="h-4 w-4" /> : undefined}>
                {saved ? "Saved" : "Save"}
              </Button>
              <Button variant="outline" onClick={test} loading={testing} disabled={!key.trim()}>
                Test key
              </Button>
              {settings.apiKey && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setKey("");
                    update({ apiKey: "" });
                    setTestResult(null);
                  }}
                >
                  Remove key
                </Button>
              )}
            </div>
            {testResult && (
              <Alert tone={testResult.ok ? "success" : "error"} title={testResult.message}>
                {testResult.hint}
              </Alert>
            )}
          </section>

          {/* How-to */}
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
            <h3 className="font-display text-sm font-semibold">Get a free API key in ~2 minutes</h3>
            <ol className="mt-3 space-y-2.5 text-sm text-zinc-300">
              {[
                <>
                  Open the{" "}
                  <a className="inline-flex items-center gap-1 text-brand-300 underline-offset-2 hover:underline" href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer">
                    YouTube Data API v3 page <ExternalLink className="h-3 w-3" />
                  </a>{" "}
                  in Google Cloud Console and sign in with any Google account.
                </>,
                <>
                  Create a project if asked (any name), then press <strong className="text-zinc-100">Enable</strong>.
                </>,
                <>
                  Go to{" "}
                  <a className="inline-flex items-center gap-1 text-brand-300 underline-offset-2 hover:underline" href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">
                    APIs &amp; Services → Credentials <ExternalLink className="h-3 w-3" />
                  </a>
                  , click <strong className="text-zinc-100">Create credentials → API key</strong>.
                </>,
                <>Copy the key, paste it above and hit Save. No billing account is required.</>,
              ].map((step, i) => (
                <li key={i} className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-800 font-mono text-xs text-zinc-300">{i + 1}</span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-xs text-zinc-500">Tip: in the key's settings you can restrict it to "YouTube Data API v3" only, so it can't be misused for anything else.</p>
          </section>

          {/* Advanced */}
          <details className="group rounded-2xl border border-zinc-800 bg-zinc-900/40">
            <summary className="cursor-pointer select-none px-5 py-4 text-sm font-medium text-zinc-300 marker:text-zinc-600">Advanced: Lite mode mirrors</summary>
            <div className="space-y-4 border-t border-zinc-800 px-5 py-4">
              <p className="text-xs text-zinc-500">Have your own or a favourite instance? It will be tried first in Lite mode.</p>
              <Field label="Preferred Invidious instance" hint="e.g. https://inv.example.com (must have API + CORS enabled)">
                <Input className="[&>input]:h-10" placeholder="https://" value={inv} onChange={(e) => setInv(e.target.value)} />
              </Field>
              <Field label="Preferred Piped API instance" hint="e.g. https://pipedapi.example.com">
                <Input className="[&>input]:h-10" placeholder="https://" value={piped} onChange={(e) => setPiped(e.target.value)} />
              </Field>
              <Button size="sm" variant="secondary" onClick={save}>
                Save mirrors
              </Button>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
