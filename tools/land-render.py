"""
The family land's pieces made 3D with Meshy, rendered for the land (IDEAS.md, «ارتقای سرزمین خانواده», 2026-11-30).

Each piece is rendered alone, from the base land's own angle (ELEV degrees down, orthographic), with a sun from the
front left and a soft sky, and its shadow on the ground baked into the picture (Cycles shadow catcher). Sizes are in
the base land's pixels (landArt.js): a piece's object is HEIGHT land px tall on screen and the picture has PX pixels
per land px, as the old pictures did. The ground point under the piece's middle is its anchor; where it falls in the
picture goes into the meta file, for landArt.js.

A part named in the spec's "spin" (the windmill's sails) is left out of the piece and rendered again alone, straight
from the front, so the page can turn it with CSS (scaleY(cos ELEV) then rotate, about its hub).

  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/land-render.py -- <spec.json> <glb-dir> <out-dir>

spec.json: { "elev": 25, "px": 3, "exposure": -0.3, "sky": 0.75, "sunPower": 2.4, "sun": [0.35, 0.55, -1], "sat": 1.15,
             "pieces": [ { "key": "farm-4-1", "yaw": 0, "height": 140, "spin": { "minY": -0.29, "maxY": -0.21 } } ] }
  (the values used on 2026-11-30; .claude/land3d/spec.json)
  yaw: turns the model (Meshy's front is -y); height: the object's height on screen, in land px;
  spin: the parts reaching in front of minY and lying wholly in front of maxY, in Meshy's units; sat: colour saturation.
Writes <out-dir>/<key>.png (and <key>-spin.png) and <out-dir>/meta.json.
"""
import bpy, bmesh, sys, math, json, os
from mathutils import Vector, Matrix

args = sys.argv[sys.argv.index('--') + 1:]
SPEC, GLB, OUT = args[0], args[1], args[2]
spec = json.load(open(SPEC))
ELEV = math.radians(spec.get('elev', 25))
PX = spec.get('px', 3)
SUN = Vector(spec.get('sun', (0.5, 0.75, -0.95))).normalized()  # the way the light travels: from front left, above
os.makedirs(OUT, exist_ok=True)


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'  # the Metal GPU hung in a background run (2026-11-30); these pictures are small
    sc.cycles.samples = 96
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = spec.get('exposure', 0.0)
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.world = bpy.data.worlds.new('sky')
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (1.0, 0.96, 0.9, 1)
    bg.inputs[1].default_value = spec.get('sky', 0.85)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sc.collection.objects.link(sun)
    sun.data.energy = spec.get('sunPower', 2.6)
    sun.data.angle = math.radians(spec.get('sunSoft', 20))
    sun.rotation_euler = SUN.to_track_quat('-Z', 'Y').to_euler()
    plane = bpy.data.objects.new('ground', bpy.data.meshes.new('ground'))
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=20)
    bm.to_mesh(plane.data)
    sc.collection.objects.link(plane)
    plane.is_shadow_catcher = True
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    return sc, cam


def load(key, yaw):
    """The piece, standing on z=0, its middle over the origin, 1 unit tall, turned by yaw."""
    bpy.ops.import_scene.gltf(filepath=os.path.join(GLB, key + '.glb'))
    mesh = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name != 'ground'][0]
    for o in list(bpy.context.scene.objects):
        if o.type == 'EMPTY':
            mw = mesh.matrix_world.copy()
            mesh.parent = None
            mesh.matrix_world = mw
            bpy.data.objects.remove(o, do_unlink=True)
    mesh.data.transform(mesh.matrix_world)
    mesh.matrix_world = Matrix.Identity(4)
    if spec.get('sat', 1) != 1:  # Meshy's colours come out a little paler than the land's
        nt = mesh.data.materials[0].node_tree
        tex = next(n for n in nt.nodes if n.type == 'TEX_IMAGE')
        bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        hs = nt.nodes.new('ShaderNodeHueSaturation')
        hs.inputs['Saturation'].default_value = spec['sat']
        nt.links.new(tex.outputs['Color'], hs.inputs['Color'])
        nt.links.new(hs.outputs['Color'], bsdf.inputs['Base Color'])
    vs = [v.co for v in mesh.data.vertices]
    lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    s = 1 / (hi.z - lo.z)
    mesh.data.transform(Matrix.Rotation(math.radians(yaw), 4, 'Z') @ Matrix.Scale(s, 4)
                        @ Matrix.Translation(Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))))
    return mesh, s, lo, hi


def split_spin(mesh, sp, s, lo, hi, yaw):
    """Moves the parts reaching in front of minY and lying wholly in front of maxY (Meshy's units) into an object of their own."""
    y_min = (sp['minY'] - (lo.y + hi.y) / 2) * s
    y_max = (sp['maxY'] - (lo.y + hi.y) / 2) * s
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    bm.verts.ensure_lookup_table()
    rot = Matrix.Rotation(math.radians(-yaw), 4, 'Z')  # back to Meshy's own axes to test y
    seen, front = set(), []
    for v in bm.verts:
        if v.index in seen:
            continue
        part, stack = [], [v]
        seen.add(v.index)
        while stack:
            a = stack.pop()
            part.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b.index not in seen:
                    seen.add(b.index)
                    stack.append(b)
        ys = [(rot @ a.co).y for a in part]
        if min(ys) < y_min and max(ys) < y_max:
            front += part
    front = set(front)
    for v in bm.verts:
        v.select = v in front
    for e in bm.edges:
        e.select = all(v in front for v in e.verts)
    for f in bm.faces:
        f.select = all(v in front for v in f.verts)
    bm.to_mesh(mesh.data)
    bpy.context.view_layer.objects.active = mesh
    mesh.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.separate(type='SELECTED')
    bpy.ops.object.mode_set(mode='OBJECT')
    spin = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o not in (mesh,) and o.name != 'ground'][0]
    # the sails' cloth is two layers with some front triangles missing; the back layer's own normals face away and
    # Cycles draws it black, so the sails take plain normals, which it turns toward the camera
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = spin
    spin.select_set(True)
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
    spin.data.shade_smooth()
    return spin


def axes(elev):
    right = Vector((1, 0, 0))
    up = Vector((0, math.sin(elev), math.cos(elev)))
    look = Vector((0, math.cos(elev), -math.sin(elev)))
    return right, up, look


def frame(sc, cam, objs, elev, k, shadow=True):
    """Points the camera so the objects and their shadow fit, k pixels per unit; returns where the origin falls."""
    right, up, look = axes(elev)
    pts = []
    for o in objs:
        for v in o.data.vertices:
            p = o.matrix_world @ v.co
            pts.append(p)
            if shadow and p.z > 0.02:
                pts.append(p + SUN * (-p.z / SUN.z))
    sx = [p.dot(right) for p in pts]
    sy = [p.dot(up) for p in pts]
    m = 0.03
    x0, x1, y0, y1 = min(sx) - m, max(sx) + m, min(sy) - m, max(sy) + m
    w, h = x1 - x0, y1 - y0
    sc.render.resolution_x, sc.render.resolution_y = math.ceil(w * k), math.ceil(h * k)
    w, h = sc.render.resolution_x / k, sc.render.resolution_y / k
    cam.data.ortho_scale = max(w, h)
    c = right * (x0 + w / 2) + up * (y0 + h / 2)
    cam.location = c - look * 20
    cam.rotation_euler = (math.pi / 2 - elev, 0, 0)
    return {'w': sc.render.resolution_x, 'h': sc.render.resolution_y, 'ax': round(-x0 * k, 1), 'ay': round((y0 + h) * k, 1)}


def body_height(objs, elev):
    right, up, look = axes(elev)
    sy = [(o.matrix_world @ v.co).dot(up) for o in objs for v in o.data.vertices]
    return max(sy) - min(sy)


meta = {}
for p in spec['pieces']:
    sc, cam = setup()
    mesh, s, lo, hi = load(p['key'], p.get('yaw', 0))
    spin = split_spin(mesh, p['spin'], s, lo, hi, p.get('yaw', 0)) if p.get('spin') else None
    k = PX * p['height'] / body_height([mesh] + ([spin] if spin else []), ELEV)
    if spin:
        spin.hide_render = True
    m = frame(sc, cam, [mesh] + ([spin] if spin else []), ELEV, k)
    sc.render.filepath = os.path.join(OUT, p['key'] + '.png')
    bpy.ops.render.render(write_still=True)
    if spin:
        vs = [spin.matrix_world @ v.co for v in spin.data.vertices]
        hub = Vector(((min(v.x for v in vs) + max(v.x for v in vs)) / 2, (min(v.y for v in vs) + max(v.y for v in vs)) / 2,
                      (min(v.z for v in vs) + max(v.z for v in vs)) / 2))
        right, up, _ = axes(ELEV)
        m['hub'] = [round(m['ax'] + hub.dot(right) * k, 1), round(m['ay'] - hub.dot(up) * k, 1)]  # in the piece's picture
        spin.hide_render = False
        mesh.hide_render = True
        bpy.data.objects['ground'].hide_render = True
        sm = frame(sc, cam, [spin], 0, k, shadow=False)
        r0, u0, _ = axes(0)
        sm['hub'] = [round(sm['ax'] + hub.dot(r0) * k, 1), round(sm['ay'] - hub.dot(u0) * k, 1)]
        sc.render.filepath = os.path.join(OUT, p['key'] + '-spin.png')
        bpy.ops.render.render(write_still=True)
        m['spin'] = sm
    meta[p['key']] = m
    print('PIECE', p['key'], json.dumps(m))

old = {}
mp = os.path.join(OUT, 'meta.json')
if os.path.exists(mp):
    old = json.load(open(mp))
old.update(meta)
json.dump(old, open(mp, 'w'), indent=1)
