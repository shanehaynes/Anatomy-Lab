"""Validate tools/clinical/*.json against the atlas.

  python3 tools/check_clinical.py [file.json ...]

Every name must exist in atlas.json, no structure may be described twice, and every
muscle must name its nerve. Exits non-zero on any problem.
"""
import glob, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
atlas = json.load(open(os.path.join(ROOT, "app/public/data/atlas.json")))
names = {n["name"] for n in atlas["groups"]} | {s["name"] for s in atlas["structures"] if s["kind"] == "structure"}
nerve_names = {n["name"] for n in atlas["groups"] if n["system"] == "nervous"} | {s["name"] for s in atlas["structures"] if s["system"] == "nervous"}
muscles = {s["name"] for s in atlas["structures"] if s["layer"] == "muscular.muscles"}

M_KEYS = {"of", "origin", "insertion", "action", "nerve", "clinical"}
N_KEYS = {"of", "branchOf", "roots", "motor", "sensory", "injury"}
LIMIT = {"origin": 230, "insertion": 200, "action": 220, "clinical": 260, "motor": 260, "sensory": 260, "injury": 300}

def main(files):
    errs, seen = [], {}
    whole = not files
    for f in files or sorted(glob.glob(os.path.join(ROOT, "tools/clinical/*.json"))):
        d = json.load(open(f))
        for kind, keys, req in (("muscles", M_KEYS, ("origin", "insertion", "action", "nerve")), ("nerves", N_KEYS, ("roots",))):
            for e in d.get(kind, []):
                tag = f"{os.path.basename(f)}: {e.get('of')}"
                errs += [f"{tag}: unknown key {k}" for k in set(e) - keys]
                errs += [f"{tag}: missing {k}" for k in req if not e.get(k)]
                errs += [f"{tag}: {k} longer than {n} characters" for k, n in LIMIT.items() if len(e.get(k) or "") > n]
                for n in e.get("of", []):
                    if n not in (names if kind == "muscles" else nerve_names):
                        errs.append(f"{tag}: no structure or group named {n!r}")
                    if (kind, n) in seen:
                        errs.append(f"{tag}: {n!r} already described in {seen[kind, n]}")
                    seen[kind, n] = os.path.basename(f)
                for nv in e.get("nerve", []):
                    if set(nv) - {"name", "roots", "link"} or not nv.get("name"):
                        errs.append(f"{tag}: bad nerve {nv}")
                    if nv.get("link") and nv["link"] not in nerve_names:
                        errs.append(f"{tag}: nerve link {nv['link']!r} not in the model")
                if e.get("branchOf") and e["branchOf"] not in nerve_names:
                    errs.append(f"{tag}: branchOf {e['branchOf']!r} not in the model")
    print("\n".join(errs) or "ok")
    if whole:
        print("muscles without facts:", sorted(muscles - {n for k, n in seen if k == "muscles"}))
    return 1 if errs else 0

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
