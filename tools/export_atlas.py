"""Export Z-Anatomy Startup.blend into per-system GLBs + metadata JSON.

Run:
  blender -b source/zanatomy/Z-Anatomy/Startup.blend --python tools/export_atlas.py -- <out_dir>

Output:
  <out_dir>/raw/<system_key>.glb   world-space baked meshes, one node per structure (node name = structure id)
  <out_dir>/atlas_raw.json         structures, hierarchy, landmarks, attachments, definitions
Coordinates in JSON are converted to glTF Y-up: (x, y, z)_blender -> (x, z, -y).
"""
import bpy, bmesh, json, os, re, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1]
os.makedirs(os.path.join(OUT, "raw"), exist_ok=True)
D = bpy.data
scene = bpy.context.scene

SYSTEMS = {
    "1: Skeletal system": "skeletal",
    "2: Muscular insertions": "insertions",
    "3: Joints": "joints",
    "4: Muscular system": "muscular",
    "5: Cardiovascular system": "cardiovascular",
    "6: Lymphoid organs": "lymphoid",
    "7: Nervous system & Sense organs": "nervous",
    "8: Visceral systems": "visceral",
    "9: Regions of human body": "regions",
}
REGION_COLLS = ["Head", "Neck", "Trunk", "Left upper limb", "Right upper limb", "Left hand", "Right hand",
                "Left lower limb", "Right lower limb", "Left foot", "Right foot"]

SUFFIX_RE = re.compile(r"^(.*)\.([a-z0-9]{1,4})$")


def split_name(name):
    """'Femur.r' -> ('Femur', 'r'); 'Adductor pollicis.e1l' -> ('Adductor pollicis', 'e1l'); 'Heart' -> ('Heart', '')"""
    m = SUFFIX_RE.match(name)
    if m:
        return m.group(1), m.group(2)
    return name, ""


def yup(v):
    return [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]


def clean_display(base):
    base = base.strip()
    variant = base.startswith("(") and base.endswith(")")
    if variant:
        base = base[1:-1]
    base = base.rstrip("'").strip()
    return base, variant


def side_of(suffix):
    if suffix in ("l",) or (len(suffix) > 1 and suffix.endswith("l") and suffix[0] in "oe"):
        return "L"
    if suffix in ("r",) or (len(suffix) > 1 and suffix.endswith("r") and suffix[0] in "oe"):
        return "R"
    return ""


# ---------- system membership
sys_of = {}
for coll in scene.collection.children:
    key = SYSTEMS.get(coll.name)
    if not key:
        continue
    for o in coll.all_objects:
        sys_of[o.name] = key

region_of = {}
for rn in REGION_COLLS:
    c = D.collections.get(rn)
    if not c:
        continue
    for o in c.all_objects:
        region_of.setdefault(o.name, []).append(rn)

# ---------- reduce curve tessellation a bit (keeps anatomical radius)
for o in D.objects:
    if o.type == "CURVE":
        cu = o.data
        cu.bevel_resolution = min(cu.bevel_resolution, 2)  # 8-sided tubes
        cu.resolution_u = min(cu.resolution_u, 4)
# subdivision: keep one level only on coarse meshes; dense scans are already smooth
for o in D.objects:
    if o.type == "MESH":
        for m in o.modifiers:
            if m.type == "SUBSURF":
                m.levels = 1 if len(o.data.polygons) < 1500 else 0

dg = bpy.context.evaluated_depsgraph_get()
dg.update()


def mat_names(o):
    return [s.material.name if s.material else "" for s in o.material_slots]


# ---------- choose exportable structures
def exportable(o):
    if o.type not in ("MESH", "CURVE"):
        return False
    if o.name not in sys_of:
        return False
    base, suf = split_name(o.name)
    if suf in ("j", "i", "g"):
        return False
    return True


structures = {}
export_sets = {k: [] for k in SYSTEMS.values()}

for o in D.objects:
    if not exportable(o):
        continue
    base, suf = split_name(o.name)
    display, variant = clean_display(base)
    if "?" in base:
        # unnamed sub-branch in source: label as its parent structure
        p = o.parent
        pb, _ = split_name(p.name) if p else ("Unnamed", "")
        display, _ = clean_display(pb)
        variant = True
    sysk = sys_of[o.name]
    kind = "structure"
    attach_of = None
    if sysk == "insertions" or (suf and suf[0] in "oe" and len(suf) >= 2):
        kind = "origin" if suf.startswith("o") else "insertion"
        attach_of = base
    structures[o.name] = {
        "id": "s%04d" % (len(structures) + 1),
        "src": o.name,
        "name": display,
        "base": base,
        "side": side_of(suf),
        "variant": variant,
        "system": sysk,
        "kind": kind,
        "attachOf": attach_of,
        "parent": o.parent.name if o.parent else None,
        "regions": region_of.get(o.name, []),
        "materials": mat_names(o),
        "objType": o.type,
        "hiddenInSource": bool(o.hide_viewport or o.hide_get()),
    }
    export_sets[sysk].append(o)

# ---------- group nodes (.g fonts and any non-exported parents) for the hierarchy
groups = {}


def ensure_group(obj):
    if obj is None:
        return None
    if obj.name in structures:
        return obj.name
    if obj.name in groups:
        return obj.name
    base, suf = split_name(obj.name)
    display, _ = clean_display(base)
    groups[obj.name] = {"id": obj.name, "name": display, "parent": None, "system": sys_of.get(obj.name)}
    groups[obj.name]["parent"] = ensure_group(obj.parent)
    return obj.name


for sid, s in structures.items():
    o = D.objects[sid]
    s["parent"] = ensure_group(o.parent)

# ---------- bake meshes per system
export_root = D.collections.new("__EXPORT__")
scene.collection.children.link(export_root)
stats = {}
baked = {}
for sysk, objs in export_sets.items():
    coll = D.collections.new("__EXPORT__" + sysk)
    export_root.children.link(coll)
    tri_total = 0
    for o in objs:
        ev = o.evaluated_get(dg)
        try:
            me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=False, depsgraph=dg)
        except Exception as e:
            print("FAILED", o.name, e)
            continue
        if me is None or len(me.polygons) == 0:
            print("EMPTY", o.name)
            structures[o.name]["empty"] = True
            continue
        mw = o.matrix_world.copy()
        me.transform(mw)
        if mw.determinant() < 0:
            me.flip_normals()
        # drop UVs / attributes we don't need
        while me.uv_layers:
            me.uv_layers.remove(me.uv_layers[0])
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bm.to_mesh(me)
        bm.free()
        tri_total += len(me.polygons)
        # bbox / centroid in y-up
        xs = [v.co for v in me.vertices]
        mn = Vector((min(v.x for v in xs), min(v.y for v in xs), min(v.z for v in xs)))
        mx = Vector((max(v.x for v in xs), max(v.y for v in xs), max(v.z for v in xs)))
        s = structures[o.name]
        a, b = yup(mn), yup(mx)
        s["bbox"] = [[min(a[i], b[i]) for i in range(3)], [max(a[i], b[i]) for i in range(3)]]
        s["tris"] = len(me.polygons)
        s["cx"] = round(sum(v.co.x for v in me.vertices) / len(me.vertices), 5)
        me.name = s["id"]
        no = D.objects.new(s["id"], me)
        baked[o.name] = no
        coll.objects.link(no)
        # keep materials (names drive the palette in-app)
        for i, slot in enumerate(o.material_slots):
            if i < len(me.materials):
                me.materials[i] = slot.material
    stats[sysk] = {"objects": len(coll.objects), "tris": tri_total}
    print("SYSTEM", sysk, stats[sysk])

# ---------- landmarks (after baking: snap anchors to host surface, mirror to opposite side)
from mathutils.bvhtree import BVHTree
_bvh = {}
def bvh_for(src_name):
    if src_name not in _bvh:
        ob = baked.get(src_name)
        if ob is None:
            _bvh[src_name] = None
        else:
            me = ob.data  # baked, already world-space
            _bvh[src_name] = BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
    return _bvh[src_name]

def mirrored_host(src_name):
    base, suf = split_name(src_name)
    if suf not in ("l", "r"):
        return None
    other = base + "." + ("l" if suf == "r" else "r")
    if other not in structures or other not in baked:
        return None
    a, b = structures[src_name].get("bbox"), structures[other].get("bbox")
    if not a or not b:
        return None
    # mirror check: x-extents negate, y/z extents equal (1.5 mm tolerance)
    tol = 0.0015
    ok = abs(a[0][0] + b[1][0]) < tol and abs(a[1][0] + b[0][0]) < tol and all(abs(a[i][j] - b[i][j]) < tol for i in (0, 1) for j in (1, 2))
    return other if ok else None

landmarks = []
lm_n = 0
for o in D.objects:
    if o.type != "FONT":
        continue
    base, suf = split_name(o.name)
    if suf != "t":
        continue  # '.s' are left copies whose leaders are broken in source; regenerated by mirroring
    host = o.parent
    if host is None or host.name not in structures or host.name not in baked:
        continue
    leader = None
    for ch in o.children:
        b2, s2 = split_name(ch.name)
        if s2 == "j" and ch.type == "MESH":
            leader = ch
            break
    label_pos = o.matrix_world.translation.copy()
    anchor = None
    if leader is not None:
        ev = leader.evaluated_get(dg)
        me = ev.to_mesh()
        pts = [leader.matrix_world @ v.co for v in me.vertices]
        ev.to_mesh_clear()
        if len(pts) >= 2:
            pts.sort(key=lambda p: (p - label_pos).length)
            anchor = pts[-1]
    if anchor is None:
        anchor = label_pos.copy()
    anchor_raw = anchor.copy()
    tree = bvh_for(host.name)
    snap_dist = None
    normal = None
    if tree is not None:
        loc, nrm, idx, dist = tree.find_nearest(anchor)
        if loc is not None:
            snap_dist = dist
            anchor = loc
            normal = nrm
    display, variant = clean_display(base)
    hs = structures[host.name]
    def emit(host_src, anc, lab, nrm, mirrored, raw):
        global lm_n
        lm_n += 1
        landmarks.append({
            "id": "m%04d" % lm_n,
            "src": o.name,
            "name": display,
            "variant": variant,
            "host": structures[host_src]["id"],
            "side": structures[host_src]["side"],
            "anchor": yup(anc),
            "anchorRaw": yup(raw),
            "label": yup(lab),
            "normal": yup(nrm) if nrm is not None else None,
            "snap": round(snap_dist, 5) if snap_dist is not None else None,
            "mirrored": mirrored,
        })
    emit(host.name, anchor, label_pos, normal, False, anchor_raw)
    other = mirrored_host(host.name)
    if other:
        m = lambda v: Vector((-v.x, v.y, v.z))
        emit(other, m(anchor), m(label_pos), m(normal) if normal is not None else None, True, m(anchor_raw))

# ---------- definitions
defs = {}
needed = set(s["base"] for s in structures.values()) | set(split_name(lm["src"])[0] for lm in landmarks) | set(split_name(g)[0] for g in groups)
for t in D.texts:
    if t.name not in needed:
        continue
    try:
        txt = t.as_string()
    except Exception:
        continue
    defs[t.name] = txt

# hide everything else from export by exporting per collection
for sysk in export_sets:
    coll = D.collections["__EXPORT__" + sysk]
    lc = bpy.context.view_layer.layer_collection.children["__EXPORT__"].children["__EXPORT__" + sysk]
    bpy.context.view_layer.active_layer_collection = lc
    path = os.path.join(OUT, "raw", sysk + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_active_collection=True,
        use_active_collection_with_nested=False,
        use_selection=False,
        use_visible=False,
        export_apply=False,
        export_yup=True,
        export_texcoords=False,
        export_normals=True,
        export_materials="EXPORT",
        export_extras=False,
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_cameras=False,
        export_lights=False,
    )
    print("WROTE", path, os.path.getsize(path))

with open(os.path.join(OUT, "atlas_raw.json"), "w") as f:
    json.dump({"structures": structures, "groups": groups, "landmarks": landmarks, "definitions": defs, "stats": stats}, f)
print("DONE", len(structures), "structures", len(groups), "groups", len(landmarks), "landmarks", len(defs), "defs")
