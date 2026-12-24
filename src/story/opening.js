// The opening of the campaign, as data: who is in it, what the thirteen doors ask, and what people say.
//
// A scene is a list of lines, [speaker, text], played in order. A line can instead be a choice,
// { choose: [{ say, then: [lines], trust: { id: n }, gift }] }: Kael says one, its `then` plays, and the scene
// carries on. "-" is the narrator. Nothing here can dead-end; tests/story.test.mjs checks the rest.

export const CAST = {
  kael: { name: "Kael", portrait: "kael" },
  doorkeeper: { name: "The Doorkeeper", portrait: "doorkeeper", kind: "noble", color: "#6f6a62", dark: "#3a3632" },
  tullia: { name: "Tullia Voss", portrait: "tullia", kind: "tullia", role: "Siege engineer" },
  oswin: { name: "Oswin Pell", portrait: "oswin", kind: "oswin", role: "Cook and keeper of the ledger" },
  decimus: { name: "Decimus Rook", portrait: "decimus", kind: "decimus", role: "Duellist" },
  ione: { name: "Ione Marsh", portrait: "ione", kind: "ione", role: "Medic" },
  sabra: { name: "Sabra Quill", portrait: "sabra", kind: "sabra", role: "Night scout" },
};
export const COMPANIONS = ["tullia", "oswin", "decimus", "ione", "sabra"];

/** What an answer at a door can give. `add` goes onto Kael's strength for good. */
export const GIFTS = {
  might: { name: "Might", note: "Attack +1", add: { atk: 1 } },
  guard: { name: "Guard", note: "Defence +1", add: { def: 1 } },
  pace: { name: "Pace", note: "Speed +1", add: { spd: 1 } },
  heart: { name: "Heart", note: "Health +10", add: { maxHp: 10, hp: 10 } },
  wind: { name: "Wind", note: "Stamina +10", add: { maxStamina: 10, stamina: 10 } },
};

export const DOORS_TO_ANSWER = 3;

// each door: its question, then two answers as [what Kael says, the gift, the door's reply]
export const DOORS = {
  jupiter: ["The storm takes your bridge while you're standing on it. What do you hold on to?",
    ["The rope.", "guard", "Then you'll be there when it passes."],
    ["Whoever is next to me.", "heart", "Then there will be two of you to curse the rain."]],
  minerva: ["You find the answer to somebody else's question. Whose is it now?",
    ["Theirs. I'd run and tell them.", "pace", "Run, then. Answers spoil."],
    ["Mine, until they ask.", "might", "Patience with an edge on it. Hm."]],
  mercury: ["The long road is safe. The short road is lying to you. Which do you take?",
    ["The short one. I'd like to catch it lying.", "pace", "It will be so pleased to have company."],
    ["The long one. I'll get there.", "wind", "Yes. I rather think you will."]],
  juno: ["You swore an oath to a fool. Do you keep it?",
    ["Yes. I'm the one who swore.", "guard", "So few people notice that part."],
    ["Yes, and it's the last one that fool gets.", "might", "Kept, and learned from. Good."]],
  ceres: ["One loaf. Four strangers. You have the knife.",
    ["Five pieces. I'm hungry too.", "heart", "Honest arithmetic. Eat."],
    ["Four pieces. I ate yesterday.", "wind", "You'll go a long way on yesterday."]],
  diana: ["The deer has seen you. Now what?",
    ["I stand still until it forgets me.", "wind", "Everything forgets. Few can wait for it."],
    ["I run. So will it.", "pace", "Then may the ground be kind to one of you."]],
  bacchus: ["The whole table is laughing and you missed the joke.",
    ["I laugh. It was clearly a good one.", "heart", "Oh, you'll be welcome everywhere."],
    ["I ask. It might have been about me.", "might", "It was. They like you better now."]],
  vulcan: ["It broke. You made it. Speak.",
    ["Show me the pieces.", "guard", "Good. The pieces always know."],
    ["Hand me the hammer.", "might", "Ha! Mind your thumb."]],
  apollo: ["Would you sooner be good, or be seen to be good?",
    ["Good. Nobody was looking anyway.", "heart", "I was. It was lovely."],
    ["Seen. It brings more hands to help.", "pace", "And they'll come running. Clever."]],
  neptune: ["The river wants your bridge.",
    ["It can have it. I'll build another.", "wind", "And another. And another. Yes."],
    ["It can want.", "guard", "It has been wanting for a very long time."]],
  pluto: ["What do you leave behind you?",
    ["Something that still holds weight.", "might", "Then someone will cross it, and never know your name."],
    ["As little as I can.", "pace", "A light traveller. I see so few."]],
  venus: ["Somebody gives you a gift that is much too large. What do you say?",
    ["Thank you. What do you want for it?", "guard", "What a cold little question. What a useful one."],
    ["Thank you.", "heart", "How sweet. I'll remember that you said that."]],
};

export const SCENES = {
  arrive: [
    ["-", "Every thirteen years, each town on Mars draws one name and sends it to the canyon. The house that wins the Proving decides where the rain will fall."],
    ["-", "Ostia Sicca has not seen rain in twenty-six years. This time its lot fell on a bridge-builder."],
    ["doorkeeper", "Kael, of Ostia Sicca. Bridges, it says here. We had a bridge-builder once before. The bridge is still up."],
    ["doorkeeper", "Thirteen doors. Each asks its question, and one of them will open. Answer any three. They have heard every clever answer there is, so you may as well be honest."],
    { choose: [
      { say: "What happens at the other twelve?", then: [["doorkeeper", "They stay shut. People knock. It doesn't help."]] },
      { say: "And if none of them opens?", then: [["doorkeeper", "Then we would have a very short Proving. One always opens."]] },
    ] },
    ["doorkeeper", "Go on. Walk up to a door and speak to it."],
  ],
  opens: [
    ["-", "Something heavy moves in the rock. In the middle of the row, the one door that never asked you anything swings open."],
    ["doorkeeper", "Mars. Well. It does that, now and then. It listens to the others and makes up its mind."],
    ["doorkeeper", "Off you go, before the draught gets in."],
  ],
  passage: [
    ["-", "The passage runs a long way under the canyon. It smells of cold iron and, more and more, of burnt soup."],
    ["-", "Then daylight, a gate, and the castle of House Mars. There is no captain here to greet you. There are five people, all busy, and none of them agree with each other."],
  ],
  tullia: [
    ["tullia", "You're the new one. Don't lean on that, the mortar's wet. Tullia Voss. I keep the walls up."],
    ["tullia", "Walls first, then everything else, because everything else happens inside them."],
    { choose: [
      { say: "I build bridges. Put me to work.", trust: { tullia: 1 }, then: [
        ["tullia", "A bridge-builder. Somebody up there has a sense of humour."],
        ["tullia", "I'll check your sums, mind. I check everyone's. Mine twice."]] },
      { say: "Are the walls in trouble?", then: [
        ["tullia", "All walls are in trouble. Ask me about dams some day. Not today."]] },
    ] },
  ],
  oswin: [
    ["oswin", "Not the ledger, please, it's just dried. Sorry. Hello! Oswin Pell. I cook, and I count, and at the moment the counting is worse."],
    ["oswin", "We have four days of grain. Three and a half if Decimus has seconds."],
    { choose: [
      { say: "What do you need?", trust: { oswin: 1 }, then: [
        ["oswin", "Meat. Which is out there in the long grass, with teeth. I'd go myself, but I would make somebody an excellent lunch."]] },
      { say: "Do the others know?", then: [
        ["oswin", "You do. I was hoping to say it only once more, with the door open behind me."]] },
    ] },
  ],
  decimus: [
    ["decimus", "Stand there. No, there. You're in my light."],
    ["decimus", "Decimus Rook. I trained nine years to lead a house in this valley. Then the door let in the rest of you, and nobody has mentioned it since."],
    { choose: [
      { say: "Then lead. I'll watch how you do it.", trust: { decimus: 1 }, then: [
        ["decimus", "That is either respect or a very dry insult. I'll decide later."]] },
      { say: "Who says it should be you?", then: [
        ["decimus", "So far? Nobody. This house is full of people who haven't said so."]] },
    ] },
  ],
  ione: [
    ["ione", "Sit. You've walked a mile of tunnel and you're favouring the left knee. Ione Marsh. I mend people."],
    ["ione", "I'll tell you what I tell everybody. I treat whoever is bleeding, and I don't look at their colours first."],
    { choose: [
      { say: "Good. I'd want the same.", trust: { ione: 1 }, then: [
        ["ione", "You'd be surprised how few people say that before they're the one on the table."]] },
      { say: "Even if they came here to hurt us?", then: [
        ["ione", "Especially then. Somebody will have to talk to them afterwards."]] },
    ] },
  ],
  sabra: [
    ["sabra", "You walk loudly for someone who works above water."],
    ["sabra", "Sabra Quill. I look at the valley at night and draw what I see. It moves about more than you'd think."],
    { choose: [
      { say: "Could I see the map?", trust: { sabra: 1 }, then: [
        ["sabra", "When it's finished. There's a part in the south I keep getting wrong."]] },
      { say: "You seem to know this place.", then: [
        ["sabra", "I've a good memory. Mind that corner. The wind comes round the tower at dusk."],
        ["-", "Sabra only arrived yesterday, like the rest of them."]] },
    ] },
  ],
  council: [
    ["oswin", "Is that everyone? Good. It's four days. I've counted it three ways."],
    ["decimus", "Then we need a captain before we need a cook. I'll save us some time. Me."],
    ["tullia", "Yesterday you led us to the well, and we came back thirsty."],
    ["ione", "Nobody is captain of anything while they're hungry. Eat first. Argue after."],
    ["sabra", "The long grass by the gate is full of boar. I counted."],
    ["decimus", "And you, bridge-builder? You've said nothing."],
    { choose: [
      { say: "Food first. Then we settle this properly.", trust: { ione: 1, oswin: 1 }, then: [["ione", "There. That wasn't difficult, was it?"]] },
      { say: "Decimus can hold the wall while I hunt.", trust: { decimus: 1, tullia: 1 }, then: [
        ["decimus", "I see what you did there. Fine. The wall will be held."],
        ["tullia", "Held. Not leaned on."]] },
    ] },
    ["oswin", "So it's you, then. Three beasts would see us through the week. Please come back. I've already counted you."],
  ],
  feast: [
    ["oswin", "Three! You're bleeding on the ledger. That's fine. That is absolutely fine."],
    ["oswin", "This will hold us a week. Sit. Eat. Don't look at it too closely."],
    ["-", "It is mostly onion. It is the best thing in the valley."],
    ["oswin", "Everyone's to be in the throne room at first light, about the captaincy. I said you'd be there. Was that all right?"],
    { choose: [
      { say: "It was. Thank you, Oswin.", trust: { oswin: 1 }, then: [["oswin", "Oh, good. I'd already told them you said that."]] },
      { say: "Who do you want to win?", then: [["oswin", "Whoever asks how many of us there are before they ask how many of them."]] },
    ] },
  ],
};

/** What people say once their scene is done: [while there's still something to do, once the hunt is over]. */
export const IDLE = {
  doorkeeper: ["Any door you like. They don't bite. One of them hums."],
  tullia: ["I'm listening to the wall. Shh.", "Meat and mortar in one day. I may get used to this."],
  oswin: ["Three beasts, if you can. Two if you can't. One, and I'll make soup.", "Seconds? For you, yes. Don't tell Decimus."],
  decimus: ["The wall is held, as you can see.", "First light. Don't be late. I won't be."],
  ione: ["If you get bitten, don't be brave about it. Come and see me.", "Let me look at that arm. No, the other one."],
  sabra: ["The long grass, by the gate. They're quieter than you'd like.", "I heard the pot from up here. It sounded like home."],
};
