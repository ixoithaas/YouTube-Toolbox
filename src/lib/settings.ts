import { useSyncExternalStore } from "react";

export interface Settings {
  apiKey: string;
  /** Optional self-hosted / preferred Invidious instance, e.g. https://inv.example.com */
  customInvidious: string;
  /** Optional preferred Piped API instance, e.g. https://pipedapi.example.com */
  customPiped: string;
}

const KEY = "tubekit.settings.v1";

const defaults: Settings = { apiKey: "", customInvidious: "", customPiped: "" };

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults;
    return { ...defaults, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return defaults;
  }
}

let state: Settings = load();
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function getSettings(): Settings {
  return state;
}

export function updateSettings(patch: Partial<Settings>) {
  state = { ...state, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore quota / private mode errors */
  }
  emit();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const s = useSyncExternalStore(subscribe, getSettings, getSettings);
  return [s, updateSettings];
}
