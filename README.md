# Thirteen Houses: The Proving

A 3D web game in the style of a miniature diorama. Thirteen houses, each named for a Roman god, fight for a
Martian canyon valley. You play Kael of House Mars.

## Run it

    npm install
    npm run dev

Then open http://localhost:5173.

**Controls:** arrow keys to walk, Space to sprint (uses stamina), Z to jump (up ledges too tall to
step onto), M to open the full map, N to mute or unmute sound.
Walking through tall grass can start a fight with wild beasts. In battle: arrows to choose,
Space or Enter to confirm, Esc to go back.

**Testing helpers** (URL parameters and the browser console):

- `?x=72&z=60` spawns you at a tile; `?visit=apollo` spawns you at a house's gate.
- `?peace` turns off wild encounters; `?zoom=2` renders twice the area (for looking over castles).
- `__game.teleport(x, z)`, `__game.visit("pluto")`, `__game.fight("wolf", "bear")`.

## How it's built

- **three.js** renders the world as a miniature diorama seen from above. The valley is a 480x368 tile
  heightmap in half-unit terraces, streamed in 32-tile chunks around the player, with temperate, cold,
  snow, ash and desert biomes (`src/world/`).
- **Art made in Blender** (`tools/blender/`, run with the `bpy` Python module): every tree, bush, rock,
  grass tuft, cliff stone and bridge piece is modelled in code and exported to `public/models/kit.glb`;
  leaf clusters, needle sprays and grass are rendered with Cycles into `foliage.png`; the ground of every
  tile type (`ground.jpg`) and the castles' stone, flagstones, shingles, planks, hedges, bark and gates
  (`build.jpg`, `gate.png`) are seamless patches modelled in 3D and rendered from above. Rebuild with:

      pip install bpy
      python3 tools/blender/kit.py      # models (add --atlas to re-render the foliage, --preview for a sheet)
      python3 tools/blender/ground.py   # ground textures
      python3 tools/blender/build.py    # castle materials and gate

  The game instances the models (`src/world/flora.js`, `cliffs.js`) and tints the neutral stone and roof
  textures to each house's colours (`src/world/buildMats.js`).
- **Diorama look** (`src/render/post.js`): full-resolution rendering with multisampling, then ambient
  occlusion, tilt-shift depth of field, bloom, soft light shafts, a warm filmic grade and a vignette.
  Drifting motes (dust, snow, embers, sand) follow the biome (`src/render/motes.js`).
- **Characters** (`src/entities/models.js`): Kael, the townsfolk and the beasts are low-poly 3D models
  animated in code (walk, run, jump, attack, hurt).
- **Terrain** (`src/world/terrainMesh.js`): the map is a tile grid, but the ground isn't drawn as
  square blocks. Each point takes its height from a noise-warped blend of nearby tiles
  (`surfaceSrc` in `src/world/heightmap.js`), and the mesh is built with marching squares on a grid of
  4x4 cells per tile, so cliffs, terraces and shorelines follow smooth, wandering contours. Cliff and bank
  walls are faced with stacked Blender stones. The shader blends the ground textures of neighbouring
  tiles along noisy edges, and water has shoreline foam and glints. Chunks are built a few milliseconds
  per frame.
- **Sound** (`src/audio/sound.js`): all music and effects are synthesised with Web Audio, no audio
  files. Music follows the biome, castles, battles, victory and defeat.
- **Gates and townsfolk** (`src/world/gates.js`, `src/entities/npcs.js`): every castle gate swings open
  when Kael or a townsperson walks up to it. Each house has a gate guard and walkers going in and out.
- **pixelfx** (github:patch-gg/pixelfx) drives the braziers, torches, campfires and fountains (birds and butterflies are small 3D models).
  Each effect draws into its own pixel frame. Its colour and light buffers are uploaded as textures on
  two planes in the 3D scene, so the effects get depth testing, fog, depth of field and bloom like
  everything else (`src/render/fxLayer.js`).
- **House Mars** (`src/world/castle.js`): Castra Martis on the wolf mesa, with curtain walls, a
  gatehouse, a keep, and the two great towers Phobos and Deimos flanking the front wall.
- **The other twelve houses** (`src/world/fortress.js`): each stronghold is built from a shared kit
  (walls or palisades, gatehouse, towers, halls, roofs) in its own style, from Apollo's temple to
  Pluto's black spires.
- **Combat** (`src/battle/`): turn-based fights in the world where the encounter happened. Beasts
  appear as 3D models beside Kael (`stage.js`); the fight runs as a coroutine script (`battle.js`).
  Every beast has guard points: hits chip them, and at zero it breaks, losing a turn and taking
  more damage. Victories give XP and levels.

See `TODO.md` for the roadmap: story, sorting, turn-based combat, weapons, resources and base building.
