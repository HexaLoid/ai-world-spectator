# AI World Spectator in the browser

The same game as the Godot project, with its rules and simulation written in
[Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly.

- `game/`: the Blood package. `rules.blood` holds the pure rules, `world.blood`, `hero.blood` and
  `others.blood` the simulation, `text.blood` the panels, `save.blood` saving and loading, `root.blood` the calls the page makes, and
  `*_tests.blood` the tests. `tables.blood` is generated.
- `site/`: the page. JavaScript only draws, plays sound and handles input. Serve this folder with any
  web server; it needs nothing else.
- `tools/`: `build.sh` rebuilds everything, `gen_tables.py` turns the Godot tables and scenes into
  `tables.blood` and `data.json`, `simulate.mjs` plays unattended and prints balance figures.

Every change to `site/` on `main` is published to https://hexaloid.github.io/ai-world-spectator/ by
`.github/workflows/pages.yml`.

Play it locally:

    python3 -m http.server 8000 --directory web/site

then open http://localhost:8000. After changing a Godot table, a scene or a `.blood` file, run
`web/tools/build.sh` (needs Blood 0.0.28 and Python 3).

Items, enemies, quests, abilities and zones still come from the Godot tables. Changes to Godot *code*
(behavior rather than numbers) have to be made in `game/` as well.

Saves live in the browser's local storage and hold the whole world, so a restored game goes on
exactly as it would have. A save names the items, enemies, quests and so on that it refers to, and
is refused if those lists have changed. When you add to a table, teach `World.load` in `save.blood`
to convert older saves, or players lose their hero.
