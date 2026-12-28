# AnatomyLab

An interactive 3D human anatomy atlas for macOS: 3,874 labelled structures, layer-by-layer dissection, cross-sections, muscle origins and insertions, and a quiz. Built for medical and PA students: every muscle shows its origin, insertion, action, nerve and roots, and every major nerve shows what it supplies and what is lost when it is injured.

**Want to change something without coding?** See [JORDAN.md](JORDAN.md).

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
| Uncover | `U` removes whatever covers the selection |
| Depth | `1` skin ... `6` bones |
| Cross-section | `X`. Shows the vertebral level; *View as CT / MRI* turns it square-on in imaging orientation |
| Labels | `L` labels what is visible; `B` pins landmarks of the selection |
| Search | `/` or `Cmd-K`: names, abbreviations (ACL, LAD, CN VII), eponyms, US or British spelling, Latin |
| Quiz | Name it, find it, bony landmarks, nerve supply. `1`-`4` answers, `Enter` continues. Missed items come back until answered right twice |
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
# 3. Muscle and nerve facts, search synonyms -> app/public/data/study.json (needs only Python)
python3 tools/build_study.py
# 4. Mesh repair + compression -> app/public/models/*.glb
zsh tools/build_models.sh
# 5. App bundle -> dist/AnatomyLab.app
tools/package_mac.sh
```

Dev server: `cd app && npm run dev`. Tests: `cd app && npm test`.

### Editing the study content

- `tools/clinical/*.json`: muscle and nerve facts
- `tools/search_terms.json`: synonyms, search-only terms, and structures the model lacks
- `tools/definition_fixes.json`: descriptions dropped or swapped because the source article was about something else

`tools/build_study.py` checks every name against the atlas and fails on a mismatch.

## Data and licence

- Models and nomenclature: [Z-Anatomy](https://www.z-anatomy.com) (CC BY-SA 4.0), derived from [BodyParts3D](https://lifesciencedb.jp/bp3d/), © The Database Center for Life Science (CC BY-SA 2.1 JP).
- Latin terms and identifiers: Terminologia Anatomica 2 (FIPAT).
- Definitions: Wikipedia (CC BY-SA 4.0).
- Muscle and nerve facts: written for this project with AI and cross-checked by a second AI pass; not reviewed by an anatomist. Corrections welcome.

Derived data in this repository is shared under CC BY-SA 4.0. The source model is a single adult male.
