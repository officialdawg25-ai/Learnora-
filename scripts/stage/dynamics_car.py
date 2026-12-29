# Learnora science stage: the dynamics car for PL-05 (Newton's second law), modelled in Blender.
# Run headless:  blender -b --factory-startup -P scripts/stage/dynamics_car.py -- <out.glb>
# Units are metres. Front of the car is +X (towards the pulley). Objects are named by role so the
# app can give each its library material (paint, glass, chrome, steel, rubber, plastic, light) and
# spin the four wheel groups. Materials here are placeholders for the export; the app replaces them.
import bpy, bmesh, sys, math
from mathutils import Vector

out = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'dynamics-car.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
MATS = {}
# Base values for the export (linear colour, metallic, roughness); the app's material library refines them.
PBR = {'paint': ((0.62, 0.06, 0.03), 0.0, 0.32), 'glass': ((0.01, 0.015, 0.02), 0.0, 0.05), 'chrome': ((0.9, 0.9, 0.9), 1.0, 0.12),
       'steel': ((0.55, 0.56, 0.58), 1.0, 0.35), 'rubber': ((0.02, 0.02, 0.02), 0.0, 0.85), 'hub': ((0.8, 0.8, 0.76), 0.0, 0.4),
       'plastic_dark': ((0.03, 0.03, 0.03), 0.0, 0.55), 'lamp_head': ((0.95, 0.93, 0.85), 0.0, 0.1), 'lamp_tail': ((0.6, 0.02, 0.02), 0.0, 0.2)}
def mat(name):
    if name not in MATS:
        m = bpy.data.materials.new(name); m.use_nodes = True; MATS[name] = m
        col, metal, rough = PBR[name]
        b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1)
        b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    return MATS[name]

def profile_mesh(name, pts, half_w):
    """A closed side profile (x, z) extruded across y = -half_w .. +half_w."""
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    front = [bm.verts.new((x, -half_w, z)) for x, z in pts]
    back = [bm.verts.new((x, half_w, z)) for x, z in pts]
    bm.faces.new(front[::-1]); bm.faces.new(back)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], front[j], back[j], back[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob); return ob

def apply_all(ob):
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.selected_objects: o.select_set(False)
    ob.select_set(True)
    for m in list(ob.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)

def boolean(ob, cutter, op='DIFFERENCE'):
    m = ob.modifiers.new('bool', 'BOOLEAN'); m.object = cutter; m.operation = op; m.solver = 'EXACT'
    apply_all(ob); bpy.data.objects.remove(cutter, do_unlink=True)

def box(name, size, loc):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o = bpy.context.object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(scale=True); return o

def cyl(name, r, depth, loc, axis='Y', verts=48):
    rot = {'X': (0, math.pi / 2, 0), 'Y': (math.pi / 2, 0, 0), 'Z': (0, 0, 0)}[axis]
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, location=loc, rotation=rot, vertices=verts)
    o = bpy.context.object; o.name = name; bpy.ops.object.transform_apply(rotation=True); return o

def finish(ob, material, bevel=0.0, segs=3, smooth=True):
    if bevel > 0:
        b = ob.modifiers.new('bevel', 'BEVEL'); b.width = bevel; b.segments = segs; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(35)
        b.harden_normals = True
    apply_all(ob)
    if smooth:
        ob.data.use_auto_smooth = True; ob.data.auto_smooth_angle = math.radians(40)
        for p in ob.data.polygons: p.use_smooth = True
        w = ob.modifiers.new('wn', 'WEIGHTED_NORMAL'); w.keep_sharp = True; apply_all(ob)
    if material != 'rubber':  # only the tyres use a texture (the tread); drop UVs elsewhere to save bytes
        while ob.data.uv_layers: ob.data.uv_layers.remove(ob.data.uv_layers[0])
    ob.data.materials.clear(); ob.data.materials.append(mat(material)); return ob

WX = 0.062; WR = 0.0182; WY = 0.0465  # wheel centre x, radius, centre y

# Lower body: bonnet sloping to the cab, flat load bed behind it, wheel arches cut out.
body = profile_mesh('body', [(-0.100, 0.015), (0.095, 0.015), (0.101, 0.022), (0.101, 0.036), (0.093, 0.046), (0.042, 0.050), (-0.100, 0.049)], 0.0425)
for x in (WX, -WX):
    boolean(body, cyl('arch', 0.0222, 0.12, (x, 0, WR), 'Y', 32))
boolean(body, box('bed', (0.090, 0.071, 0.05), (-0.051, 0, 0.056)))   # load bed: floor at z = 0.031
finish(body, 'paint', bevel=0.0032, segs=4)

# Cab with a raked windscreen.
cab = profile_mesh('cab', [(-0.006, 0.0485), (0.044, 0.0485), (0.029, 0.083), (0.023, 0.087), (-0.001, 0.087), (-0.006, 0.083)], 0.0385)
finish(cab, 'paint', bevel=0.0035, segs=4)

# Glazing: thin dark panels set just proud of the cab surfaces.
def glass_panel(name, pts, y):
    g = profile_mesh(name, pts, 0.0004); g.location.y = y; apply_all(g); return finish(g, 'glass', smooth=False)
side = [(-0.0015, 0.0535), (0.0365, 0.0535), (0.0255, 0.0795), (0.021, 0.0825), (0.0015, 0.0825), (-0.0015, 0.0795)]
glass_panel('glass_l', side, -0.0389); glass_panel('glass_r', side, 0.0389)
# Windscreen on the rake: a quad along the slope from (0.0415, 0.0525) to (0.0275, 0.0815).
me = bpy.data.meshes.new('glass_front'); bm = bmesh.new()
nx, nz = 0.0349, 0.0168  # outward normal of the rake, scaled to ~0.4 mm below
n = Vector((nx, 0, nz)).normalized() * 0.0005
a, b = Vector((0.0415, 0, 0.0525)) + n, Vector((0.0272, 0, 0.0815)) + n
v = [bm.verts.new(a + Vector((0, -0.033, 0))), bm.verts.new(a + Vector((0, 0.033, 0))), bm.verts.new(b + Vector((0, 0.031, 0))), bm.verts.new(b + Vector((0, -0.031, 0)))]
bm.faces.new(v); bm.to_mesh(me); bm.free(); gf = bpy.data.objects.new('glass_front', me); scene.collection.objects.link(gf); finish(gf, 'glass', smooth=False)
rear = box('glass_rear', (0.0008, 0.060, 0.022), (-0.0068, 0, 0.0705)); finish(rear, 'glass', smooth=False)

# Chassis plate, axles and bumpers.
finish(box('chassis', (0.17, 0.070, 0.004), (0, 0, 0.0135)), 'steel', bevel=0.001, segs=2)
for x in (WX, -WX): finish(cyl('axle', 0.0022, 0.104, (x, 0, WR), 'Y', 16), 'steel', smooth=True)
finish(box('bumper_f', (0.006, 0.090, 0.009), (0.1035, 0, 0.022)), 'chrome', bevel=0.0025, segs=3)
finish(box('bumper_r', (0.006, 0.090, 0.009), (-0.1025, 0, 0.022)), 'chrome', bevel=0.0025, segs=3)
for y in (-0.028, 0.028):
    finish(cyl('lamp_head', 0.0042, 0.003, (0.1012, y, 0.033), 'X', 24), 'lamp_head', bevel=0.0008, segs=2)
    finish(box('lamp_tail', (0.003, 0.012, 0.006), (-0.1005, y, 0.040)), 'lamp_tail', bevel=0.0008, segs=2)
finish(box('grille', (0.002, 0.034, 0.010), (0.1013, 0, 0.031)), 'plastic_dark', bevel=0.0006, segs=1)

# String eye on the front bumper (the string from the pulley ties here).
bpy.ops.mesh.primitive_torus_add(major_radius=0.0042, minor_radius=0.0009, location=(0.1095, 0, 0.022), rotation=(math.pi / 2, 0, 0), major_segments=24, minor_segments=8)
eye = bpy.context.object; eye.name = 'hook_eye'; bpy.ops.object.transform_apply(rotation=True); finish(eye, 'steel')

# Two mass pegs in the load bed (slotted masses stack on them) and the light-gate interrupt card.
for x in (-0.074, -0.028): finish(cyl('peg', 0.003, 0.052, (x, 0, 0.031 + 0.026), 'Z', 16), 'steel')
finish(cyl('mast', 0.0018, 0.008, (0.011, 0, 0.087 + 0.004), 'Z', 12), 'steel')
finish(box('card', (0.100, 0.0016, 0.022), (0.011, 0, 0.087 + 0.008 + 0.011)), 'plastic_dark', bevel=0.0007, segs=1)

# Wheels: rubber tyre (torus, UVs for the tread map) and a five-spoke plastic hub with a chrome cap.
def wheel(name, x, y):
    side = 1 if y > 0 else -1
    bpy.ops.mesh.primitive_torus_add(major_radius=0.0122, minor_radius=0.0060, location=(x, y, WR), rotation=(math.pi / 2, 0, 0), major_segments=36, minor_segments=12, generate_uvs=True)
    tyre = bpy.context.object; tyre.name = name + '_tyre'; tyre.scale = (1, 1, 1.15); bpy.ops.object.transform_apply(rotation=True, scale=True); finish(tyre, 'rubber')
    hub = cyl(name + '_hub', 0.0094, 0.0105, (x, y, WR), 'Y', 30); finish(hub, 'hub', bevel=0.0012, segs=2)
    for k in range(5):
        a = k * 2 * math.pi / 5
        hole = cyl('h', 0.0019, 0.03, (x + math.cos(a) * 0.0058, y, WR + math.sin(a) * 0.0058), 'Y', 10)
        m = hub.modifiers.new('b', 'BOOLEAN'); m.object = hole; m.solver = 'EXACT'; apply_all(hub); bpy.data.objects.remove(hole, do_unlink=True)
    cap = cyl(name + '_cap', 0.0034, 0.0016, (x, y + side * 0.0056, WR), 'Y', 24); finish(cap, 'chrome', bevel=0.0006, segs=2)
    # Group under an empty at the axle centre so the app can spin it.
    e = bpy.data.objects.new(name, None); e.location = (x, y, WR); scene.collection.objects.link(e); bpy.context.view_layer.update()
    for o in (tyre, hub, cap):
        o.parent = e; o.matrix_parent_inverse = e.matrix_world.inverted()
for nm, x, y in (('wheel_fl', WX, -WY), ('wheel_fr', WX, WY), ('wheel_rl', -WX, -WY), ('wheel_rr', -WX, WY)): wheel(nm, x, y)

# Join everything that is not a wheel into one mesh per material (fewer draw calls).
by_mat = {}
for o in list(scene.objects):
    if o.type == 'MESH' and o.parent is None:
        by_mat.setdefault(o.data.materials[0].name, []).append(o)
for name, obs in by_mat.items():
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    bpy.context.object.name = 'car_' + name

bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True, export_normals=True,
                          export_texcoords=True, export_materials='EXPORT', export_draco_mesh_compression_enable=False)
tris = sum(len(o.data.loop_triangles) for o in scene.objects if o.type == 'MESH' and (o.data.calc_loop_triangles() or True))
print('EXPORTED', out, 'objects', len(scene.objects), 'triangles', tris)
