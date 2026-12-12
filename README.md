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

This tool is **API-key only** — there is no mirror-based Lite mode because it depends on exact stats. Each 50-result API page costs 100 quota units (plus 1 per 50 videos enriched). Deep mode pages a single ordering up to 500 results; a default free key (10,000 units/day) allows about 3–4 deep 500-result searches or ~20 shallow 50-result ones. Results can be viewed as cards or a table, saved, shared by link and exported to CSV/TXT.

Hashtags note: with an API key, hashtag videos are found with `search.list` (`q=#tag`), which is accurate but costs 100 quota units per 50 results and is capped by YouTube at 500 results per query. In Lite mode only the most recent videos from the hashtag page are available, with approximate ("2 years ago") dates.

## Development

```bash
npm install
npm run dev      # local dev server
npm run build    # production build → dist/index.html (single file)
npm run preview  # preview the production build
```

The app is a hash-routed React + Vite + Tailwind single-page app, bundled into a single `dist/index.html` by `vite-plugin-singlefile`. Its Vite entry point is `src/index.html`; the `index.html` at the repository root is a static launcher page that links to the live site.

Root layout (why it is this way): some static hosts — including GitHub Pages in **"Deploy from a branch"** mode — serve the repository root verbatim. If the app's entry lived at the root, those hosts would serve the unbuilt HTML (which references `/src/main.tsx` and can't run in a browser), producing a blank page. Keeping the entry in `src/` and publishing only the built `dist/` avoids that failure mode entirely.

## Deployment

Pushes to `main` are built and published by `.github/workflows/deploy.yml` (type-check → build → publish → live-site verification).

The workflow publishes the built `dist/` to a **`gh-pages` branch** and, when the repository allows it, also uses the GitHub Actions Pages artifact. That means **either** Pages setting works:

- **Settings → Pages → Build and deployment → Source: "Deploy from a branch" → branch `gh-pages`, folder `/` (root)** — no workflow change needed; the branch is updated on every push.
- **Source: "GitHub Actions"** — the artifact path is used directly.

The final `verify` job fetches the public URL and fails the run if it is not serving the built app, so a blank page (e.g. Pages publishing the repository root) shows up as a red deploy instead of silently shipping.

> Why the extra `gh-pages` branch? GitHub Pages' branch mode publishes whatever the configured branch contains. Publishing to a dedicated branch means the site can never fall back to the unbuilt repository root — the `index.html` at the repo root is a static launcher placeholder only.

## License

See [LICENSE](./LICENSE).
