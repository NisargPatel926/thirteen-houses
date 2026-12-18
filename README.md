# Thirteen Houses: The Proving

An HD-2D (Octopath-style) pixel-art web game. Thirteen houses, each named for a Roman god, fight for a
Martian canyon valley. You play Kael of House Mars.

## Run it

    npm install
    npm run dev

Then open http://localhost:5173.

**Controls:** arrow keys to walk, Space to sprint (uses stamina), M to open the full map.
Walking through tall grass can start a fight with wild beasts. In battle: arrows to choose,
Space or Enter to confirm, Esc to go back.

**Testing helpers** (URL parameters and the browser console):

- `?x=72&z=60` spawns you at a tile; `?visit=apollo` spawns you at a house's gate.
- `?peace` turns off wild encounters; `?zoom=2` renders twice the area (for looking over castles).
- `__game.teleport(x, z)`, `__game.visit("pluto")`, `__game.fight("wolf", "bear")`.

## How it's built

- **three.js** renders the world as a diorama. The valley is a 480x368 tile heightmap in half-unit
  terraces, streamed in 32-tile chunks around the player, with temperate, cold, snow, ash and desert biomes, with pixel-art textures drawn in code (`src/world/`).
- **HD-2D look** (`src/render/post.js`): the scene renders at about 240 px tall (`minInternalH` in `src/config.js`) and is upscaled with
  integer scaling. A final pass at screen resolution mixes the crisp pixels with a smooth blurred copy
  by depth (tilt-shift depth of field), then adds screen-space ambient occlusion, bloom, light shafts, a filmic
  grade, a vignette and a light ordered dither. Drifting motes (dust, snow, embers, sand) follow the biome
  (`src/render/motes.js`).
- **Sprites** (the hero, trees, banners) are camera-facing billboards. One texel is one screen pixel at
  the focus distance, and they cast real shadows.
- **pixelfx** (github:patch-gg/pixelfx) drives the braziers, torches, campfire, birds and butterflies.
  Each effect draws into its own pixel frame. Its colour and light buffers are uploaded as textures on
  two planes in the 3D scene, so the effects get depth testing, fog, depth of field and bloom like
  everything else (`src/render/fxLayer.js`).
- **House Mars** (`src/world/castle.js`): Castra Martis on the wolf mesa, with curtain walls, a
  gatehouse, a keep, and the two great towers Phobos and Deimos flanking the front wall.
- **The other twelve houses** (`src/world/fortress.js`): each stronghold is built from a shared kit
  (walls or palisades, gatehouse, towers, halls, roofs) in its own style, from Apollo's temple to
  Pluto's black spires.
- **Combat** (`src/battle/`): turn-based fights in the world where the encounter happened. Beasts
  appear as lit sprites beside Kael (`stage.js`); the fight runs as a coroutine script (`battle.js`).
  Every beast has guard points: hits chip them, and at zero it breaks, losing a turn and taking
  more damage. Victories give XP and levels.

See `TODO.md` for the roadmap: story, sorting, turn-based combat, weapons, resources and base building.
