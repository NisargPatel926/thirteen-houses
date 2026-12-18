# Thirteen Houses: The Proving

An HD-2D (Octopath-style) pixel-art web game. Thirteen houses, each named for a Roman god, fight for a
Martian canyon valley. You play Kael of House Mars.

## Run it

    npm install
    npm run dev

Then open http://localhost:5173.

**Controls:** WASD or arrow keys to walk, Shift to sprint (uses stamina), M to open the full map.
For testing, `?x=72&z=60` in the URL spawns you at a tile, and `__game.teleport(x, z)` works in the console.

## How it's built

- **three.js** renders the world as a diorama. The valley is a 180x140 tile heightmap in half-unit
  terraces, with pixel-art textures drawn in code (`src/world/`).
- **HD-2D look** (`src/render/post.js`): the scene renders at about 180 px tall (`minInternalH` in `src/config.js`) and is upscaled with
  integer scaling. A final pass at screen resolution mixes the crisp pixels with a smooth blurred copy
  by depth (tilt-shift depth of field), then adds bloom, light shafts, a warm grade, a vignette and a
  light ordered dither.
- **Sprites** (the hero, trees, banners) are camera-facing billboards. One texel is one screen pixel at
  the focus distance, and they cast real shadows.
- **pixelfx** (github:patch-gg/pixelfx) drives the braziers, torches, campfire, birds and butterflies.
  Each effect draws into its own pixel frame. Its colour and light buffers are uploaded as textures on
  two planes in the 3D scene, so the effects get depth testing, fog, depth of field and bloom like
  everything else (`src/render/fxLayer.js`).
- **House Mars** (`src/world/castle.js`): Castra Martis on the wolf mesa, with curtain walls, a
  gatehouse, a keep, and the two great towers Phobos and Deimos flanking the front wall.

See `TODO.md` for the roadmap: story, sorting, turn-based combat, weapons, resources and base building.
