# Thirteen Houses: TODO

## Story (to figure out later)
- [ ] **Write the story.** High level: Kael is dropped into the Proving, a brutal trial in a
      Martian canyon where the thirteen houses fight for control of the valley. Kael is sorted into
      House Mars. The goal is to conquer every other house.
- [ ] Opening sequence: the drop, the sorting, first night in Castra Martis
- [ ] Rival house leaders, allies within House Mars, betrayals
- [ ] Who runs the Proving and watches from above (the floating citadel on the reference map)
- [ ] Ending: what happens once all thirteen standards fly over Castra Martis

## Sorting
- [ ] Sorting ceremony: questions or trials that place the player in one of the 13 houses
- [ ] Per-house perks (e.g. Vulcan crafts cheaper, Diana tracks animals, Neptune swims)

## Combat (turn-based, RPG style)
- [x] Encounters in tall grass, slash-wipe transition, fight staged in the 3D world
- [x] Turn order by speed; Attack, Power Strike, Defend, Flee; guard points and BREAK
- [ ] Items and weapon skills in the command menu
- [ ] Weaknesses per beast (shown as slots under each enemy, revealed when hit)
- [x] Redraw the beasts at full detail with jointed legs (`src/battle/art/`)
- [ ] Unarmed melee for everyone; weapons picked up on the map: swords, axes, spears, guns
- [ ] Hook up pixelfx `moves/*`, `melee/*`, `impacts/*`, `projectiles/*` with their `act` timing
      (wind-up, hit-stop freeze, recovery) for every attack
- [ ] Enemies: rival house soldiers, wild animals (wolves, boars, canyon cats, river serpents)
- [x] Health and stamina grow from fighting animals (XP to levels)
- [ ] Fights with rival house soldiers

## Resources and base building
- [ ] Resources: stone, wood, water, food, armor, grav boots (rare tech drops)
- [ ] Gathering actions: hunting, mining, fishing, digging, woodcutting
- [ ] Resource nodes on the map (rocks, trees, fishing spots, dig sites) with respawn timers
- [ ] Inventory UI
- [ ] Base building at Castra Martis: walls, forge, granary, barracks, watchtowers, each costing resources
- [ ] Capturing a rival house's stronghold: siege, then their standard is raised over the castle

## World
- [x] Proper strongholds for the other 12 houses, each in its own style
- [ ] Pluto's cave interior, Vulcan's forge, Neptune's harbour, Venus's lakeside
- [ ] Day/night cycle (pixelfx fireflies, aurora, shooting stars at night; braziers matter more)
- [ ] Weather (dust storms for Mars, rain)
- [ ] Fade or cut away terrain that hides the player (tall mountains south of the camera)
- [ ] Floating citadel in the sky above the canyon
- [x] Gates swing open for Kael and townsfolk
- [x] Jumping (Z) up ledges and onto higher terrain
- [ ] Townsfolk with dialogue; house soldiers patrolling between strongholds

## Tech and polish
- [x] Audio: music per region, castles and battles, footsteps per surface, menu and battle effects
- [ ] Audio: fire crackle near braziers, ambient birds and wind
- [ ] Gamepad and touch controls
- [x] Save/load: title card, three slots, autosave
- [ ] Code-split three.js chunk; cap pixelfx effects updated per frame
