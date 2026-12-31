// The panels around the world: unit frame, party, target, boss, log, chat, sheet, codex and journal.
import { rich } from "./text.js";

const $ = (id) => document.getElementById(id);
const CHANNELS = { party: ["Party", "#6fa8dc"], zone: ["Zone", "#d9b382"], story: ["Story", "#e6c25a"] };
const BANNERS = { engaged: "#ffd94d", victory: "#ffe659", defeated: "#ff594d", dungeon: "#b380ff", fled: "#bfd9ff", warning: "#ff594d" };
const RARITY = ["#d1d1d1", "#40c740", "#408cf2", "#ad52f2"];
const TABS = ["Bestiary", "Items", "Zones"];
const css = ([r, g, b]) => `rgb(${r * 255} ${g * 255} ${b * 255})`;

const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
const fill = (el, share) => { el.style.transform = `scaleX(${Math.min(1, Math.max(0, share))})`; };

export class Hud {
  constructor(data, view) {
    this.data = data;
    this.view = view;
    this.tab = 0;
    this.picked = null;
    this.buttons = [...document.querySelectorAll("[data-panel]")];
    for (const b of this.buttons) b.onclick = () => this.toggle(b.dataset.panel);
    TABS.forEach((_, i) => {
      const b = document.createElement("button");
      b.onclick = () => {
        this.tab = i;
        this.picked = null;
        this.codex();
      };
      $("tabs").append(b);
    });
  }

  start(world) {
    this.world = world;
    for (const id of ["log", "chat", "party", "abilities", "gear"]) $(id).replaceChildren();
    for (const id of ["banner", "recap"]) $(id).getAnimations().forEach((a) => a.cancel());
    this.partyKey = this.abilityKey = this.lost = null;
    this.picked = null;
    $("target").hidden = $("boss").hidden = true;
    this.show(null);
  }

  toggle(panel) { this.show($(panel).hidden ? panel : null); }

  show(panel) {
    for (const id of ["sheet", "codex", "journal"]) $(id).hidden = id !== panel;
    for (const b of this.buttons) b.setAttribute("aria-pressed", b.dataset.panel === panel);
    this.open = panel;
    this.refresh();
  }

  refresh() {
    if (this.open === "sheet") $("sheet").replaceChildren(rich(this.world.sheet()));
    if (this.open === "journal") $("journal").replaceChildren(rich(this.world.journal()));
    if (this.open === "codex") this.codex();
  }

  codex() {
    TABS.forEach((name, i) => {
      const [known, total] = this.world.codex(i), b = $("tabs").children[i];
      text(b, `${name} ${known}/${total}`);
      b.setAttribute("aria-pressed", i === this.tab);
    });
    const [, , rows] = this.world.codex(this.tab);
    this.picked ??= rows[0][0];
    const keep = $("entries").scrollTop;
    $("entries").replaceChildren(...rows.map(([id, name]) => {
      const b = document.createElement("button");
      b.textContent = name;
      b.setAttribute("aria-pressed", id === this.picked);
      b.onclick = () => {
        this.picked = id;
        this.codex();
      };
      return b;
    }));
    $("entries").scrollTop = keep;
    $("detail").replaceChildren(rich(this.world.codexEntry(this.tab, this.picked)));
    const known = rows.find(([id]) => id === this.picked)[1] !== "???";
    $("portrait").hidden = !known || this.tab === 2;
    if (known) this.view.portrait($("portrait"), { [["enemy", "item"][this.tab]]: this.picked });
  }

  react(frame) {
    for (const [kind, ...v] of frame.ev) {
      if (kind === "log") this.line($("log"), v[0], 100);
      else if (kind === "chat") this.say(...v);
      else if (kind === "gear") this.gear(v);
      else if (kind === "banner") this.banner(...v);
      else if (kind === "recap") this.recap(v[0]);
      else if (kind === "codex" && this.open === "codex") this.codex();
    }
  }

  line(box, content, limit) {
    const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 30;
    const el = document.createElement("div");
    el.append(content);
    box.append(el);
    while (box.children.length > limit) box.firstChild.remove();
    if (atEnd) box.scrollTop = box.scrollHeight;
  }

  say(channel, speaker, words) {
    const [label, color] = CHANNELS[channel];
    const tag = document.createElement("span"), name = document.createElement("b"), all = document.createDocumentFragment();
    tag.textContent = `[${label}] `;
    tag.style.color = color;
    name.textContent = speaker;
    all.append(tag, name, `: ${words}`);
    this.line($("chat"), all, 60);
  }

  gear(slots) {
    $("gear").replaceChildren(...slots.map(([id, tip]) => {
      const item = this.data.items[id], el = document.createElement(item ? "img" : "span");
      el.title = tip;
      if (item) {
        el.src = `assets/icons/${item.icon}`;
        el.alt = tip;
        el.style.borderColor = RARITY[item.rarity];
      }
      return el;
    }));
  }

  fadeOut(el, hold, fade = 600) {
    el.getAnimations().forEach((a) => a.cancel());
    el.animate([{ opacity: 1 }, { opacity: 1, offset: hold / (hold + fade) }, { opacity: 0 }], hold + fade);
  }

  banner(words, style) {
    text($("banner"), words);
    $("banner").style.color = BANNERS[style];
    this.fadeOut($("banner"), style === "warning" ? 900 : 1600);
  }

  recap(card) {
    $("recap").replaceChildren(rich(card));
    this.fadeOut($("recap"), 2500);
  }

  draw({ hud, a: allies }, now) {
    const job = this.data.jobs[hud.job];
    fill($("hp"), hud.hp / hud.maxHp);
    text($("hpText"), `${hud.hp} / ${hud.maxHp}`);
    text($("who"), `${hud.name} ${hud.title} - Lv ${hud.level} ${job.name}`);
    fill($("xp"), hud.xpNeed ? hud.xp / hud.xpNeed : 1);
    text($("xpText"), hud.xpNeed ? `XP ${hud.xp} / ${hud.xpNeed}` : "XP MAX");
    fill($("res"), hud.res / hud.maxRes);
    $("res").style.background = css(job.color);
    text($("resText"), `${hud.resName} ${Math.floor(hud.res)} / ${hud.maxRes}`);
    text($("gold"), `Gold: ${hud.gold}`);
    text($("doing"), hud.doing);
    text($("quest"), `${hud.quest ? `Quest: ${hud.quest}` : "Quest: None active"}`);
    this.party(hud.party, allies);
    this.abilities(hud);
    this.target(hud, now);
    $("boss").hidden = !hud.boss;
    if (hud.boss) {
      const [, name, hp, max] = hud.boss;
      fill($("bossHp"), hp / max);
      text($("bossName"), name);
      text($("bossText"), `${hp} / ${max}`);
    }
    if (this.open && now - (this.refreshed ?? 0) > 500 && this.open !== "codex") {
      this.refreshed = now;
      this.refresh();
    }
  }

  party(members, allies) {
    if (this.partyKey !== members.join()) {
      this.partyKey = members.join();
      $("party").innerHTML = members.map(() => '<div class="wood"><b></b><div class="bar hp"><i></i><span></span></div></div>').join("");
    }
    members.forEach((m, i) => {
      const [, , , , dead, name, level, hp, max] = allies[m], row = $("party").children[i];
      row.classList.toggle("down", !!dead);
      text(row.querySelector("b"), `${name}  Lv ${level}`);
      fill(row.querySelector("i"), hp / max);
      text(row.querySelector("span"), dead ? "Down" : `${hp} / ${max}`);
    });
  }

  abilities({ abilities, job }) {
    if (this.abilityKey !== job) {
      this.abilityKey = job;
      $("abilities").replaceChildren(...abilities.map(([id, name]) => {
        const box = document.createElement("div"), icon = this.data.abilities[id];
        const face = document.createElement(icon ? "img" : "span");
        if (icon) {
          face.src = `assets/icons/${icon}`;
          face.alt = name;
        } else face.textContent = name;
        box.title = name;
        box.append(face, document.createElement("i"));
        return box;
      }));
    }
    abilities.forEach(([, , left, ready], i) => {
      const box = $("abilities").children[i];
      box.classList.toggle("off", !ready);
      box.lastChild.style.transform = `scaleY(${left})`;
    });
  }

  target({ target, boss }, now) {
    const box = $("target");
    if (target && !target[6]) {
      const [, name, hp, max, low, high] = target;
      this.lost = null;
      this.lastMax = max;
      box.hidden = false;
      box.classList.remove("lost");
      text($("targetName"), name);
      fill($("targetHp"), hp / max);
      text($("targetText"), `${hp} / ${max}`);
      text($("targetDamage"), `${low} - ${high} damage`);
    } else if (boss) {
      box.hidden = true;
    } else if (!box.hidden) {
      // Stays briefly after a kill so quick fights can be read.
      this.lost ??= now;
      box.classList.add("lost");
      fill($("targetHp"), 0);
      text($("targetText"), `0 / ${this.lastMax}`);
      if (now - this.lost > 800) box.hidden = true;
    }
  }
}
