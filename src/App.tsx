import { useCallback, useEffect, useState } from "react";
import { Layout } from "@/components/Layout";
import { SettingsPanel } from "@/components/SettingsPanel";
import { useHashRoute } from "@/lib/router";
import Home from "@/pages/Home";
import PlaylistConverter from "@/tools/PlaylistConverter";
import AdvancedSearch from "@/tools/AdvancedSearch";
import RandomHashtagPicker from "@/tools/RandomHashtagPicker";
import RandomVideoPicker from "@/tools/RandomVideoPicker";
import { findTool } from "@/tools/registry";

const BASE_TITLE = "TubeKit — Free YouTube Tools";

const META: Record<string, { title: string; description: string }> = {
  "advanced-search": {
    title: "Advanced YouTube Search — a better YouTube search with real filters · TubeKit",
    description: "Search YouTube with the filters it keeps hidden: minimum views, like ratio, views-per-hour, exact dates, length, Shorts and exclude words. Sort by hidden gems and export results. Uses your free YouTube Data API key.",
  },
  "random-hashtag-video": {
    title: "Random Hashtag Video — pick a random video from any YouTube hashtag · TubeKit",
    description: "Load the videos under any YouTube hashtag page (e.g. youtube.com/hashtag/ytp) and pick one at random. Filter by length, year and title.",
  },
};

export default function App() {
  const [route, navigate] = useHashRoute();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsFocus, setSettingsFocus] = useState<"api" | "goals" | undefined>(undefined);
  const openSettings = useCallback((focus?: "api" | "goals") => {
    setSettingsFocus(focus);
    setSettingsOpen(true);
  }, []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);

  useEffect(() => {
    const tool = findTool(route);
    document.title = META[route]?.title ?? (tool ? `${tool.name} · TubeKit` : BASE_TITLE);
    const meta = META[route];
    if (meta) {
      const el = document.querySelector('meta[name="description"]');
      if (el) el.setAttribute("content", meta.description);
    }
  }, [route]);

  let page: React.ReactNode;
  switch (route) {
    case "playlist-converter":
      page = <PlaylistConverter key="playlist" onOpenSettings={openSettings} />;
      break;
    case "random-video":
      page = <RandomVideoPicker key="random" onOpenSettings={openSettings} />;
      break;
    case "random-hashtag-video":
      page = <RandomHashtagPicker key="hashtag" onOpenSettings={openSettings} />;
      break;
    case "advanced-search":
      page = <AdvancedSearch key="search" onOpenSettings={openSettings} />;
      break;
    default:
      page = <Home navigate={navigate} onOpenSettings={openSettings} />;
  }

  return (
    <Layout route={findTool(route) ? route : ""} navigate={navigate} onOpenSettings={openSettings}>
      {page}
      <SettingsPanel open={settingsOpen} onClose={closeSettings} focus={settingsFocus} />
    </Layout>
  );
}
