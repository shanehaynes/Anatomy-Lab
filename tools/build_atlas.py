"""Post-process build/atlas_raw.json into the app's data files.

  python3 tools/build_atlas.py

Writes app/public/data/atlas.json and app/public/data/definitions.json.
Applies: side correction from geometry, hierarchy id mapping, muscle attachment linking,
TA2 (Terminologia Anatomica 2nd ed.) English->Latin/ID matching, name overrides, landmark QA.
"""
import json, os, re, csv
from collections import defaultdict, Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "build", "atlas_raw.json")
OUT = os.path.join(ROOT, "app", "public", "data")
OVR = os.path.join(ROOT, "tools", "name_overrides.json")
os.makedirs(OUT, exist_ok=True)

raw = json.load(open(RAW))
S = raw["structures"]       # keyed by source name
G = raw["groups"]           # keyed by source name
L = raw["landmarks"]
DEFS = raw["definitions"]
overrides = json.load(open(OVR)) if os.path.exists(OVR) else {}

SUFFIX_RE = re.compile(r"^(.*)\.([a-z0-9]{1,4})$")
def split_name(n):
    m = SUFFIX_RE.match(n)
    return (m.group(1), m.group(2)) if m else (n, "")

# ---------------------------------------------------------------- names
def clean_name(n):
    n = n.strip()
    n = re.sub(r"\s+", " ", n)
    n = n.rstrip(".").strip()
    return n

ORD = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"]
FINGERS = {"first": "thumb", "second": "index finger", "third": "middle finger", "fourth": "ring finger", "fifth": "little finger"}
TOES = {"first": "great toe", "second": "second toe", "third": "third toe", "fourth": "fourth toe", "fifth": "fifth toe"}
REGION = {"C": "cervical", "T": "thoracic", "L": "lumbar"}

def family_rule(n):
    """Deterministic, sibling-consistent names for digit, tooth and vertebra families."""
    m = re.match(r"^(Distal|Middle|Proximal) phalanx of (first|second|third|fourth|fifth) finger of (hand|foot)$", n)
    if m:
        digit = (FINGERS if m.group(3) == "hand" else TOES)[m.group(2)]
        return f"{m.group(1)} phalanx of {digit}"
    m = re.match(r"^(Upper|Lower) (.+?)( tooth)?$", n)
    if m and re.search(r"(incisor|canine|premolar|molar)$", m.group(2)):
        jaw = "Maxillary" if m.group(1) == "Upper" else "Mandibular"
        return f"{jaw} {m.group(2).replace('medial incisor', 'central incisor')}"
    m = re.match(r"^Vertebra ([CTL])(\d{1,2})$", n)
    if m:
        k = int(m.group(2))
        base = f"{ORD[k-1].capitalize()} {REGION[m.group(1)]} vertebra ({m.group(1)}{k})"
        return base.replace("(C7)", "(C7, vertebra prominens)")
    return None

def display_name(n):
    """Family rules, then curated overrides (from the verified review pass), then light cleanup."""
    n0 = clean_name(n)
    fr = family_rule(n0)
    if fr:
        o = overrides.get(n0)
        return fr, ({"display": fr, "latin": o["latin"]} if isinstance(o, dict) and o.get("latin") else {"display": fr})
    o = overrides.get(n0) or overrides.get(n)
    if isinstance(o, dict):
        return o.get("display", n0), o
    if isinstance(o, str):
        return o, {"display": o}
    # non-TA markers: trailing '*' in Z-Anatomy means "not in TA" -> drop the glyph, keep the name
    n1 = n0.replace("*", "").replace("  ", " ").strip()
    n1 = re.sub(r"\(\s*\)", "", n1).strip()
    return n1, None

# ---------------------------------------------------------------- TA2
ta = {}
with open(os.path.join(ROOT, "source", "zanatomy", "TA2.csv"), encoding="utf-8-sig") as f:
    for line in f:
        line = line.strip().strip('"')
        p = line.split(";")
        if len(p) >= 3 and p[0].isdigit():
            key = p[1].strip().lower()
            if key and key not in ta:
                ta[key] = {"ta2": int(p[0]), "latin": p[2].strip()}

def ta_lookup(*names):
    for n in names:
        if not n:
            continue
        k = n.strip().lower()
        if k in ta:
            return ta[k]
    return None

# ---------------------------------------------------------------- sides
# Figure faces -Z in glTF space; figure's RIGHT is at -X.
by_base = defaultdict(dict)
for src, s in S.items():
    base, suf = split_name(src)
    side_char = suf[-1] if suf and suf[-1] in "lr" and (suf in ("l", "r") or suf[0] in "oe") else ""
    s["_sideSrc"] = {"l": "L", "r": "R"}.get(side_char, "")
    s["_key"] = (base, suf[:-1] if side_char else suf)  # pair key: same base & attachment index
    if side_char:
        by_base[s["_key"]][s["_sideSrc"]] = src

side_fixes = []
for key, pair in by_base.items():
    if "L" in pair and "R" in pair:
        l, r = S[pair["L"]], S[pair["R"]]
        lx, rx = l.get("cx"), r.get("cx")
        if lx is None or rx is None:
            continue
        # swapped pair: the '.l' object sits on the right and vice versa
        if lx < -0.004 and rx > 0.004:
            l["side"], r["side"] = "R", "L"
            side_fixes += [pair["L"], pair["R"]]
        else:
            l["side"], r["side"] = "L", "R"
    else:
        (sd, src), = pair.items()
        s = S[src]
        cx = s.get("cx")
        if cx is not None and abs(cx) > 0.01:
            geo = "R" if cx < 0 else "L"
            if geo != sd:
                side_fixes.append(src)
            s["side"] = geo
        else:
            s["side"] = sd

# ---------------------------------------------------------------- ids for groups
gid = {}
for i, src in enumerate(sorted(G)):
    gid[src] = "g%04d" % (i + 1)
sid = {src: s["id"] for src, s in S.items()}

def ref(src):
    if src is None:
        return None
    return sid.get(src) or gid.get(src)

# ---------------------------------------------------------------- groups
groups_out = []
for src, g in G.items():
    name, ov = display_name(g["name"])
    t = ta_lookup(name, g["name"])
    groups_out.append({
        "id": gid[src], "name": name, "parent": ref(g["parent"]), "system": g["system"],
        **({"latin": t["latin"], "ta2": t["ta2"]} if t else {}),
        **({"def": split_name(src)[0]} if split_name(src)[0] in DEFS else {}),
    })

# ---------------------------------------------------------------- structures
muscles_by_base = defaultdict(list)
for src, s in S.items():
    if s["kind"] == "structure" and s["system"] in ("muscular",):
        muscles_by_base[s["base"].strip("()")].append(src)
group_by_name = defaultdict(list)
for src, g in G.items():
    group_by_name[g["name"]].append(src)


def _variants(n):
    n = n.strip("()").strip()
    v = {n, n + " muscle", n + " muscles"}
    for suf in (" muscles", " muscle"):
        if n.endswith(suf):
            v.add(n[: -len(suf)])
    return v

children_of = defaultdict(list)
for _src, _s in S.items():
    children_of[_s["parent"]].append(_src)
for _src, _g in G.items():
    children_of[_g["parent"]].append(_src)

def _descend(gsrc, side):
    out = []
    for c in children_of.get(gsrc, []):
        if c in S:
            if S[c]["kind"] == "structure" and S[c]["system"] == "muscular" and S[c]["side"] in (side, ""):
                out.append(c)
        else:
            out += _descend(c, side)
    return out

muscle_names = defaultdict(list)
for _src, _s in S.items():
    if _s["kind"] == "structure" and _s["system"] in ("muscular", "visceral", "joints"):
        muscle_names[_s["base"].strip("()").strip()].append(_src)

def find_muscles(mb, side):
    vs = _variants(mb)
    t = [m for v in vs for m in muscle_names.get(v, []) if S[m]["side"] in (side, "")]
    if t:
        return t
    for v in vs:
        for gsrc in group_by_name.get(v, []):
            t += _descend(gsrc, side)
    if t:
        return t
    # parts named "<part> of <muscle>" (heads/bellies of a muscle)
    lv = [v.lower() for v in vs]
    for nm, srcs in muscle_names.items():
        low = nm.lower()
        if any(low.endswith(" of " + v) for v in lv) and not low.startswith(("tendon sheath", "bursa", "subtendinous", "superior bursa", "inferior subtendinous")):
            t += [m for m in srcs if S[m]["side"] in (side, "")]
    return t

# Source suffix (.o/.e) and material (Origin-/End-) disagree for these; resolved anatomically.
KIND_FIX = [
    (r"^Sternocostal head of pectoralis major muscle\.e", "origin"),  # arises from sternum & costal cartilages
    (r"^Transverse head of adductor hallucis\.e", "origin"),    # arises from MTP ligaments of toes 3-5
    (r"^Transverse head of adductor hallucis\.o", "insertion"), # inserts via lateral sesamoid
]
for _src, _s in S.items():
    for pat, kind in KIND_FIX:
        if re.match(pat, _src):
            _s["kind"] = kind

structs_out = []
attach_map = defaultdict(list)
unlinked = []
for src, s in S.items():
    if s.get("empty"):
        continue
    name, ov = display_name(s["name"])
    base_def = s["base"] if s["base"] in DEFS else None
    t = ta_lookup(name, s["name"]) or ({"latin": ov["latin"], "ta2": None} if ov and ov.get("latin") else None)
    rec = {
        "id": s["id"], "src": src, "name": name, "side": s["side"], "system": s["system"],
        "kind": s["kind"], "parent": ref(s["parent"]), "regions": s["regions"],
        "mat": s["materials"], "bbox": s.get("bbox"),
    }
    if s["variant"]:
        rec["variant"] = True
    if t:
        rec["latin"] = t["latin"]
        if t["ta2"]:
            rec["ta2"] = t["ta2"]
    if base_def:
        rec["def"] = base_def
    if s["kind"] in ("origin", "insertion"):
        mb = s["attachOf"].strip("()")
        targets = find_muscles(mb, s["side"])
        if not targets:
            unlinked.append(src)
        rec["muscles"] = [S[m]["id"] for m in targets]
        rec["name"] = ("Origin of " if s["kind"] == "origin" else "Insertion of ") + display_name(mb)[0]
        rec["kind"] = s["kind"]
        if not targets:
            rec["name"] = "Attachment of " + display_name(mb)[0]
        for m in targets:
            attach_map[S[m]["id"]].append(s["id"])
    structs_out.append(rec)

by_id_out = {r["id"]: r for r in structs_out}
own_kinds = defaultdict(set)
for r in structs_out:
    if r["kind"] in ("origin", "insertion") and len(r.get("muscles", [])) == 1:
        own_kinds[r["muscles"][0]].add(r["kind"])
attach_map = defaultdict(list)
for r in structs_out:
    if r["kind"] not in ("origin", "insertion"):
        continue
    ms = r.get("muscles", [])
    if len(ms) > 1:
        keep = [m for m in ms if r["kind"] not in own_kinds[m] and not by_id_out[m].get("variant")]
        r["muscles"] = keep or ms
    for m in r["muscles"]:
        attach_map[m].append(r["id"])
for r in structs_out:
    if r["id"] in attach_map:
        r["attach"] = attach_map[r["id"]]

# ---------------------------------------------------------------- synthetic system roots + hierarchy fixes
ROOT_NAMES = {
    "skeletal": "Skeletal system", "joints": "Joints", "muscular": "Muscular system",
    "cardiovascular": "Cardiovascular system", "lymphoid": "Lymphoid organs",
    "nervous": "Nervous system & Sense organs", "visceral": "Visceral systems",
    "regions": "Regions of human body", "insertions": "Muscle attachments",
}
gby = {g["id"]: g for g in groups_out}
sby = {r["id"]: r for r in structs_out}
roots = {}
for sysk, nm in ROOT_NAMES.items():
    existing = [g for g in groups_out if g["parent"] is None and g["name"] == nm]
    if existing:
        roots[sysk] = existing[0]["id"]
    else:
        rid = "r_" + sysk
        groups_out.append({"id": rid, "name": nm, "parent": None, "system": sysk})
        roots[sysk] = rid
gby = {g["id"]: g for g in groups_out}
# any other top-level group hangs under its system root
for g in groups_out:
    if g["parent"] is None and g["id"] not in roots.values():
        sysk = g.get("system") or "regions"
        g["parent"] = roots.get(sysk)
# the heart is not part of the arterial system: lift it (and coronary vessels) to the cardiovascular root
for g in groups_out:
    if g["system"] == "cardiovascular" and g["name"] in ("Heart",):
        g["parent"] = roots["cardiovascular"]
for r in structs_out:
    if r["parent"] is None:
        r["parent"] = roots.get(r["system"])

def chain_names(pid):
    out = []
    seen = set()
    while pid and pid not in seen:
        seen.add(pid)
        n = gby.get(pid) or sby.get(pid)
        if not n:
            break
        out.append(n["name"])
        pid = n["parent"]
    return out

colls = json.load(open(os.path.join(ROOT, "build", "collections.json")))
cset = {k: set(v) for k, v in colls.items()}

def layer_of(r):
    sysk, src = r["system"], r["src"]
    ch = chain_names(r["parent"])
    has = lambda *names: any(n in ch for n in names)
    if sysk == "regions":
        return "hair" if (src in cset["Hairs"] or has("Hairs")) else "skin"
    if sysk == "skeletal":
        if src in cset["Teeth"] or has("Teeth"):
            return "teeth"
        if has("Costal cartilages", "Laryngeal cartilages", "Nasal cartilages") or src in cset["Cartilages"]:
            return "cartilage"
        return "bones"
    if sysk == "joints":
        return "ligaments"
    if sysk == "muscular":
        if has("Fasciae") or src in cset["Fascia"]:
            return "fascia"
        if src in cset["Bursae"] or any(n.startswith("Bursae") for n in ch) or "bursa" in r["name"].lower():
            return "bursae"
        if src in cset["Tendon sheaths"] or any(n.startswith("Tendon sheaths") for n in ch) or r["name"].lower().startswith("tendon sheath"):
            return "sheaths"
        return "muscles"
    if sysk == "cardiovascular":
        if has("Heart", "Arteries of heart", "Cardiac veins") or src in cset["Heart"]:
            return "heart"
        if has("Arterial system"):
            return "arteries"
        return "veins"
    if sysk == "nervous":
        if has("Meninges") or src in cset["Meninges"]:
            return "meninges"
        if has("Brain") or src in cset["Brain"]:
            return "brain"
        if has("Spinal cord"):
            return "spinalcord"
        if has("Sense organs"):
            return "senses"
        return "nerves"
    if sysk == "visceral":
        for key, lay in (("Digestive system", "digestive"), ("Respiratory system", "respiratory"), ("Urinary system", "urinary"),
                         ("Genital systems", "genital"), ("Male genital system", "genital"), ("Female genital system", "genital"),
                         ("Endocrine glands", "endocrine"), ("Abdominopelvic cavity", "serous"), ("Thoracic cavity", "serous")):
            if has(key):
                return lay
        return "digestive"
    if sysk == "lymphoid":
        return "nodes" if has("Lymph nodes") else "lymphorgans"
    if sysk == "insertions":
        return "attachments"
    return sysk

for r in structs_out:
    r["layer"] = r["system"] + "." + layer_of(r)
    if r["src"] in cset["Superficial muscles"]:
        r["superficial"] = True
print("layers", sorted(Counter(r["layer"] for r in structs_out).items()))

# ---------------------------------------------------------------- verified audit fixes (tools/audit_fixes.json)
FIX = json.load(open(os.path.join(ROOT, "tools", "audit_fixes.json")))
sbase = lambda src: re.sub(r"\.[a-z0-9]{1,4}$", "", src)
abase = lambda src: re.sub(r"(\.[oe]\d*)[lr]?$", r"\1", src)
by_base = defaultdict(list)
for r in structs_out:
    by_base[sbase(r["src"])].append(r)
def nodes_named(n):
    return [g for g in groups_out if g["name"] == n] + [r for r in structs_out if r["name"] == n]
renamed, fix_missing = {}, []
for f in FIX["records"]:
    targets = by_base.get(f["src"], [])
    if not targets:
        fix_missing.append(f["src"])
    for r in targets:
        fld, val = f["field"], f["value"]
        if fld == "name":
            renamed[r["name"]] = val
            r["name"] = val
        elif fld == "latin":
            r["latin"] = val
        elif fld == "layer":
            r["layer"] = val
        elif fld == "side":
            b = r.get("bbox")
            cx = (b[0][0] + b[1][0]) / 2 if b else 0
            r["side"] = "" if val == "" else ("R" if cx < -0.004 else "L" if cx > 0.004 else val)
        elif fld == "parent":
            cands = nodes_named(val)
            if not cands and val in FIX.get("new_groups", {}):
                ng = FIX["new_groups"][val]
                like = nodes_named(ng["like"])[0]
                g = {"id": "gx%03d" % len([x for x in groups_out if x["id"].startswith("gx")]), "name": val, "parent": like["parent"], "system": like.get("system"), "latin": ng.get("latin")}
                groups_out.append(g)
                gby[g["id"]] = g
                cands = [g]
            if not cands:
                fix_missing.append(f["src"] + " -> " + val)
                continue
            same = [c for c in cands if c.get("side", "") in (r["side"], "")] or cands
            if same[0]["id"] != r["id"]:
                r["parent"] = same[0]["id"]
for r in structs_out:
    if r["kind"] not in ("origin", "insertion"):
        continue
    f = FIX["attachments"].get(abase(r["src"]))
    if not f:
        continue
    if "kind" in f:
        r["kind"] = f["kind"]
    if "muscles" in f:
        ids = []
        for mn in f["muscles"]:
            ms = [m for m in structs_out if m["name"] == mn and m["kind"] == "structure" and m["side"] in (r["side"], "")]
            if not ms:
                fix_missing.append("muscle " + mn)
            ids += [m["id"] for m in ms]
        r["muscles"] = ids
# rebuild muscle -> attachment links and attachment names
sby = {r["id"]: r for r in structs_out}
for r in structs_out:
    r.pop("attach", None)
for r in structs_out:
    if r["kind"] not in ("origin", "insertion"):
        continue
    for m in r.get("muscles", []):
        sby[m].setdefault("attach", []).append(r["id"])
    mnames = sorted({sby[m]["name"] for m in r.get("muscles", [])})
    old = re.sub(r"^(Origin|Insertion|Attachment) of ", "", r["name"])
    subj = mnames[0] if len(mnames) == 1 else renamed.get(old, old)
    r["name"] = ("Attachment of " if not r.get("muscles") else "Origin of " if r["kind"] == "origin" else "Insertion of ") + subj
# list attachments superior -> inferior (ribs, vertebrae and phalanges then read in anatomical order)
for r in structs_out:
    if r.get("attach"):
        r["attach"].sort(key=lambda i: -((sby[i]["bbox"][0][1] + sby[i]["bbox"][1][1]) / 2 if sby[i].get("bbox") else 0))
print("audit fixes applied", len(FIX["records"]), "records;", "missing", fix_missing)

# ---------------------------------------------------------------- landmarks
host_side = {s["id"]: s["side"] for s in S.values()}
lms_out = []
dropped = []
for lm in L:
    snap = lm.get("snap")
    anchor = lm["anchor"]
    if snap is not None and snap > 0.025:
        dropped.append((lm["src"], round(snap * 1000, 1)))
        continue
    if snap is not None and snap > 0.003:
        anchor = lm["anchorRaw"]  # foramina/cavities: the leader points into the space, keep it
    name, ov = display_name(lm["name"])
    if name.lower() == (sby.get(lm["host"], {}).get("name") or "").lower():
        continue  # the bone's own name label, redundant with the selection callout
    t = ta_lookup(name, lm["name"]) or ({"latin": ov["latin"], "ta2": None} if ov and ov.get("latin") else None)
    rec = {
        "id": lm["id"], "name": name, "host": lm["host"], "side": host_side.get(lm["host"], ""),
        "p": anchor, "n": lm.get("normal"),
    }
    if lm["variant"]:
        rec["variant"] = True
    if t:
        rec["latin"] = t["latin"]
        if t["ta2"]:
            rec["ta2"] = t["ta2"]
    b = split_name(lm["src"])[0]
    if b in DEFS:
        rec["def"] = b
    lms_out.append(rec)

# ---------------------------------------------------------------- definitions
def clean_def(txt):
    lines = [l.rstrip() for l in txt.replace("\r", "").split("\n")]
    # drop leading blank lines + the ALL-CAPS title
    while lines and not lines[0].strip():
        lines.pop(0)
    if lines and lines[0].strip().upper() == lines[0].strip() and len(lines[0].strip()) < 120:
        lines.pop(0)
    url = None
    body = []
    for l in lines:
        st = l.strip()
        if re.match(r"^https?://\S+$", st):
            url = st
            continue
        body.append(st)
    text = "\n".join(body)
    text = re.sub(r"\(\s*[,;]\s*", "(", text)
    text = re.sub(r"\(\s*\)", "", text)
    text = re.sub(r"[ \t]+([,.;:])", r"\1", text)
    text = re.sub(r"[ \t]{2,}", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    # split into sections on '== Heading =='
    sections = []
    cur = {"h": None, "p": []}
    for para in re.split(r"\n\s*\n", text):
        para = para.strip()
        if not para:
            continue
        m = re.match(r"^=+\s*(.*?)\s*=+$", para)
        if m:
            if cur["p"]:
                sections.append(cur)
            cur = {"h": m.group(1), "p": []}
            continue
        cur["p"].append(para.replace("\n", " "))
    if cur["p"]:
        sections.append(cur)
    return {"s": sections, "url": url}

used = set(r.get("def") for r in structs_out) | set(r.get("def") for r in lms_out) | set(g.get("def") for g in groups_out)
defs_out = {k: clean_def(v) for k, v in DEFS.items() if k in used}

# Reviewed corrections (tools/definition_fixes.json): articles about the wrong subject are dropped or swapped for the
# right one, and sections that are not human anatomy (other species, etymology, culture) are left out.
DFIX = json.load(open(os.path.join(ROOT, "tools", "definition_fixes.json")))
skip_headings = set(DFIX["drop_headings"])
for k, (old, new) in DFIX["replace"].items():
    first = defs_out[k]["s"][0]["p"]
    assert old in first[0], k
    first[0] = first[0].replace(old, new)
def is_title(p):
    """Leftover article titles ("/CIRCLE OF WILLIS"), editor's notes and stray characters before the text."""
    return len(p) < 2 or p.startswith("!") or (not p.startswith("-") and not re.search(r"[a-z]", p))
for k in list(defs_out):
    d = defs_out[k]
    d["s"] = [x for x in d["s"] if x["h"] not in skip_headings]
    if d["s"]:
        body = d["s"][0]["p"]
        while body and is_title(body[0]):
            body.pop(0)
    for x in d["s"]:
        x["p"] = [p for p in x["p"] if not p.startswith("== ")]
    d["s"] = [x for x in d["s"] if x["p"]]
    if not d["s"] or k in DFIX["drop"]:
        del defs_out[k]
remap = {k: v for k, v in DFIX["use"].items() if v in defs_out}
for r in structs_out + groups_out + lms_out:
    if r.get("def") in remap:
        r["def"] = remap[r["def"]]
    if r.get("def") and r["def"] not in defs_out:
        del r["def"]
for k in remap:
    defs_out.pop(k, None)

atlas = {
    "version": 1,
    "units": "m",
    "up": "y",
    "facing": "-z",
    "systems": raw["stats"],
    "groups": groups_out,
    "structures": structs_out,
    "landmarks": lms_out,
}
json.dump(atlas, open(os.path.join(OUT, "atlas.json"), "w"), separators=(",", ":"))
json.dump(defs_out, open(os.path.join(OUT, "definitions.json"), "w"), separators=(",", ":"))

print("structures", len(structs_out), "groups", len(groups_out), "landmarks", len(lms_out), "defs", len(defs_out))
print("side fixes", len(side_fixes), side_fixes[:60])
print("dropped landmarks", dropped)
print("unlinked attachments", len(unlinked), unlinked[:40])
print("TA2 matched structures", sum(1 for r in structs_out if "ta2" in r), "/", len(structs_out))
print("TA2 matched landmarks", sum(1 for r in lms_out if "ta2" in r), "/", len(lms_out))
print("sizes KB", os.path.getsize(os.path.join(OUT, "atlas.json")) // 1024, os.path.getsize(os.path.join(OUT, "definitions.json")) // 1024)
