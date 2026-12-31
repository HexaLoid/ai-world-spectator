// Plays the browser game unattended with the "steady" trait and prints one line per run, to compare with tests/sim.
//   node web/tools/simulate.mjs MINUTES RUNS_PER_JOB [JOB_INDEXES, e.g. 0,6]
import { readFileSync } from "node:fs";
import { loadGame } from "../site/engine.js";

const [minutes = 45, runs = 4, list = "0,1,2,3,4,5,6"] = process.argv.slice(2);
const at = (name) => new URL(`../site/${name}`, import.meta.url);
const { jobs } = JSON.parse(readFileSync(at("data.json")));
const game = await loadGame(readFileSync(at("game.wasm")));
const median = (v) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)];
const all = [];
for (const job of list.split(",").map(Number)) {
  for (let seed = 1; seed <= +runs; seed++) {
    const w = game.create(seed * 97 + job, job, 0);
    const reached = {}, kills = [];
    let f;
    for (let s = 0; s < minutes * 60; s += 2) {
      f = w.frame(120, 1 / 60);
      for (const [kind, line] of f.ev) if (kind === "log" && line.startsWith("Defeated ")) kills.push(line);
      if (f.hud.job === job) reached[f.hud.level] ??= s / 60;
    }
    const sheet = w.sheet(), journal = w.journal();
    const count = (re) => (journal.match(re) ?? []).length;
    const r = {
      L5: reached[5] ?? NaN, L10: reached[10] ?? NaN, deaths: +sheet.match(/Deaths: (\d+)/)[1],
      quests: count(/Completed /g), bosses: kills.filter((k) => `${journal}\n`.includes(`${k}\n`)).length, changes: count(/Took up /g),
      cleared: count(/Cleared the Hollowed/g), fell: count(/Fell in the/g), kills: +sheet.match(/Kills: (\d+)/)[1],
    };
    all.push(r);
    console.log((jobs[job].name ?? jobs[job].id).padEnd(11), `s${seed}`, Object.entries(r).map(([k, v]) => `${k} ${Number.isInteger(v) ? v : v.toFixed(1)}`).join("  "));
    w.close();
  }
}
console.log("\nmedian (runs that got there):");
for (const k of Object.keys(all[0])) {
  const v = all.map((r) => r[k]).filter((n) => !Number.isNaN(n));
  console.log(`  ${k.padEnd(8)} ${v.length ? median(v).toFixed(1) : "-"}  mean ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)}  (${v.length}/${all.length})`);
}
