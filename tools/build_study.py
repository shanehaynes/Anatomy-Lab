"""Combine the hand-maintained study content into app/public/data/study.json.

  python3 tools/build_study.py

Inputs:  tools/clinical/*.json   muscle and nerve facts
         tools/search_terms.json clinical synonyms, related search terms, and structures the model lacks
Checks every name against atlas.json first, so a typo fails the build instead of silently dropping a fact.
"""
import glob, json, os, sys

import check_clinical

ROOT = check_clinical.ROOT
if check_clinical.main([]):
    sys.exit("fix tools/clinical/*.json first")

terms = json.load(open(os.path.join(ROOT, "tools/search_terms.json")))
atlas = json.load(open(os.path.join(ROOT, "app/public/data/atlas.json")))
known = {n["name"] for n in atlas["groups"] + atlas["landmarks"]} | {s["name"] for s in atlas["structures"] if s["kind"] == "structure"}
bad = [n for k in ("aliases", "related") for n in terms[k] if n not in known]
bad += [n for a in terms["absent"] for n in a["see"] if n not in known]
if bad:
    sys.exit(f"search_terms.json names not in the atlas: {bad}")
now_present = [a["name"] for a in terms["absent"] if a["name"] in known]
if now_present:
    sys.exit(f"listed as absent but in the atlas: {now_present}")

out = {"muscles": [], "nerves": [], **terms}
for f in sorted(glob.glob(os.path.join(ROOT, "tools/clinical/*.json"))):
    d = json.load(open(f))
    out["muscles"] += d.get("muscles", [])
    out["nerves"] += d.get("nerves", [])
path = os.path.join(ROOT, "app/public/data/study.json")
json.dump(out, open(path, "w"), separators=(",", ":"), ensure_ascii=False)
print("muscle entries", len(out["muscles"]), "nerve entries", len(out["nerves"]), "KB", os.path.getsize(path) // 1024)
