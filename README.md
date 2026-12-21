# AnatomyLab

An interactive 3D human anatomy atlas for macOS: 3,874 labelled structures, layer-by-layer dissection, cross-sections, muscle origins and insertions, and a quiz.

## Run

```bash
open dist/AnatomyLab.app
```

To install it to `~/Applications` (Launchpad, Spotlight):

```bash
tools/package_mac.sh --install
```

## Use

| Action | How |
|---|---|
| Select | Click. Shift/Cmd-click adds or removes |
| Dissect | `D`, or Alt-click, removes a structure (undo `Cmd-Z`) |
| Hide / show selection | `H` (toggles); `Shift-H` shows everything |
| Isolate | `I` (the skeleton stays as faint context) |
| Focus | `F`, or double-click |
| Depth | `1` skin ... `6` bones |
| Cross-section | `X` |
| Labels | `L` labels what is visible; `B` pins landmarks of the selection |
| Search | `/` or `Cmd-K` (English or Latin) |
| Reset view | `0` |
| Help | `?` |

Colour modes (Layers panel): **Natural**, **Muscle action** (each muscle coloured by its primary action: flexion, extension, abduction, adduction, rotation, etc., following Z-Anatomy's classification), **Distinct** (distinct tints so neighbours separate).

## Rebuild from source

Requires Blender 5.x, Node 22+, Python 3, Xcode command-line tools.

```bash
# 1. Blender export of Z-Anatomy -> build/raw/*.glb + build/atlas_raw.json
/Applications/Blender.app/Contents/MacOS/Blender -b source/zanatomy/Z-Anatomy/Startup.blend --python tools/export_atlas.py -- build/raw
# 2. Names, Latin, TA2 ids, definitions, verified audit fixes -> app/public/data/atlas.json
python3 tools/build_atlas.py
# 3. Mesh repair + compression -> app/public/models/*.glb
zsh tools/build_models.sh
# 4. App bundle -> dist/AnatomyLab.app
tools/package_mac.sh
```

Dev server: `cd app && npm run dev`.

## Data and licence

- Models and nomenclature: [Z-Anatomy](https://www.z-anatomy.com) (CC BY-SA 4.0), derived from [BodyParts3D](https://lifesciencedb.jp/bp3d/), © The Database Center for Life Science (CC BY-SA 2.1 JP).
- Latin terms and identifiers: Terminologia Anatomica 2 (FIPAT).
- Definitions: Wikipedia (CC BY-SA 4.0).

Derived data in this repository is shared under CC BY-SA 4.0. The source model is a single adult male.
