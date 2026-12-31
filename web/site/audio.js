// Sound effects, plus outdoor and dungeon ambience that fade into each other.
const EFFECTS = { hit: -6, heal: -4, levelup: -2, quest_accept: -3, quest_complete: -3 };
const gain = (db) => 10 ** (db / 20);

export class Sound {
  on = true;
  buffers = {};
  playing = {};
  dungeon = false;

  // Browsers only allow sound after a click, so this runs when a job is picked.
  async start() {
    if (this.context) return void this.context.resume();
    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.master.gain.value = this.on ? 1 : 0;
    this.master.connect(this.context.destination);
    const load = async (name) => {
      const file = await fetch(`assets/audio/${name}.wav`);
      this.buffers[name] = await this.context.decodeAudioData(await file.arrayBuffer());
    };
    await Promise.all([...Object.keys(EFFECTS).map((n) => load(`sfx_${n}`)), load("ambient_outdoor"), load("ambient_dungeon")]);
    this.beds = ["ambient_outdoor", "ambient_dungeon"].map((name) => {
      const level = this.context.createGain();
      level.gain.value = 0;
      this.source(name, level, true);
      return level;
    });
    this.fade();
  }

  source(name, level, loop = false) {
    const s = this.context.createBufferSource();
    s.buffer = this.buffers[name];
    s.loop = loop;
    s.connect(level).connect(this.master);
    s.start();
    return s;
  }

  play(name) {
    if (!this.on || !this.buffers[`sfx_${name}`]) return;
    this.playing[name]?.stop();
    const level = this.context.createGain();
    level.gain.value = gain(EFFECTS[name]);
    this.playing[name] = this.source(`sfx_${name}`, level);
  }

  ambience(dungeon) {
    if (dungeon === this.dungeon) return;
    this.dungeon = dungeon;
    this.fade();
  }

  fade() {
    this.beds?.forEach((bed, i) => bed.gain.setTargetAtTime((i === 1) === this.dungeon ? gain(-8) : 0, this.context.currentTime, 0.6));
  }

  toggle() {
    this.on = !this.on;
    if (this.master) this.master.gain.value = this.on ? 1 : 0;
    return this.on;
  }
}
