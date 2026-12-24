# Migration context

This repository is a plain static demo of the three games and of the teacher-facing admin panel. Serve its contents directly from any static host.

## What's here

| Path | Purpose |
|------|---------|
| `index.html` | Landing page, four tiles |
| `assets/css/student.css` | Shared player-facing styles (header, results, lobby cards, streak chip) |
| `assets/css/admin.css` | Shared admin-panel styles (cards, leaderboard, podium, confetti) |
| `assets/js/qrcode.min.js` | QR generator for the lobby mock |
| `games/<game>/index.html` | Per-game shell — globals, `fetch` interception, then the game scripts |
| `games/<game>/config.js` | Game data as `window.GAME_CONFIG`, inlined into the page |
| `games/<game>/engine.js` | Pure game logic, copied verbatim |
| `games/<game>/audio.js` | Web Audio synthesis, copied verbatim |
| `games/<game>/ui.js` | DOM rendering and input handling, lightly patched (see below) |
| `games/<game>/style.css` | Per-game stylesheet, copied verbatim |
| `games/word-hunt/visuals.js` | Word-icon decorator, copied verbatim |
| `admin-demo/index.html` | Dashboard mock with three game cards, stats strip, history table |
| `admin-demo/lobby.html` | Lobby mock — animated player joins, QR code, fake game code `DEMO01` |
| `admin-demo/live.html` | Live-monitor mock — particle background, fake leaderboard ticking up |
| `admin-demo/live.css` | Inline styles for the live monitor (extracted from the original PHP template) |
| `admin-demo/results.html` | Final-results mock — podium, confetti, full leaderboard |

## Conversion rules applied to each game

1. **Config inlined.** The `config_json` blob from the production database is shipped as `window.GAME_CONFIG = {...}` in `config.js`, loaded before `engine.js`.
2. **No backend.** A `window.fetch` wrapper installed at the top of each game's `index.html` short-circuits any URL matching `/api/` and returns a 200/`{success:true}` response. The original code paths that depended on the backend (score sync, session-status polling, heartbeats, leaderboards, team coordination) reach the same DOM-level outcomes they would for a solo player with no live feedback from peers.
3. **Multiplayer stripped.** Word Hunt's team/paired features observe the stubbed `/api/team.php` response and degrade to solo mode — no team avatars, no shared jokers, no NATO team names. Engine logic is unchanged. *Update, 24 December 2026:* the stub now returns a team with one member ("Demo"), because the game otherwise waited for a team for ever; the team badge and one avatar are therefore visible.
4. **Finish-and-redirect rewired.** Each game's "Finish" action originally posted to `/api/answers.php?action=finish` and redirected to an external survey form. The patched `finishAndRedirect` (or the equivalent click handler in Vocabulary Quest) now navigates to `../../index.html`.
5. **Globals.** Each `index.html` defines the same globals the original PHP shell did (`SESSION_ID`, `SESSION_CODE`, `BASE_URL`, `GAME_TYPE`, `playerId`, `nickname`, `TOTAL_QUESTIONS`) plus no-op stubs for `submitAnswer`, `finishGame`, `updateUI`. These keep `ui.js` working without any other patches.
6. **Word Hunt in wide windows** (added 24 December 2026). From 1,040 px the joker panel covered the Continue button of the passages. A style rule in `games/word-hunt/index.html` places the panel below the passage; `style.css` is unchanged.

## Conversion rules applied to the admin demo

Hand-written DOM, not converted from PHP. Each page reuses the same CSS classes from `assets/css/admin.css` that the original admin used, with hardcoded fake data filled in. The live monitor's inline `<style>` block was extracted to `admin-demo/live.css` because it's too large to recreate by hand and contains no server-side templating.

## Branding

No platform name, no author info, no domain references. The site identifies itself only as "Game Demo" on the landing page; each game shows its own title.
