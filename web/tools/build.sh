#!/usr/bin/env bash
# Builds the browser game: regenerates the tables from the Godot project, tests the rules,
# compiles them to WebAssembly and copies the art and sound the page uses into web/site.
set -euo pipefail
cd "$(dirname "$0")/../.."
python3 web/tools/gen_tables.py
(cd web/game && blood check && blood test && blood build aw.root --target wasm32-unknown-unknown --emit cdylib -o ../site/game.wasm)
rm -rf web/site/assets
mkdir -p web/site/assets
cp -r assets/sprites assets/icons assets/tiles assets/audio assets/CREDITS.txt web/site/assets/
find web/site/assets \( -name '*.import' -o -name '*.tres' -o -name '*.gd' -o -name '*.uid' \) -delete
