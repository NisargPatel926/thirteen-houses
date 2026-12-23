// The rules of the story so far: which stage it is at, what Kael is being asked to do, and what moves it on.
// A plain object holds everything (it goes into the save as it is), and nothing here knows about graphics.

import { COMPANIONS, DOORS, DOORS_TO_ANSWER, GIFTS, SCENES } from "../story/opening.js";

export const STAGES = ["doors", "passage", "meet", "council", "hunt", "feast", "free"];
export const HUNT = 3; // beasts to bring back
const TRUST_MAX = 5;

export const newStory = (stage = "doors") => ({
  stage,
  answered: [], // doors spoken to, in order
  gifts: [], // what they gave
  met: [], // companions met
  hunted: 0,
  trust: Object.fromEntries(COMPANIONS.map((c) => [c, 0])),
});

const list = (a, ok) => Array.isArray(a) && a.every(ok) && new Set(a).size === a.length;
export const validStory = (s) =>
  !!s && STAGES.includes(s.stage) && list(s.answered, (d) => d in DOORS) && Array.isArray(s.gifts) && s.gifts.every((g) => g in GIFTS) &&
  list(s.met, (c) => COMPANIONS.includes(c)) && Number.isInteger(s.hunted) && s.hunted >= 0 &&
  !!s.trust && COMPANIONS.every((c) => Number.isInteger(s.trust[c]) && s.trust[c] >= 0 && s.trust[c] <= TRUST_MAX);

/** What to do now: { title, text, done, of }. */
export function goal(s) {
  switch (s.stage) {
    case "doors": return { title: "The Thirteen Doors", text: "Walk up to a door and answer it", done: s.answered.length, of: DOORS_TO_ANSWER };
    case "passage": return { title: "The Thirteen Doors", text: "Walk through the open door" };
    case "meet": return { title: "House Mars", text: "Meet the people of the castle", done: s.met.length, of: COMPANIONS.length };
    case "council": return { title: "House Mars", text: "Join the others in the throne room" };
    case "hunt": return s.hunted < HUNT ? { title: "Four Days of Grain", text: "Hunt beasts in the tall grass", done: s.hunted, of: HUNT } : null;
    case "feast": return { title: "Four Days of Grain", text: "Take the meat to Oswin in the feast hall" };
    default: return null;
  }
}

/** The story so far, one line per finished part. */
export function history(s) {
  const at = STAGES.indexOf(s.stage), out = [];
  if (at >= 2 && s.answered.length) out.push("Three doors heard you out. A fourth, which had asked nothing, let you in.");
  if (at >= 3) out.push("You met the five people of House Mars.");
  if (at >= 4) out.push("The house has four days of grain and no captain. You offered to hunt.");
  if (at >= 6) out.push("You brought back enough to last the week. The captaincy will be settled at first light.");
  return out;
}

/** The scene for speaking to a door, or what it says when it has nothing left to ask. */
export function doorScene(s, id) {
  const who = "door:" + id;
  if (id === "mars") return [["-", "The door with the wolf on it says nothing at all."]];
  if (s.stage !== "doors") return [["-", "The door has gone quiet."]];
  if (s.answered.includes(id)) return [[who, "You've had your question."]];
  const [ask, ...answers] = DOORS[id];
  return [[who, ask], { choose: answers.map(([say, gift, reply]) => ({ say, gift, then: [[who, reply]] })) }];
}

/**
 * A scene has ended: `name` is a key of SCENES or "door:<id>", `effects` what Kael chose along the way.
 * Changes s and returns what else should happen: { gifts, heal, xp, play (another scene) }.
 */
export function finish(s, name, effects = []) {
  const out = { gifts: [], heal: false, xp: 0, play: null };
  for (const e of effects) {
    for (const [c, n] of Object.entries(e.trust ?? {})) s.trust[c] = Math.min(TRUST_MAX, s.trust[c] + n);
    if (e.gift) { s.gifts.push(e.gift); out.gifts.push(e.gift); }
  }
  const door = name.startsWith("door:") && name.slice(5);
  if (door && door in DOORS && s.stage === "doors" && !s.answered.includes(door)) {
    s.answered.push(door);
    if (s.answered.length >= DOORS_TO_ANSWER) { s.stage = "passage"; out.play = "opens"; }
  } else if (name === "passage" && s.stage === "passage") s.stage = "meet";
  else if (COMPANIONS.includes(name) && s.stage === "meet" && !s.met.includes(name)) {
    s.met.push(name);
    if (s.met.length === COMPANIONS.length) s.stage = "council";
  } else if (name === "council" && s.stage === "council") s.stage = "hunt";
  else if (name === "feast" && s.stage === "feast") { s.stage = "free"; out.heal = true; out.xp = 30; }
  return out;
}

/** Beasts beaten in a fight. */
export function won(s, beasts) {
  if (s.stage !== "hunt") return;
  s.hunted = Math.min(HUNT, s.hunted + beasts);
  if (s.hunted >= HUNT) s.stage = "feast";
}

export { SCENES };
