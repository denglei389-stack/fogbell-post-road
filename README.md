# Fogbell Post Road

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/denglei389-stack/fogbell-post-road/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/denglei389-stack/fogbell-post-road/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

An original open-world island adventure in the browser. You are the Gull
Harbor postkeeper; the mail ship is lost in the northern mist. Sail the
archipelago, find a brass gear on each island shore, mend the three
fogbell towers, and signal the lost ship at the golden buoy to guide it home.

## Play

Serve `game/` with any static HTTP server (or `node serve.ts`) and open the
server root in Chrome. No build step or external requests, keyboard + mouse.

- **WASD / Arrows** — walk / sail
- **E / click** — board, land at a dock, collect gears or letters, repair a bell, signal the ship
- **Shift** — run / full sail
- **M** — mute

## The world

Four regions in one continuous 2600×2600 world: Gull Harbor (home),
Pinewood Isle (west), the Bellrocks (east) and the Misty Crown (north).
Cross on foot and by sailboat, follow the dashed mail route on the map,
watch the day cycle and the drifting mist, and finish the quest chain:
three gears, three bells, one ship coming home. Visit the islands in any
order. The compass and gold ring mark the current objective. After the
third repair, sail to the gold buoy and press E. Recovering letters at
the ruin, Bell arch and Mist shrine is optional.

Press **L** to alternate between the next missing letter and the main route.
Hold a direction under sail and press **Space** to catch a 1.2-second
tailwind. Its seven-second cooldown drops by a second for each recovered
letter on subsequent uses. Steer against your drift to brake.

The optimization screenshots come from the desktop run below with
`CAPTURE=/tmp/voyage` (crown, signal, bell, win in that order). The
original shots.json describes the earlier staged views only.

## Local regression test

With `node serve.ts` running, use `python tests/voyage.py` in a second
terminal with Python Playwright installed. Set `CHROME` to your Chromium
executable if it is outside `/usr/bin/chromium`. This test drives the
game with keyboard and mouse at two viewport sizes. Game players need
neither Python nor Playwright.

## Layout

- `game/` — the game: `index.html` plus `src/world.js` (islands,
  landmarks, route), `src/render.js` (isometric renderer + HUD),
  `src/main.js` (quest logic), `src/audio.js` (synthesized soundscape)
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to
  `/output` and writes `dossier.json` via `vendor/makefun-game.ts`
- `screenshots/` — four real renders of the game

Built by an AI agent for make.fun's "Make the best open world game"
bounty, $175 in USDC.
