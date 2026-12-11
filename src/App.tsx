import { useCallback, useEffect, useState } from "react";
import { Layout } from "@/components/Layout";
import { SettingsPanel } from "@/components/SettingsPanel";
import { useHashRoute } from "@/lib/router";
import Home from "@/pages/Home";
import PlaylistConverter from "@/tools/PlaylistConverter";
import RandomVideoPicker from "@/tools/RandomVideoPicker";
import { findTool } from "@/tools/registry";

const BASE_TITLE = "TubeKit — Free YouTube Tools";

export default function App() {
  const [route, navigate] = useHashRoute();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);

  useEffect(() => {
    const tool = findTool(route);
    document.title = tool ? `${tool.name} · TubeKit` : BASE_TITLE;
  }, [route]);

  let page: React.ReactNode;
  switch (route) {
    case "playlist-converter":
      page = <PlaylistConverter key="playlist" onOpenSettings={openSettings} />;
      break;
    case "random-video":
      page = <RandomVideoPicker key="random" onOpenSettings={openSettings} />;
      break;
    default:
      page = <Home navigate={navigate} onOpenSettings={openSettings} />;
  }

  return (
    <Layout route={findTool(route) ? route : ""} navigate={navigate} onOpenSettings={openSettings}>
      {page}
      <SettingsPanel open={settingsOpen} onClose={closeSettings} />
    </Layout>
  );
}
