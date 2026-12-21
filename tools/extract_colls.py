import bpy, json, sys
out = sys.argv[sys.argv.index("--") + 1]
res = {}
for name in ["Superficial muscles", "Fascia", "Bursae", "Tendon sheaths", "Cartilages", "Teeth", "Heart", "Meninges", "Peritoneal structures", "Lymphoid system", "Neo-cortex", "Brain", "Eye*", "Hairs"]:
    c = bpy.data.collections.get(name)
    if c: res[name] = [o.name for o in c.all_objects]
json.dump(res, open(out, "w"))
print("OK", {k: len(v) for k, v in res.items()})
