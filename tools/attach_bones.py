"""Find the bone (or ligament) each muscle-attachment patch actually lies on, by geometry.

Run:
  blender -b source/zanatomy/Z-Anatomy/Startup.blend --python tools/attach_bones.py -- build/attach_bones.json

Blender parenting of attachment patches is unreliable, so the host shown in the app is the skeletal/joint
structure whose surface is nearest to most of the patch's vertices.
"""
import bpy, json, sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree

OUT = sys.argv[sys.argv.index("--") + 1]
D = bpy.data
scene = bpy.context.scene
dg = bpy.context.evaluated_depsgraph_get()

def coll_objs(name):
    c = next((c for c in scene.collection.children if c.name == name), None)
    return [o for o in c.all_objects if o.type in ("MESH", "CURVE")] if c else []

def world_mesh(o):
    ev = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=False, depsgraph=dg)
    if me is None:
        return None
    me.transform(o.matrix_world)
    return me

hosts = []
for o in coll_objs("1: Skeletal system") + coll_objs("3: Joints"):
    base = o.name.rsplit(".", 1)
    if len(base) == 2 and base[1] in ("j", "i", "g", "t"):
        continue
    me = world_mesh(o)
    if not me or not me.polygons:
        continue
    vs = [v.co.copy() for v in me.vertices]
    mn = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs))) - Vector((0.012,) * 3)
    mx = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs))) + Vector((0.012,) * 3)
    hosts.append((o.name, BVHTree.FromPolygons(vs, [tuple(p.vertices) for p in me.polygons]), mn, mx))
    bpy.data.meshes.remove(me)
print("hosts", len(hosts))

res = {}
for o in coll_objs("2: Muscular insertions"):
    me = world_mesh(o)
    if not me or not me.vertices:
        continue
    vs = [v.co.copy() for v in me.vertices]
    bpy.data.meshes.remove(me)
    step = max(1, len(vs) // 48)
    samples = vs[::step]
    votes, dsum = {}, {}
    for p in samples:
        best, bd = None, 1e9
        for name, bvh, mn, mx in hosts:
            if not (mn.x <= p.x <= mx.x and mn.y <= p.y <= mx.y and mn.z <= p.z <= mx.z):
                continue
            hit = bvh.find_nearest(p)
            if hit[0] is not None and hit[3] < bd:
                best, bd = name, hit[3]
        if best is not None and bd < 0.006:
            votes[best] = votes.get(best, 0) + 1
            dsum[best] = dsum.get(best, 0) + bd
    if votes:
        ranked = sorted(votes, key=lambda k: (-votes[k], dsum[k] / votes[k]))
        top = ranked[0]
        res[o.name] = {
            "host": top,
            "frac": round(votes[top] / len(samples), 3),
            "dist": round(dsum[top] / votes[top] * 1000, 2),
            "others": [[k, votes[k]] for k in ranked[1:4]],
            "parent": o.parent.name if o.parent else None,
        }
    else:
        res[o.name] = {"host": None, "parent": o.parent.name if o.parent else None}
json.dump(res, open(OUT, "w"), indent=1)
print("attachments", len(res), "unhosted", sum(1 for r in res.values() if not r["host"]))
