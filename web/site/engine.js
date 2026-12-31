// Loads the Blood game (game.wasm) and wraps its exports. Used by the page and by tools/simulate.mjs.
export async function loadGame(bytes) {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const x = instance.exports;
  x.__wasm_call_ctors?.();
  const decoder = new TextDecoder();
  let buffer = 0, capacity = 0;

  function text(world, length) {
    if (length > capacity) {
      if (buffer) x.blood_free(buffer, capacity);
      capacity = Math.max(length * 2, 16384);
      buffer = x.blood_alloc(capacity, 16);
    }
    const n = x.aw_read(world, buffer, length);
    return decoder.decode(new Uint8Array(x.memory.buffer, buffer, n));
  }

  function wrap(world) {
    return {
      frame: (steps, dt) => JSON.parse(text(world, x.aw_frame(world, steps, dt))),
      sheet: () => text(world, x.aw_panel(world, 0, 0, 0)),
      journal: () => text(world, x.aw_panel(world, 1, 0, 0)),
      codex: (tab) => JSON.parse(text(world, x.aw_panel(world, 2, tab, 0))),
      codexEntry: (tab, id) => text(world, x.aw_panel(world, 3, tab, id)),
      save: () => text(world, x.aw_panel(world, 4, 0, 0)),
      close: () => x.aw_drop(world),
    };
  }

  return {
    create(seed, job, mood = 99) {
      const world = x.aw_new(seed, job, mood);
      if (!world) throw new Error("the game could not start");
      return wrap(world);
    },
    /** The world in a save, or null when the save can't be used. */
    load(save) {
      const bytes = new TextEncoder().encode(save);
      const at = x.blood_alloc(bytes.length || 1, 16);
      new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
      const world = x.aw_load(at, bytes.length);
      x.blood_free(at, bytes.length || 1);
      return world ? wrap(world) : null;
    },
  };
}
