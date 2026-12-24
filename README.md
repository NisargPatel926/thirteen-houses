# Thirteen Houses: The Culling

A 3D web game in the style of a miniature diorama. Thirteen houses, each named for a Roman god, fight for a
Martian canyon valley. You play Kael of House Mars.

## Run it

    npm install
    npm run dev

Then open http://localhost:5173.

**Controls:** arrow keys to walk, Space to sprint (uses stamina), Z to jump (up ledges too tall to
step onto), E to talk to whoever is close by, J for the journal, M for the map of the valley, H for the controls, N to mute or unmute sound, Esc for the menu.
Walking through tall grass can start a fight with wild beasts. In battle: arrows to choose,
Space or Enter to confirm, Esc to go back.

**Saved games:** three slots, kept in this browser. The game saves itself every minute, after fights, on coming to
a new place and on leaving the page; the menu saves at once. Clearing the browser's site data deletes them.

**Testing helpers** (URL parameters and the browser console):

- `?x=72&z=60` spawns you at a tile; `?visit=apollo` spawns you at a house's gate. Both skip the title and save nothing.
- `npm test` checks the saved games and the story: every scene is complete and every stage can be reached.
- `?peace` turns off wild encounters; `?zoom=2` renders twice the area (for looking over castles).
- `__game.teleport(x, z)`, `__game.visit("pluto")`, `__game.fight("wolf", "bear")`.

## Sinnoh

`region.html` is a second page: a whole region to look around in, with no characters. Eighteen towns lie on
either side of one great range, with a day and night cycle and weather.

- `npm run dev`, then open `/region.html`. Drag to move, scroll or pinch to zoom, right-drag (or two fingers) to look around.
- Everything about the place (coasts, ranges, rivers, roads, towns, their names, colours and building types) is
  data in `src/region/plan.js`. After changing it, run `npm run region` to bake `public/region/` again (about 30 s).
- `tools/region/bake.mjs` raises and erodes the land; `tools/region/layout.mjs` lays out each town (streets, then
  landmarks, lanes, rows of houses, yards), trying the real outline of everything against what already stands;
  `src/region/` draws it.
- `npm run region:check` measures the finished region and lists anything standing in anything else: houses on
  streets, trees through roofs or bridges, and so on. `npm test` runs it too, and it must find nothing.

## How it's built

- **three.js** renders the world as a miniature diorama seen from above. The valley is a 480x368 tile
  map with a smooth height field, streamed in 32-tile chunks around the player, with temperate, cold,
  snow, ash and desert biomes (`src/world/`).
- **Art made in Blender** (`tools/blender/`, run with the `bpy` Python module): trees, bushes, stones, grass,
  ruins and bridges (`kit.glb`, `foliage.png`), ground and castle materials (`ground.jpg`, `build.jpg`,
  `gate.png`), the people and beasts with their skeletons and portraits (`creatures.glb`, `portraits/`), and
  the map of the valley (`map.webp`). Rebuild with:

      pip install bpy
      node tools/blender/export_world.mjs  # hands the game's rivers, roads and land to Blender
      python3 tools/blender/kit.py         # plants, stones, bridges (add --atlas to re-render the foliage)
      python3 tools/blender/creatures.py   # people, beasts and portraits (--preview for a line-up)
      python3 tools/blender/valley.py      # the map
      python3 tools/blender/ground.py      # ground textures
      python3 tools/blender/build.py       # castle materials and gate

  The game instances the models (`src/world/flora.js`) and tints the neutral stone and roof
  textures to each house's colours (`src/world/buildMats.js`).
- **Diorama look** (`src/render/post.js`): full-resolution rendering with multisampling, then ambient
  occlusion, tilt-shift depth of field, bloom, soft light shafts, a warm filmic grade and a vignette.
  Drifting motes (dust, snow, embers, sand) follow the biome (`src/render/motes.js`).
- **Regions** (`src/world/climate.js`): autumn valley, deep woods, winter, lava fields, oasis and night each
  have their own light, haze, water and colour grade, blended as Kael walks.
- **Characters** (`src/entities/models.js`): skinned models sculpted in `creatures.py`, posed in code (walk,
  run, jump, attack, hurt, fall) and recoloured in the shader for each house, coat and skin.
- **Terrain** (`src/world/terrainMesh.js`): the ground follows a continuous height field laid over the tiles
  once every building has levelled its site (`settle` in `src/world/heightmap.js`). Rivers are walled with
  standing stones and crossed by stone bridges.
- **Interface** (`src/ui/`): HTML over the canvas. Portrait and bars, the name of the place, a round map
  turned with the camera, a map panel and a controls panel (`hud.js`); a fight's plates and commands
  (`battleUi.js`); the title card and the Esc menu (`menu.js`); the houses' crests as vector shapes (`sigils.js`).
- **Story** (`src/story/opening.js` is the writing, as data; `src/game/story.js` the rules; `src/game/campaign.js`
  puts it in the world; `src/ui/talk.js` the conversations). The opening: thirteen doors (`src/world/doors.js`),
  House Mars, and the first hunt. The whole campaign is planned in `docs/GAME_PLAN.md`.
- **Saved games** (`src/game/save.js`): versioned objects in the browser's storage. A save that can't be read is
  shown as damaged, never dropped.
- **Sound** (`src/audio/sound.js`): all music and effects are synthesised with Web Audio, no audio
  files. Music follows the biome, castles, battles, victory and defeat.
- **Gates and townsfolk** (`src/world/gates.js`, `src/entities/npcs.js`): every castle gate swings open
  when Kael or a townsperson walks up to it. Each house has a gate guard and walkers going in and out.
- **Fires and fountains** (`src/render/fires.js`): shader flames, embers and falling water, with a small pool
  of real lights handed to the fires nearest Kael (`fxLayer.js`).
- **House Mars** (`src/world/castle.js`): Castra Martis on the wolf mesa, with curtain walls, a
  gatehouse, a keep, and the two great towers Phobos and Deimos flanking the front wall.
- **The other twelve houses** (`src/world/fortress.js`): each stronghold is built from a shared kit
  (walls or palisades, gatehouse, towers, halls, roofs) in its own style, from Apollo's temple to
  Pluto's black spires.
- **Combat** (`src/battle/`): turn-based fights in the world where the encounter happened. Beasts
  appear beside Kael (`stage.js`); the fight runs as a coroutine script (`battle.js`) with effects drawn
  smooth over the scene (`strokes.js`).
  Every beast has guard points: hits chip them, and at zero it breaks, losing a turn and taking
  more damage. Victories give XP and levels.

See `TODO.md` for the roadmap: story, sorting, turn-based combat, weapons, resources and base building.
