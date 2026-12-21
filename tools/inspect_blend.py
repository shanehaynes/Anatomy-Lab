"""Inspect Z-Anatomy Startup.blend structure. Run: blender -b Startup.blend --python inspect_blend.py -- out.json"""
import bpy, json, sys
from collections import Counter

out = sys.argv[sys.argv.index("--") + 1]

def coll_tree(c, depth=0):
    return {
        "name": c.name,
        "n_objects": len(c.objects),
        "types": dict(Counter(o.type for o in c.objects)),
        "sample": [o.name for o in list(c.objects)[:8]],
        "children": [coll_tree(ch, depth + 1) for ch in c.children],
    }

scene = bpy.context.scene
data = {
    "scenes": [s.name for s in bpy.data.scenes],
    "n_objects": len(bpy.data.objects),
    "types": dict(Counter(o.type for o in bpy.data.objects)),
    "n_meshes": len(bpy.data.meshes),
    "n_materials": len(bpy.data.materials),
    "texts": [(t.name, len(t.as_string())) for t in bpy.data.texts][:50],
    "n_texts": len(bpy.data.texts),
    "tree": coll_tree(scene.collection),
}
# custom props sample
props = Counter()
for o in bpy.data.objects:
    for k in o.keys():
        props[k] += 1
data["custom_props"] = dict(props)
mesh_objs = [o for o in bpy.data.objects if o.type == "MESH"]
data["total_verts"] = sum(len(o.data.vertices) for o in mesh_objs)
data["total_polys"] = sum(len(o.data.polygons) for o in mesh_objs)
data["modifiers"] = dict(Counter(m.type for o in bpy.data.objects for m in o.modifiers))
data["font_objs_sample"] = [(o.name, (lambda b: b)(getattr(o.data,"name","")), o.parent.name if o.parent else None) for o in bpy.data.objects if o.type == "FONT"][:30]
data["mesh_sample"] = [(o.name, len(o.data.vertices), o.parent.name if o.parent else None, [m.name for m in o.material_slots][:2]) for o in mesh_objs[:60]]
data["empties_sample"] = [(o.name, o.parent.name if o.parent else None, len(o.children)) for o in bpy.data.objects if o.type == "EMPTY"][:40]
data["curve_sample"] = [(o.name, o.parent.name if o.parent else None) for o in bpy.data.objects if o.type == "CURVE"][:40]
with open(out, "w") as f:
    json.dump(data, f, indent=1)
print("DONE", out)
