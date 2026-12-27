# Broun Power Company

A level-based browser game that teaches complete beginners how a power grid works.

## Play it on your computer
The game is plain JavaScript with no build step. Serve the `game` folder and open it:

    python3 -m http.server 8000 -d game

Then go to http://localhost:8000.

## Updates
Every change to `main` publishes the `game` folder to the website through
`.github/workflows/publish.yml`. The Actions tab shows whether it worked.

## Saving
On the website, progress is kept in the player's own browser. It does not follow
them to another device, and clearing the browser's site data erases it.

## Files
- `game/sim.js` rules, `fast.js` 60 Hz simulation
- `levels.js` cities and hints, `places.js` descriptions
- `lessons.js`, `lessons2.js`, `lessons3.js` mini lessons, `demos.js` demonstrations
- `route.js` line routing, `art.js` drawing, `game.js` screens, controls and saving, `index.html` layout and styles
- `tests/` scripted players and rule checks, run with Node, for example `node tests/rules.js`
