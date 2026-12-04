# Boofio’s practice range

Launch the included local server from the packet root, then open `/viewer/` at the displayed address. In the range, press **Space**, **Swing**, or the east face button on a standard-mapped gamepad. Open **Bag & replay** to change between four fitted club shapes, five finishes or four outfits. Select a camera and drag the slider to inspect wrist, grip, heel and clubface throughout each stroke. The **Impact** button goes to the actual contact fraction from the selected pose driver. **C** changes camera and the arrow keys step through the stroke when the canvas has keyboard focus.

The range has its own small parkland stage and short illustrative ball flights. Use `/richmond/` for the mapped hole, calibrated trajectory, scoring and normal golf controls. This is an isolated animation and asset test scene.

## Renderer integration

`skinned-glb.mjs` provides a small WebGL 2 draw path for the GLB files in this packet. The input mesh is uploaded once, including its original UVs, textures, vertex influences and index buffers. At each newly sampled pose, the renderer uploads a 4 × 66 RGBA32F bone palette, 4,224 bytes. The club transform travels as a uniform. The same bone palette also renders the golfer and club into a 384 px dynamic projected shadow. Shadow and body draws use texture units 8 and 9 and restore the caller’s active program, VAO, texture bindings, depth, culling and blend state. This limited GLB reader is specific to the supplied asset layout.

```js
import { loadGolfActor } from './viewer/skinned-glb.mjs';
import { createSwingSampler } from './animation/boofio-swing.mjs';

const actor = await loadGolfActor(gl, modelURL, fittedClubURL);
const sample = createSwingSampler(skeletonJSON, fittedClubCatalogueJSON);
const pose = sample('driver', phase);
actor.draw({
  vp: viewProjectionMatrix,
  world: golferToCourseMatrix,
  eye: cameraPosition,
  joints: pose.joints,
  club: pose.club,
  ground: [localRisePerMetreX, localRisePerMetreZ],
  shadow: true
});
```

The palette and root matrices use column-major storage. `world` maps the rig’s x-axis onto the intended line of play. Its +Y points up and +Z points toward the addressed ball. Pass the camera position and optional direction toward the sun in course coordinates. Supply a fresh joint array when a pose changes. Keep a pose array stable during held frames to reuse the uploaded palette. Call `actor.setClub(url)` to equip another fitted club. Call `actor.setPlayer(url)` to equip a combined model with the same Boofio skeleton. Both handle overlapping requests. Release resources with `actor.dispose()`.

The playing model, fitted clubs, wearable models and course textures read relative to the packet root. All runtime resources are local. The four short original sounds in this directory come from the first asset pack. Contact sounds in live play unlock on the first swing gesture.
