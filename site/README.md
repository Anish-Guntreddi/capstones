# Showcase site

The GitHub Pages showcase for the Capstones portfolio. Static, dependency-free
(HTML + CSS + a little vanilla JS), no build step, no trackers.

## Design
"Build-Log Brutalism" — a dark engineering-dossier aesthetic. JetBrains Mono display
type, IBM Plex Sans body, a single signal-green accent meaning "verified." Each project
card is a case file showing the **actual defects the independent review caught**, struck
through and stamped FIXED — the site reads like a verification report.

## Local preview
```bash
cd site && python3 -m http.server 8745
# open http://localhost:8745
```

## Deploy
Pushed to GitHub Pages automatically by `.github/workflows/pages.yml` (uploads this
folder as the Pages artifact) on any change under `site/`.

## Files
- `index.html` — structure + content
- `styles.css` — the design system
- `data.js` — the eight projects (drives the grid)
- `app.js` — card rendering, category filter, reveal-on-scroll
- `assets/favicon.svg`
