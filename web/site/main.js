// Starts the game and runs it: the rules live in game.wasm (web/game, written in Blood).
import { loadGame } from "./engine.js";
import { View, imagePaths, loadImages } from "./view.js";
import { Hud } from "./hud.js";
import { Sound } from "./audio.js";

const STEP = 1 / 60;
const SAVE = "ai-world-spectator.save";
const SAVE_EVERY = 10000;
// Marks this tab's saves, so other tabs notice even when the world in them is the same.
const TAB = Math.random().toString(36).slice(2);
const ROLES = { tank: "Tank", healer: "Healer", melee: "Melee DPS", magic: "Magic DPS" };
const $ = (id) => document.getElementById(id);
const fetched = async (path) => {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path} did not load (${r.status})`);
  return r;
};

function notice(words) {
  $("trouble").hidden = false;
  $("trouble").textContent = words;
}

function trouble(error) {
  console.error(error);
  notice(`The game stopped: ${error.message}. Reload the page to go on from the last save.`);
}

function stored() {
  try {
    return JSON.parse(localStorage.getItem(SAVE));
  } catch {
    return null;
  }
}

async function main() {
  const [data, bytes] = await Promise.all([fetched("data.json").then((r) => r.json()), fetched("game.wasm").then((r) => r.arrayBuffer())]);
  const [game, images] = await Promise.all([loadGame(bytes), loadImages(imagePaths(data))]);
  const view = new View($("world"), data, images), hud = new Hud(data, view), sound = new Sound();
  let world = null, frame = null, speed = 1, owed = 0, last = 0, slowUntil = 0, saved = 0;

  function setSpeed(value) {
    speed = value;
    for (const b of document.querySelectorAll("[data-speed]")) b.setAttribute("aria-pressed", +b.dataset.speed === value);
  }

  function save() {
    if (!world) return;
    saved = performance.now();
    const { name, title, level, job, zone } = frame.hud;
    try {
      localStorage.setItem(SAVE, JSON.stringify({ tab: TAB, who: `${name} ${title}`, what: `Level ${level} ${data.jobs[job].name} in ${zone}`, world: world.save() }));
    } catch (e) {
      console.warn("the game could not be saved:", e);
    }
  }

  function choose() {
    const old = stored();
    $("continue").hidden = $("notice").hidden = !old;
    if (old) {
      $("continue").children[0].textContent = `Continue as ${old.who}`;
      $("continue").children[1].textContent = old.what;
      $("notice").textContent = "Or start over with a new job. This replaces your saved hero.";
    }
    $("ui").hidden = true;
    $("select").hidden = false;
    (old ? $("continue") : $("cards").firstChild).focus();
  }

  function resume() {
    const old = stored(), back = old && game.load(old.world);
    if (back) return begin(back);
    $("continue").hidden = true;
    $("notice").textContent = "That save can't be opened by this version of the game. Pick a job to start a new hero.";
  }

  function begin(next) {
    world = next;
    $("select").hidden = true;
    $("ui").hidden = false;
    view.reset();
    hud.start(world);
    owed = slowUntil = 0;
    setSpeed(1);
    show(world.frame(0, STEP));
    save();
    sound.start().catch((e) => console.warn("sound is unavailable:", e));
  }

  function show(next) {
    frame = next;
    view.react(frame);
    hud.react(frame);
    for (const [kind, name] of frame.ev) {
      if (kind === "hit" || kind === "heal") sound.play(kind);
      else if (kind === "sfx") sound.play(name);
      else if (kind === "slow" && speed > 0) slowUntil = performance.now() + 600;
    }
    sound.ambience(frame.hud.crypt);
  }

  function tick(now) {
    // A hidden tab stops ticking, so a long gap is a pause, not lost time.
    const real = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (world) {
      const slow = speed > 0 && now < slowUntil, moving = real * (slow ? 0.25 : speed), step = slow ? STEP / 4 : STEP;
      owed += moving;
      const steps = Math.floor(owed / step);
      owed -= steps * step;
      if (steps > 0) show(world.frame(steps, step));
      view.draw(frame, real, moving);
      hud.draw(frame, now);
      if (now - saved > SAVE_EVERY) save();
    }
    requestAnimationFrame((t) => {
      try {
        tick(t);
      } catch (error) {
        world = null;
        trouble(error);
      }
    });
  }

  function card(name, role, blurb, job) {
    const b = document.createElement("button");
    if (job < data.jobs.length) {
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      c.getContext("2d").drawImage(view.tinted("assets/sprites/character/idle.png", data.jobs[job].tint), 0, 128, 64, 64, 0, 0, 64, 64);
      b.append(c);
    }
    for (const [tag, words] of [["b", name], ["small", role], ["span", blurb]]) {
      const el = document.createElement(tag);
      el.textContent = words;
      b.append(el);
    }
    b.onclick = () => begin(game.create(crypto.getRandomValues(new Uint32Array(1))[0], job));
    return b;
  }

  $("cards").append(...data.jobs.map((j, i) => card(j.name, ROLES[j.role], j.blurb, i)), card("Random", "Any job", "Let fate decide.", data.jobs.length));
  $("continue").onclick = resume;
  choose();

  for (const b of document.querySelectorAll("[data-speed]")) b.onclick = () => setSpeed(+b.dataset.speed);
  $("recenter").onclick = () => view.recenter();
  $("director").onclick = (e) => { e.target.textContent = `Director: ${view.toggleDirector() ? "On" : "Off"}`; };
  $("sound").onclick = (e) => { e.target.textContent = `Sound: ${sound.toggle() ? "On" : "Off"}`; };

  // Two clicks, so a misclick cannot end the run.
  let sure = 0;
  $("restart").onclick = (e) => {
    const done = () => {
      clearTimeout(sure);
      sure = 0;
      e.target.textContent = "New Character";
    };
    if (!sure) {
      e.target.textContent = "Sure? Click again";
      sure = setTimeout(done, 3000);
      return;
    }
    done();
    save();
    world.close();
    world = null;
    choose();
  };

  addEventListener("keydown", (e) => {
    if (!world || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const panel = { c: "sheet", b: "codex", j: "journal" }[e.key.toLowerCase()];
    if (panel) hud.toggle(panel);
    else if (e.key === "Escape") hud.show(null);
  });

  addEventListener("pagehide", save);
  document.addEventListener("visibilitychange", () => { if (document.hidden) save(); });
  // Two tabs would overwrite each other's hero, so the newest one keeps playing.
  addEventListener("storage", (e) => {
    if (e.key !== SAVE || !world) return;
    world.close();
    world = null;
    notice("The game is open in another tab. Reload this page to play here instead.");
  });

  // For automated checks of the running page.
  globalThis.spectator = { get frame() { return frame; }, get world() { return world; }, view, show };
  requestAnimationFrame((t) => {
    last = t;
    tick(t);
  });
}

main().catch(trouble);
