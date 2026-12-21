import bpy
from collections import Counter
D = bpy.data
dg = bpy.context.evaluated_depsgraph_get()
SYS = [c for c in bpy.context.scene.collection.children if c.name[:1].isdigit()]
sysof = {}
for c in SYS:
    for o in c.all_objects:
        sysof.setdefault(o.name, []).append(c.name)
print("multi-system objs", sum(1 for v in sysof.values() if len(v) > 1), [ (k,v) for k,v in sysof.items() if len(v)>1][:10])
nosys = [o for o in D.objects if o.name not in sysof]
print("no-system objs", len(nosys), Counter(o.type for o in nosys), [o.name for o in nosys][:30])

print("== evaluated .j endpoints")
for n in ["Acetabular fossa.j", "Greater trochanter.j", "Lesser trochanter.j", "Head of femur.j", "Medial epicondyle of humerus.j", "Mastoid process.j"]:
    o = D.objects.get(n)
    if not o: print(n, "missing"); continue
    e = o.evaluated_get(dg); m = e.to_mesh()
    print(n, [tuple(round(x, 4) for x in (o.matrix_world @ v.co)) for v in m.vertices], "hook targets", [md.object and md.object.name for md in o.modifiers if md.type == 'HOOK'])
    e.to_mesh_clear()

print("== .i meshes")
for o in [o for o in D.objects if o.name.endswith('.i')][:15]:
    print(o.name, o.type, o.parent and o.parent.name, len(o.data.vertices), [s.material and s.material.name for s in o.material_slots][:2], sysof.get(o.name), o.hide_viewport, o.hide_get())
print("== .g meshes", [(o.name, sysof.get(o.name)) for o in D.objects if o.type == 'MESH' and o.name.endswith('.g')])
print("== .st fonts", [(o.name, o.parent and o.parent.name) for o in D.objects if o.name.endswith('.st')])
print("== ? names", [(o.name, o.type, o.parent and o.parent.name) for o in D.objects if '?' in o.name])
print("== hidden meshes/curves (hide_viewport or hide_get)")
hid = [o for o in D.objects if o.type in ('MESH', 'CURVE') and not o.name.endswith('.j') and (o.hide_viewport or o.hide_get())]
print(len(hid), Counter(tuple(sysof.get(o.name, ['none'])) for o in hid))
print([o.name for o in hid][:80])
print("== system x suffix for MESH/CURVE")
cnt = Counter()
for o in D.objects:
    if o.type not in ('MESH', 'CURVE'): continue
    s = o.name.rsplit('.', 1)[1] if '.' in o.name[-5:] else ''
    cnt[(tuple(sysof.get(o.name, ['none'])), s if s in ('l', 'r', '', 'j', 'i', 'g') else 'attach')] += 1
for k, v in sorted(cnt.items()): print(' ', k, v)
print("== texts with no object", len([t for t in D.texts]))
names = set()
for o in D.objects:
    b = o.name.rsplit('.', 1)[0] if '.' in o.name[-5:] else o.name
    names.add(b)
print("texts matching an object base name", sum(1 for t in D.texts if t.name in names))
missing = [o.name for o in D.objects if o.type in ('MESH','CURVE') and not o.name.endswith('.j') and (o.name.rsplit('.',1)[0] if '.' in o.name[-5:] else o.name) not in D.texts]
print("mesh/curve without text", len(missing), missing[:40])
print("== regions collections")
md = bpy.data.collections.get("Main divisions")
for c in md.children: print(' ', c.name, len(c.all_objects))
print("== curve radius sample")
o = D.objects['Femoral artery.r']
print([round(p.radius, 3) for p in o.data.splines[0].bezier_points][:10] if o.data.splines[0].type == 'BEZIER' else [round(p.radius, 3) for p in o.data.splines[0].points][:10], o.data.splines[0].type)
o = D.objects['Abdominal aorta']
sp = o.data.splines[0]
print('aorta', sp.type, [round(p.radius, 3) for p in (sp.bezier_points if sp.type == 'BEZIER' else sp.points)][:10], o.data.bevel_depth, tuple(round(x,3) for x in o.dimensions))
e = o.evaluated_get(dg); m = e.to_mesh(); print('aorta eval verts', len(m.vertices), 'polys', len(m.polygons)); e.to_mesh_clear()
