# Sativa Cup rivals

Clementine, Kush and Haze now have original skinned 3D models, an equipped five-iron stance and deterministic single-hole opponents for Richmond. Boofio remains the default player. The lineup, address and face images in this folder were rendered in Blender from the exported meshes.

| Golfer | Club and playing identity | Character art |
| --- | --- | --- |
| Clementine | Citrus Grove. A longer drive with greater dispersion. | Brown grizzly, orange visor, striped orange polo, citrus embroidery and cream trousers |
| Kush | Kush Valley. A shorter placement drive and the narrowest aim variation. | Black bear, green bucket hat, cream sleeves and a green argyle vest |
| Haze | Purple Haze. A shaped flight and checking approach. | Tall polar bear, lavender cap, purple technical jacket and pale trousers |

## Three-dimensional assets

Use the main GLBs for close views. The same-name GLBs in `lod/` have a lower tessellation and smaller maps for wider views. Both levels carry the same joint names, socket semantics and three animation names per golfer. Each level has its own catalogue and geometry validation. Load a single level per character.

Each mesh is skinned to a 34-joint hierarchy and contains its textures. Coordinates are metres with +Y up and +Z towards the player’s front. Four separate finger joints and one thumb belong to each wrist. The glTF scene contains the character and skeleton. The separate equipment mesh can follow the lead hand when the game drives a shot.

- `Breathing` loops in a neutral stance.
- `Five iron address` holds both palm sockets on the actual lead and trail grip locations of the packed 5 iron. Use the club quaternion, translation and uniform scale in `catalogue.json`. All three tested clubfaces coincide with the indicated ball centre at address. The ball centre sits 21.335 mm above a flat tee. The gallery fit follows the authored head orientation. The on-course fitter below turns its striking face toward the game's +X target axis.
- `Citrus cheer`, `Captain nod` and `Club flourish` are individual reactions. Play the appropriate reaction following the corresponding real result.

The close models have approximately 64–68 thousand triangles and between 22 and 25 material draws. These first-pass assets give Claude silhouettes, patterns and physical grip references to tune on the game camera. The three golfers can each be watched playing their actual recorded shots in the Richmond result screen. The game draws one active golfer during playback. Walking between lies and simultaneous four-golfer course rendering remain outside this pass.

## Single-hole CPU match

Import `playRivalMatch({seed, weather})` from `match.mjs`. Supply the same locked weather snapshot as the player's current round, including the game-space wind vector, temperature and wetness. The match returns the three scorecards, original weather values, seed, par and hole ID. Every recorded shot includes input aim/power/club/shape/spin, ending lie, penalty and cup entry when applicable. All strokes are resolved by Richmond's own simulator. A penalty adds one stroke and restores the prior legal address. A safety cutoff after 14 swings marks unfinished cards with a null score to par.

For smooth play, create a module worker from `match-worker.mjs` and post `{id, seed, weather}`. The reply is `{id, match}` on success or `{id, error}` on failure. Ignore a stale worker ID when changing rounds. The planner is independent of the frame clock. `rankMatch(match, {id:'player',name:'Boofio',strokes,holed})` assigns shared places to ties and excludes unfinished cards from placings. `match-view.mjs` exports `renderMatchScorecard(host, match, player)` as an optional accessible DOM renderer with an expandable per-opponent shot history.

The scorecards are generated for the three named rivals; a weather snapshot and a seed reproduce their shot inputs and outcomes. Testing covers dry play, the project's archived real London drizzle snapshot, a synthetic extreme crosswind that causes actual out-of-bounds penalties, and leaderboard ties. The archived rainy example finishes 4/4/4 with different shot histories.

## Spectator mode and grounded swings

Use `buildRivalReplay(match, playerId, zeroBasedStrokeIndex)` from `replay.mjs`. It locates the golfer by ID and reruns the recorded input on the Richmond simulator with the frozen weather. Every trajectory must agree with the stored endpoint, status, penalty, carry, roll, elapsed time and cup entry. Older records without a version or elapsed field still check all their available fields. An inconsistent or out-of-date card throws `ReplayMismatchError`. Replay construction has no connection to wallet or score persistence.

`sampleRivalReplay(replay, seconds)` returns the present ball, impact-relative `clock`, normalized course `swing`, phase and end flag. An out-of-bounds attempt displays its actual trajectory, and the next stroke starts at the prior legal lie. The original putter range, spin, shape and tap-in pace survive playback. The host owns camera transitions and sound.

`createRivalSampler(id)(club, phase)` in `rival-poses.mjs` yields a frame with `joints`, `club`, `ball`, `impactPhase` and a nominal `duration` in seconds. Names are the original 34-joint glTF names in skin order. Joint transforms are local. The returned rigid club transform and the ball are in golfer space. The golfer faces +Z, the ground normal is +Y and the target is +X. The host maps course impact .59 to animation phase .68. Use `equipment/{type}_{finish}.glb` for these adult-proportioned rigs.

Each cub starts from its embedded five-iron address. Driver, both irons, wedge and putter fit their own GLB's sockets. The gallery's grooved face points away from the course target, so the fitter rotates the equipment around its grip axis and adjusts its length to land on the ball. The score simulator remains authoritative for motion after contact. Both palms follow the handle, the wrists hinge and release, the hips shift weight, and both legs solve to fixed soles. The three cubs have distinct swing widths, hinge and torso turn. The putter uses a short shoulder pendulum. The full swing has a deliberate planted-foot finish.

## Independent checks and rebuilding

Run `node --test rivals/tests/*.test.mjs` from the head-start project folder. The test replays each scorecard’s shot in the normal solver with flight recording enabled. `tests/rainy-scorecards.json` contains the complete archived sample. Unit tests do not change the saved player profile.

Run `python3 rivals/source/verify_rivals.py rivals equipment/iron_seed.glb` to independently decode the GLBs and inspect the actual grip and ball offsets. The Python tool requires NumPy and SciPy. Its JSON report records mesh bind and normal error, weight sums, exact triangle counts, physical grip alignment and address sole heights. The fitted address soles extend at most about 2 mm below flat ground. `blender-check.json` separately records successful close-model imports and animation names from Blender 4.3.2.

To rebuild original geometry and embedded textures, install NumPy, SciPy and Pillow in a local Python environment and run `python3 rivals/source/build_rivals.py rivals` for the close meshes. Run `python3 rivals/source/build_rivals.py rivals/lod 0.54` for the lighter meshes.

Run `python3 rivals/source/build_pose_data.py` to extract the neutral five-iron joints and socket metadata into the shipping ES module using standard Python. The independent runtime tests decode the original equipment and character GLBs, sample 121 phases for each cub and club, and verify the original rest lengths, grounded soles, both grip sockets, head clearance, ball tangent and strike direction.
