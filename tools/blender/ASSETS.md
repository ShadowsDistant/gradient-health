# What the rendered exercise figure is made from

Everything in the pictures, where it came from and its licence. Nothing here needs a credit on screen
or in the app, and all of it may be used and sold in an app. Add a row before you use anything new.

## From outside

| What | Used for | Source | Author | Licence | Checked |
|---|---|---|---|---|---|
| Human Base Meshes bundle 1.4.1, asset "Body Male - Realistic" (`GEO-body_male_realistic` and its two eyeballs) | His body, face, hands and feet: the mesh, its sculpted detail, its UVs and face sets | https://download.blender.org/demo/asset-bundles/human-base-meshes/human-base-meshes-bundle-v1.4.1.zip (SHA-256 `811f43accbb31a88266d932f8f5563b2d13586fca0ba2693aad1f5fe582b3515`) | Dan Ulrich, published by Blender Studio | CC0 1.0 (public domain) | 2027-01-01: the asset's own licence field says CC0, and so does the bundle's README text ("All provided assets are public domain under the CC0 license") |

The bundle also carries a licence note about the Rain rig (CC BY 4.0). It belongs to the stylized
characters' history; nothing of Rain, or of any other asset in the bundle, is loaded or used here.

## Made here

Original work of this repository, by the scripts beside this file:

| What | Where |
|---|---|
| Skeleton, skin weights, fit to the app's segment lengths, hand grips, spine motion | `character.py`, `posing.py`, `spine/` |
| Training top, shorts, socks, and how they drape | `garments.py` |
| Trainers | `shoes.py` |
| Hair, brows, lashes | `hair.py` |
| Skin, face paint, eyes, fabric, metal, rubber, wood and every other material (all procedural, no image files) | `looks.py`, `equipment.py` |
| Muscle shapes | `muscles.py` |
| Dumbbell, kettlebell, mat, chair, wall | `equipment.py` |
| Barbell, EZ bar, lat bar, row handle, plates, benches, racks, Smith machine, pull-up bar, dip bars, cable towers, boxes, steps, ball, door, doorway, table | `kit_gym.py`, from the shapes in `kit_parts.py` |
| Leg press, leg curl, leg extension, chest press, shoulder press, pec deck, pulldown, seated row, rower, bike, treadmill | `kit_machines.py` |
| Bands, towels, ropes, cables, handles, straps | `kit_soft.py` |
| The motion | `bake.py` and `families/`, from before |

## Tools (not part of the pictures)

| Tool | Licence | Note |
|---|---|---|
| Blender as the `bpy` module, 5.3.1 | GPL-3.0-or-later | What you make with Blender is yours |
| NumPy, SciPy, OpenEXR for Python | BSD-3-Clause | |
| FFmpeg with x264 | GPL | Encodes the clips; not shipped in the app |

MakeHuman's MPFB add-on was looked at and not used: its CC0 base mesh is less detailed than the one
above, and none of its code, meshes, targets or weights are in this repository or the pictures.
