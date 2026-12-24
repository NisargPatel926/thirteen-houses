// Saved games: three slots in the browser's own storage, each one a plain, versioned object. Anything that
// can't be read is reported rather than thrown away, and a save from a newer version is never overwritten.

import { newStory, validStory } from "./story.js";

export const SLOTS = 3;
export const VERSION = 2;
const KEY = (n) => `thirteen-houses.save.${n}`;

// one step per version: MIGRATE[1] turns a version 1 save into version 2, and so on
const MIGRATE = {
  1: (d) => ({ ...d, story: newStory("meet") }), // from before the story: Kael has yet to meet House Mars
};

const NUMBERS = ["x", "z", "level", "xp", "hp", "maxHp", "stamina", "maxStamina", "atk", "def", "spd"];
const sound = (d) =>
  d && typeof d === "object" && d.player && NUMBERS.every((k) => Number.isFinite(d.player[k])) &&
  Number.isInteger(d.player.level) && d.player.level >= 1 && d.player.hp > 0 && d.player.maxHp > 0 &&
  Number.isFinite(d.savedAt) && Number.isFinite(d.seconds) && validStory(d.story);

function browserStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; } // blocked by the browser's settings
}

export class Saves {
  constructor(storage = browserStorage()) {
    this.storage = storage;
  }

  /** { state: "empty" | "ok" | "damaged" | "newer", data? } */
  read(n) {
    let text = null;
    try { text = this.storage?.getItem(KEY(n)) ?? null; } catch { /* no storage: nothing saved */ }
    if (text === null) return { state: "empty" };
    try {
      let d = JSON.parse(text);
      if (d?.version > VERSION) return { state: "newer" };
      while (d.version < VERSION) d = { ...MIGRATE[d.version](d), version: d.version + 1 };
      return d.version === VERSION && sound(d) ? { state: "ok", data: d } : { state: "damaged" };
    } catch {
      return { state: "damaged" };
    }
  }

  list() {
    return Array.from({ length: SLOTS }, (_, n) => this.read(n));
  }

  /** Keep a game in a slot. False if the browser won't store it. */
  write(n, { player, place, seconds, story }, now = Date.now()) {
    try {
      if (!this.storage) return false;
      this.storage.setItem(KEY(n), JSON.stringify({ version: VERSION, savedAt: now, seconds: Math.round(seconds), place, player, story }));
      return true;
    } catch {
      return false;
    }
  }

  remove(n) {
    try { this.storage?.removeItem(KEY(n)); } catch { /* nothing to remove */ }
  }

  /** The slot played last, or -1. */
  latest() {
    let best = -1, at = -Infinity;
    this.list().forEach((s, n) => { if (s.state === "ok" && s.data.savedAt > at) { at = s.data.savedAt; best = n; } });
    return best;
  }

  /** The first slot free for a new game, or -1. */
  free() {
    return this.list().findIndex((s) => s.state === "empty");
  }
}
