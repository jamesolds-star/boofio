# Boofio’s wardrobe

Founding Buds is an interchangeable cap. Purple Haze and Acapulco Gold are fitted jackets. Boofio can wear the cap with either jacket and retain his supplied face, proportions and swing rig.

## Use in the game

Read `catalogue.json` and resolve a look using the saved `headwear` and `outerwear` IDs. A null value selects Boofio’s original cap or original clothing. The six combinations point to the original actor or to five self-contained GLBs in `equipped/`. Each uses the original 66 joints and 66 inverse bind matrices in the same order. Set the complete look as the character model, pass in the same local joint transforms and keep the club on the existing palm sockets. Load only the selected look.

The standalone garments in `models/` are useful in an engine with shared-skin attachments. They include their own copies of the bind skeleton for inspection. Bind to the live avatar’s skeleton by joint name and use the coverage rules. Founding Buds replaces the existing cap and covers high scalp polygons under the crown. A jacket covers the shirt and overall bib, leaving the trousers below its waistband. `equip.py` implements these exact geometry masks and writes a single skinned character.

## Assemble an outfit

From the kit root, this writes a new optional combined character. The merge helper uses Python 3’s standard library.

```sh
python3 wardrobe/equip.py characters/boofio/Boofio_Skinned.glb Boofio_Custom.glb wardrobe/models/founding-buds.glb wardrobe/models/purple-haze.glb
```

For editable source, `source/build_wardrobe.py` generates the standalone garments from the supplied hero. It uses Python, NumPy, SciPy and Pillow. The finished GLBs already contain their geometry, skinned weights, PBR materials and fabric texture.

## Fit and checks

The cap uses Boofio’s cap joint. The jackets transfer torso weights from Boofio’s actual shirt and overalls. The sleeves use a cleaned shoulder–elbow blend, and the embroidered leaves, cuffs, pockets, teeth and zip pull follow the cloth. The source model’s eight embedded textures remain in every combined actor. Runtime skin and masks require this version of Boofio.

`wardrobe-lineup.jpg` shows the meshes after Blender imported them. `swing-fit.jpg` shows the same wardrobe on sampled golf poses. The render uses the supplied character, clothes and fitted clubs in a studio scene. `verification.json` records file hashes, triangle counts, sampled poses and numerical checks. Three-dimensional knit, seams and individual zip details add geometry. Device frame times should be measured on the actual Mac and controller build, especially with multiple golfers on screen. The cloth follows the character rig. Simulated wind motion and fitting the outfits to other golfers require additional work.
