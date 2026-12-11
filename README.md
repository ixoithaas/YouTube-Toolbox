# TubeKit — Free YouTube Tools

Small, sharp, 100% client-side tools for YouTube power users. No server, no sign-up — everything runs in your browser.

## Tools

| Tool | What it does |
| --- | --- |
| **Playlist → PLS / M3U8** | Export any public playlist to `.pls`, `.m3u8`, `.m3u`, TXT, CSV or JSON for VLC, mpv, Kodi, foobar2000 and IPTV players. |
| **Random Channel Video** | Pick a random video from any channel's back-catalogue. Filter by content type, length, year and title. |
| **Random Hashtag Video** | Pick a random video from any YouTube hashtag (e.g. `#ytp`, `youtube.com/hashtag/music`). Same picker, filters and history. |
| **Advance YouTube Search** | A better YouTube search: filter by minimum views, like ratio, views-per-hour, likes/comments, exact dates, length and Shorts; exclude words; sort by hidden gems. **API key only.** |

### Data sources

- **API mode** — add a free [YouTube Data API v3](https://developers.google.com/youtube/v3/getting-started) key in Settings. Fast, complete and reliable. The key is stored in your browser's `localStorage` and never leaves your machine.
- **Lite mode** — no key needed. Uses community mirrors (Invidious / Piped), YouTube RSS feeds and (for hashtags) YouTube's public hashtag page through CORS proxies. Best-effort: mirrors can be slow, rate-limited or offline.

### Advance YouTube Search

YouTube hides the stats its own search ranks you with. Advance YouTube Search exposes them as filters and a query language:

```
lofi beats after:2020 minviews:5k minratio:4% -shorts "chill hop" -live
```

Supported operators: `after:` / `before:` dates, `minviews:`, `minratio:`, `minlikes:`, `mincomments:`, `minlength:` / `maxlength:`, `minperhour:` (views per hour since upload), `+word` / `-word`, `shorts` / `-shorts`, `sort:relevance|views|ratio|perhour|newest|oldest|likes|comments`.

This tool is **API-key only** — there is no mirror-based Lite mode because it depends on exact stats. One search costs ~100 quota units (plus 1 per 50 videos enriched); a default free key allows roughly 3–4 searches per day. Results can be viewed as cards or a table, saved, shared by link and exported to CSV/TXT.

Hashtags note: with an API key, hashtag videos are found with `search.list` (`q=#tag`), which is accurate but costs 100 quota units per 50 results and is capped by YouTube at 500 results per query. In Lite mode only the most recent videos from the hashtag page are available, with approximate ("2 years ago") dates.

## Development

```bash
npm install
npm run dev      # local dev server
npm run build    # production build → dist/index.html (single file)
npm run preview  # preview the production build
```

The app is a hash-routed React + Vite + Tailwind single-page app, bundled into a single `index.html` by `vite-plugin-singlefile`.

## Deployment

Pushes to `main` are built and deployed to GitHub Pages by `.github/workflows/deploy.yml`.

**One-time setup:** in the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**. After the next push to `main` the site is live at `https://<owner>.github.io/YouTube-Toolbox/`.

## License

See [LICENSE](./LICENSE).
