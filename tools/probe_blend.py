"""Deeper probe of conventions. blender -b Startup.blend --python probe_blend.py"""
import bpy
from collections import Counter

D = bpy.data
def body(o):
    try:
        return o.data.body
    except Exception:
        try:
            return bytes(o.data.body_format and b"" or b"").decode()
        except Exception:
            return "<undecodable>"

print("=== TEXT samples")
for n in ["Femur", "Biceps brachii", "Hip bone", "Acetabular fossa", "Heart", "Abducens nerve (VI)", "Pectoralis major muscle"]:
    t = D.texts.get(n)
    print("--", n, "->", (t.as_string()[:600] if t else None))
print("text names sample:", [t.name for t in list(D.texts)[200:240]])

print("=== suffix stats")
suf = Counter()
for o in D.objects:
    n = o.name
    s = n.rsplit(".", 1)[1] if "." in n[-4:] else ""
    suf[(o.type, s)] += 1
print(sorted(suf.items(), key=lambda x: -x[1])[:60])

print("=== visibility")
print("hide_viewport", Counter(o.hide_viewport for o in D.objects), "hide_render", Counter(o.hide_render for o in D.objects), "hide_get", Counter(o.hide_get() for o in bpy.context.view_layer.objects))
def lc_walk(lc, d=0):
    if d < 2:
        print("  " * d, lc.name, "exclude", lc.exclude, "hidden", lc.hide_viewport, "coll_hide", lc.collection.hide_viewport, lc.collection.hide_render)
    for c in lc.children:
        lc_walk(c, d + 1)
lc_walk(bpy.context.view_layer.layer_collection)

print("=== Femur.r object")
for n in ["Femur.r", "Acetabular fossa.t", "Acetabular fossa.j", "Biceps brachii.r", "Biceps brachii muscle.r", "Heart", "Right atrium", "Abducens nerve (VI).r", "Skin", "Gluteal region.r", "Femoral artery.r", "Hip bone.r"]:
    o = D.objects.get(n)
    if not o:
        print(n, "MISSING"); continue
    print(n, o.type, "parent", o.parent and o.parent.name, "colls", [c.name for c in o.users_collection], "mods", [(m.type, getattr(m, 'levels', None), getattr(m, 'render_levels', None)) for m in o.modifiers],
          "mats", [s.material and s.material.name for s in o.material_slots], "props", {k: (o[k] if isinstance(o[k], (int, float, str)) else type(o[k]).__name__) for k in o.keys()},
          "loc", tuple(round(v, 3) for v in o.matrix_world.translation), "dims", tuple(round(v, 3) for v in o.dimensions), "children", [c.name for c in o.children][:12])
    if o.type == "MESH":
        print("   verts", len(o.data.vertices), "polys", len(o.data.polygons))
    if o.type == "CURVE":
        c = o.data
        print("   curve bevel_depth", c.bevel_depth, "bevel_obj", c.bevel_object, "res", c.resolution_u, "bevel_res", c.bevel_resolution, "splines", len(c.splines), "taper", c.taper_object, "extrude", c.extrude)
    if o.type == "FONT":
        print("   font size", o.data.size, "body?", body(o)[:80])

print("=== materials")
for m in list(D.materials)[:200]:
    col = tuple(round(x, 3) for x in m.diffuse_color)
    bsdf = None
    if m.use_nodes and m.node_tree:
        for nd in m.node_tree.nodes:
            if nd.type == "BSDF_PRINCIPLED":
                bsdf = tuple(round(x, 3) for x in nd.inputs["Base Color"].default_value)
    print(" ", m.name, col, bsdf, m.blend_method if hasattr(m, 'blend_method') else '')

print("=== j mesh sample")
for o in [o for o in D.objects if o.name.endswith(".j")][:5]:
    print(o.name, [tuple(round(x, 3) for x in (o.matrix_world @ v.co)) for v in o.data.vertices], "parent", o.parent and o.parent.name, "mods", [m.type for m in o.modifiers])
print("=== t font sample")
for o in [o for o in D.objects if o.name.endswith(".t")][:5]:
    print(o.name, tuple(round(x, 3) for x in o.matrix_world.translation), "parent", o.parent and o.parent.name, "children", [c.name for c in o.children])

print("=== big meshes")
ms = sorted([o for o in D.objects if o.type == "MESH"], key=lambda o: -len(o.data.polygons))[:25]
for o in ms:
    print(" ", o.name, len(o.data.polygons), [m.type for m in o.modifiers], [c.name for c in o.users_collection][:2])
print("=== subsurf levels", Counter((m.levels, m.render_levels) for o in D.objects for m in o.modifiers if m.type == "SUBSURF"))
print("=== objects w/o system collection")
sys_names = [c.name for c in bpy.context.scene.collection.children if c.name[0].isdigit()]
print(sys_names)
