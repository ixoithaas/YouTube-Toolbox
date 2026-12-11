import { useCallback, useEffect, useState } from "react";

function read(): string {
  const h = window.location.hash.replace(/^#/, "");
  const path = h.startsWith("/") ? h.slice(1) : h;
  return path.split("?")[0].replace(/\/+$/, "");
}

/** Minimal hash router: "#/playlist-converter" → "playlist-converter". */
export function useHashRoute(): [string, (path: string) => void] {
  const [route, setRoute] = useState<string>(() => read());

  useEffect(() => {
    const onChange = () => setRoute(read());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  const navigate = useCallback((path: string) => {
    const clean = path.replace(/^\/+/, "");
    const next = clean ? `#/${clean}` : "#/";
    if (window.location.hash !== next) window.location.hash = next;
    else setRoute(read());
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  return [route, navigate];
}

/** Read a query param from the hash, e.g. "#/random-video?q=@mkbhd" */
export function getHashParam(name: string): string | null {
  const h = window.location.hash;
  const qi = h.indexOf("?");
  if (qi === -1) return null;
  return new URLSearchParams(h.slice(qi + 1)).get(name);
}
