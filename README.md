# Game Demo

Three browser-based vocabulary games plus a static walkthrough of the teacher-facing admin panel. The whole site is static HTML/CSS/JS — no backend, no sign-up, no data collection.

## Run locally

```
python3 -m http.server 8000
```

Then open <http://localhost:8000/>.

## Deploy

Designed to be served from any static host (GitHub Pages, Netlify, Cloudflare Pages, etc.). The included `.nojekyll` file disables Jekyll processing on GitHub Pages so paths starting with underscores render correctly.

## Structure

```
index.html              Landing page with four tiles
assets/                 Shared CSS, JS, images
games/                  Three playable games
  collocation-match/    "The Word Alchemist"
  vocabulary-quest/     Spaced-retrieval narrative game
  word-hunt/            Field-expedition word hunt
admin-demo/             Clickable mock of the teacher panel
```

See `MIGRATION-CONTEXT.md` for the conversion notes.
