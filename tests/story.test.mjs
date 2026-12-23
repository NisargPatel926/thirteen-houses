import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { CAST, COMPANIONS, DOORS, GIFTS, IDLE, SCENES } from "../src/story/opening.js";
import { doorScene, finish, goal, history, HUNT, newStory, STAGES, validStory, won } from "../src/game/story.js";
import { HOUSES } from "../src/config.js";

function checkScene(name, scene) {
  assert.ok(scene.length, name);
  for (const line of scene) {
    if (Array.isArray(line)) {
      const [who, text] = line;
      assert.ok(who === "-" || who in CAST || (who.startsWith("door:") && HOUSES.some((h) => h.id === who.slice(5))), `${name}: who is ${who}?`);
      assert.ok(typeof text === "string" && text.length > 0 && text.length < 240, `${name}: "${text}"`);
    } else {
      assert.ok(line.choose.length >= 2 && line.choose.length <= 4, name);
      for (const c of line.choose) {
        assert.ok(c.say, name);
        for (const id of Object.keys(c.trust ?? {})) assert.ok(COMPANIONS.includes(id), `${name}: trust ${id}`);
        if (c.gift) assert.ok(c.gift in GIFTS, `${name}: gift ${c.gift}`);
        checkScene(name, c.then);
      }
    }
  }
}

test("every scene is complete, and every speaker has a face", () => {
  for (const [name, scene] of Object.entries(SCENES)) checkScene(name, scene);
  for (const h of HOUSES) checkScene("door " + h.id, doorScene(newStory(), h.id));
  for (const c of COMPANIONS) assert.ok(SCENES[c] && IDLE[c].length === 2, c);
  for (const c of Object.values(CAST)) assert.ok(existsSync(new URL(`../public/models/portraits/${c.portrait}.webp`, import.meta.url)), c.portrait);
  assert.deepEqual(Object.keys(DOORS).sort(), HOUSES.filter((h) => !h.player).map((h) => h.id).sort());
});

test("the opening plays through from the doors to the feast", () => {
  const s = newStory(), seen = new Set();
  const mark = () => { seen.add(s.stage); assert.ok(validStory(s), s.stage); assert.ok(s.stage === "free" || goal(s), s.stage); history(s); };
  mark();
  for (const d of ["pluto", "venus", "juno"]) { finish(s, "door:" + d, [{ gift: DOORS[d][1][1] }]); mark(); }
  assert.deepEqual([s.stage, s.gifts.length], ["passage", 3]);
  finish(s, "passage"); mark();
  for (const c of COMPANIONS) { finish(s, c, [{ trust: { [c]: 1 } }]); mark(); }
  finish(s, "council", [{ trust: { ione: 1, oswin: 1 } }]); mark();
  assert.equal(s.trust.ione, 2);
  won(s, 2); mark();
  assert.equal(s.stage, "hunt");
  won(s, 3); mark();
  assert.deepEqual([s.stage, s.hunted], ["feast", HUNT]);
  assert.deepEqual([finish(s, "feast").heal, s.stage], [true, "free"]); mark();
  assert.deepEqual([...seen].sort(), [...STAGES].sort());
});

test("nothing counts twice or out of turn", () => {
  const s = newStory();
  finish(s, "door:juno"); finish(s, "door:juno"); finish(s, "door:mars"); finish(s, "tullia"); finish(s, "feast"); won(s, 3);
  assert.deepEqual([s.stage, s.answered, s.met, s.hunted], ["doors", ["juno"], [], 0]);
  const m = newStory("meet");
  for (let k = 0; k < 9; k++) finish(m, "oswin", [{ trust: { oswin: 1 } }]);
  assert.deepEqual([m.met, m.trust.oswin], [["oswin"], 5]);
});
