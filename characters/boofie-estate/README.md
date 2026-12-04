# Boofio • Glasshouse Estate

Boofio uses the supplied Mario OBJ model as his base. The playable golfer and portable animated model contain the same skinned face, hair and tailored body. The original filenames remain compatible with game saves and inventory.

| File | Use |
| --- | --- |
| `Boofie_Estate_Golfer.glb` | The game's playable golfer. The game attaches the selected club. |
| `export/Boofie_Estate_Golfer.glb` | Portable binary glTF, including eight animations and four coordinated club props. The default pose is driver address. |
| `export/Boofio.blend` | Editable Blender scene with the actual meshes, packed material images, camera, and armature. Scrub its labelled timeline to see each action and the four strike markers. |
| `export/Boofio_Model_and_Rig.jpg` | Views rendered from the portable model, including head, gloves and projected skeleton. |
| `export/donor-surfaces.json` | The supplied mesh groups, corresponding fitted surfaces, triangle counts and joint names. |
| `source/donor/mario_obj.glb` | Supplied source model. |
| `asset-check.json` | Runtime and portable GLB hashes, weights, triangles and material roles. |

## The character

The supplied head, including both ears and nose, is a single connected surface. The original hair supplies the sideburns and nape. Their contours are registered to the reference portrait. Shaped eyelids, brows, moustache, smile and cap complete the expression. Eyeballs have independent gaze controls. The upper and lower lids have seven weighted controls apiece on each side.

Ten visible fitted surfaces use the original shirt and arm, overall and shoe geometry. They form the polo body, sleeves, forearms, trouser seat, gathered legs and shoe uppers. Their bind-space coordinates match the address and swing motion. Cloth pleats, checks, striped knit, cap pin, shoe trim and the five-finger golf gloves are separately tailored. The game uses metres, +Y up, +Z toward the ball at address and +X down the shot line.

The source model credits MatiasH290 for *Mario OBJ* and identifies the asset as CC BY 4.0. The embedded credit is preserved in the new files. The modifications include mesh fitting, subdivision, facial sculpt and expression, clothing, UVs and texture work, skinning and golf animation. [Original model](https://sketchfab.com/3d-models/mario-obj-c549d24b60f74d8f85c7a5cbd2f55d0f) · [Licence](https://creativecommons.org/licenses/by/4.0/)

## Animating and editing

The 66 original golf joints lead the palette and use their existing joint names and order. Another 49 joints control gaze, eyelids, brows, cheeks, mouth corners, jaw, shoulder volume, elbow contour and forearm roll. The armature contains 115 weighted joints. In Blender, enable Viewport Overlays, select the armature in the Outliner, and enter Pose Mode. Bone collections organise expression, grip, arms, legs and core.

The eight actions are Idle, Swing_driver, Swing_iron, Swing_wedge, Swing_putter, Result_birdie, Result_par and Result_bogey. The club-contact key is at 68% of each swing. Every swing carries the contact time and ball centre in glTF animation extras. Idle includes a two-handed waggle, a target glance, breathing and blinking. In the portable GLB one coordinated club appears at a time. The runtime asset uses the game's external club catalogue and active wardrobe.

## Rebuilding

These commands need Blender 4.3, Node.js, Python 3, SciPy, NumPy and Pillow. From this character directory run:

```sh
python3 source/rebuild.py
```

The rebuild starts from the included face and glove GLB components. It reconstructs the donor body surfaces and rig, bakes short-range contact occlusion into vertex colours, writes eight clips, checks the two hands against each actual club, renders the sheet, and reopens the saved Blender scene to verify its actions and packed images. Use `--work-dir /path/to/empty-output` to keep its intermediate files.

Head authoring scripts and the original mesh are included. Set `BOOFIE_HEAD_WORK` to a work directory, run `source/head/head_textures.py` with Python and `source/head/sculpt_head.py` inside Blender. Install its resulting `head.glb` as `source/components/head.glb` before running the full rebuild. Glove authoring and contact tests are under `source/glove/`. Every grouped glTF skin includes component vertex and triangle ranges in its mesh extras, so artists can identify the originals within material batches.
