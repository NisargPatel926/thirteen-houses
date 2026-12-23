import test from "node:test";
import assert from "node:assert/strict";
import { Saves, VERSION } from "../src/game/save.js";
import { newStory } from "../src/game/story.js";

const memory = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};
const player = { x: 240, z: 60, level: 3, xp: 12, hp: 80, maxHp: 124, stamina: 90, maxStamina: 116, atk: 16, def: 6, spd: 10 };
const story = newStory();
const game = { player, place: "House Mars", seconds: 90.4, story };

test("a game comes back as it was saved", () => {
  const s = new Saves(memory());
  assert.equal(s.write(1, game, 5), true);
  assert.deepEqual(s.read(1), { state: "ok", data: { version: VERSION, savedAt: 5, seconds: 90, place: "House Mars", player, story } });
  assert.equal(s.read(0).state, "empty");
});

test("latest and free slots", () => {
  const s = new Saves(memory());
  assert.equal(s.latest(), -1);
  assert.equal(s.free(), 0);
  s.write(0, game, 10); s.write(2, game, 30); s.write(1, game, 20);
  assert.equal(s.latest(), 2);
  assert.equal(s.free(), -1);
  s.remove(1);
  assert.equal(s.free(), 1);
});

test("damaged and newer saves are told apart and never counted as free", () => {
  const s = new Saves(memory({
    "thirteen-houses.save.0": "{oops",
    "thirteen-houses.save.1": JSON.stringify({ version: VERSION + 1 }),
    "thirteen-houses.save.2": JSON.stringify({ version: VERSION, savedAt: 1, seconds: 1, story, player: { ...player, hp: null } }),
  }));
  assert.deepEqual(s.list().map((x) => x.state), ["damaged", "newer", "damaged"]);
  assert.equal(s.latest(), -1);
  assert.equal(s.free(), -1);
});

test("a browser without storage, or with it full, still plays", () => {
  assert.equal(new Saves(null).write(0, game), false);
  assert.equal(new Saves(null).free(), 0);
  const full = { ...memory(), setItem() { throw new Error("quota"); } };
  assert.equal(new Saves(full).write(0, game), false);
});

test("a save from before the story is brought up to date", () => {
  const old = { version: 1, savedAt: 7, seconds: 60, place: "House Juno", player };
  const s = new Saves(memory({ "thirteen-houses.save.0": JSON.stringify(old) })).read(0);
  assert.equal(s.state, "ok");
  assert.equal(s.data.version, VERSION);
  assert.equal(s.data.story.stage, "meet");
  assert.deepEqual(s.data.player, player);
});

test("a save with a broken story is damaged", () => {
  for (const bad of [undefined, { ...story, stage: "nowhere" }, { ...story, met: ["nobody"] }, { ...story, trust: {} }])
    assert.equal(new Saves(memory({ "thirteen-houses.save.0": JSON.stringify({ version: VERSION, savedAt: 1, seconds: 1, player, story: bad }) })).read(0).state, "damaged");
});
