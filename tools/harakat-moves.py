"""
Hand-made moves for the «حرکت» figure (HARAKAT.md, 2026-11-30).

Meshy's text-to-motion was weak for floor reps and for leaning on something (the pilot), so these moves are
posed here by geometry: the whole body turns as one piece around a pivot (ankles, balls of the feet,
upper back), and arms and legs reach fixed points on the wall or floor by two-bone IK worked out in
Python (Blender's own IK needs sane bone tails, which this glTF rig does not have). Each move is one
rep that loops, baked to keyframes and written as a GLB with its prop (wall or mat).

  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/harakat-moves.py -- \
      <rigged.glb> <texture.png> <out-dir> [move ...]

<rigged.glb> is Meshy's rig of the figure (.claude/harakat/rigged.glb), <texture.png> the neutral texture
(.claude/harakat/texture-taupe.png). Moves: wallpush, pushup, bridge (checked by eye on 2026-11-30), kneepush
(a draft, not checked yet); all when none is named.
"""
import bpy, sys, math
from mathutils import Matrix, Vector, Quaternion

args = sys.argv[sys.argv.index('--') + 1:]
RIG, TEX, OUT = args[0], args[1], args[2]
ONLY = args[3:]
FPS = 30


def load():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=RIG)
    sc = bpy.context.scene
    for o in list(sc.objects):
        if o.type == 'MESH' and o.parent is None:  # a stray sphere in Meshy's file
            bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    img = bpy.data.images.load(TEX)
    for m in bpy.data.materials:
        if m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == 'TEX_IMAGE':
                    n.image = img
    sc.render.fps = FPS
    arm = [o for o in sc.objects if o.type == 'ARMATURE'][0]
    arm.animation_data_create()
    return arm


class Rig:
    """World-space helpers. The armature object is only a 0.01 scale, so armature space = world * 100."""

    def __init__(self, arm):
        self.arm = arm
        self.k = arm.matrix_world.to_scale()[0]
        self.rest = {b.name: b.matrix_local.copy() for b in arm.data.bones}
        self.pb = arm.pose.bones

    def rest_head(self, name):
        return self.rest[name].translation * self.k

    def rest_rot(self, name):
        return self.rest[name].to_3x3()

    def head(self, name):
        return self.pb[name].head * self.k

    def rot(self, name):
        return self.pb[name].matrix.to_3x3()

    def set(self, name, head, rot3):
        self.pb[name].matrix = Matrix.Translation(head / self.k) @ rot3.to_4x4()
        bpy.context.view_layer.update()

    def reset(self):
        for p in self.pb:
            p.rotation_mode = 'QUATERNION'
            p.location = (0, 0, 0)
            p.rotation_quaternion = (1, 0, 0, 0)
            p.scale = (1, 1, 1)
        bpy.context.view_layer.update()

    def body(self, R, pivot):
        """Turn the whole body by R around the world point pivot."""
        h = self.rest_head('Hips')
        self.set('Hips', pivot + R @ (h - pivot), R @ self.rest_rot('Hips'))

    def keep_rest_rot(self, name, R=None):
        """Give a bone its rest orientation in the world (or R @ rest), where it now is."""
        r = self.rest_rot(name)
        self.set(name, self.head(name), (R @ r) if R is not None else r)

    def aim(self, name, child_head_now, target):
        """Turn bone `name` (around its head) so the point child_head_now moves onto the line to target."""
        h = self.head(name)
        q = (child_head_now - h).rotation_difference(target - h)
        self.set(name, h, q.to_matrix() @ self.rot(name))

    def two_bone(self, b1, b2, b3, target, pole):
        S = self.head(b1)
        a = (self.rest_head(b2) - self.rest_head(b1)).length
        b = (self.rest_head(b3) - self.rest_head(b2)).length
        d = min((target - S).length, (a + b) * 0.999)
        u = (target - S).normalized()
        v = (pole - u * pole.dot(u)).normalized()
        along = (a * a - b * b + d * d) / (2 * d)
        E = S + u * along + v * math.sqrt(max(a * a - along * along, 0))
        W = S + u * d
        self.aim(b1, self.head(b2), E)
        self.aim(b2, self.head(b3), W)
        return E, W

    def hand(self, side, finger_dir, palm_normal):
        """Point the fingers along finger_dir and turn the palm toward palm_normal (T-pose palms face down)."""
        n = side + 'Hand'
        fore = side + 'ForeArm'
        cur_dir = (self.head(n) - self.head(fore)).normalized()
        q = cur_dir.rotation_difference(finger_dir.normalized())
        self.set(n, self.head(n), q.to_matrix() @ self.rot(n))
        palm = self.rot(n) @ self.rest_rot(n).inverted() @ Vector((0, 0, -1))
        f = finger_dir.normalized()
        p0 = (palm - f * palm.dot(f)).normalized()
        p1 = (palm_normal - f * palm_normal.dot(f)).normalized()
        ang = math.atan2(f.dot(p0.cross(p1)), p0.dot(p1))
        self.set(n, self.head(n), Quaternion(f, ang).to_matrix() @ self.rot(n))

    def key(self, frame):
        for p in self.pb:
            p.keyframe_insert('location', frame=frame)
            p.keyframe_insert('rotation_quaternion', frame=frame)


def ease(t):
    """0→1→0 over one rep, slow at both ends (a smooth up-and-down)."""
    return 0.5 - 0.5 * math.cos(2 * math.pi * t)


def Rx(deg):
    return Matrix.Rotation(math.radians(deg), 3, 'X')


def box(name, size, center, color):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    o = bpy.context.object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = 0.9
    o.data.materials.append(m)
    return o


def export(arm, name, props):
    bpy.ops.object.select_all(action='DESELECT')
    for o in [arm, *arm.children, *props]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{name}.glb', export_format='GLB', use_selection=True,
                              export_animations=True, export_force_sampling=True, export_yup=True)
    print('WROTE', name)


# ---------------------------------------------------------------- the moves

def wallpush(r):
    """Wall push-up: straight body leaning from the ankles, hands flat on the wall at shoulder height."""
    ankle = (r.rest_head('LeftFoot') + r.rest_head('RightFoot')) / 2
    top, bottom = 14, 21  # body lean in degrees: arms long → chest near the wall, the face still clear of it
    r.reset()
    r.body(Rx(top), ankle)
    hands = {}
    for s in ('Left', 'Right'):
        sh = r.head(s + 'Arm')
        hands[s] = Vector((sh.x * 1.35, sh.y - 0.37, sh.z - 0.03))
    wall_y = min(h.y for h in hands.values()) - 0.03
    n = int(FPS * 2.6)
    for f in range(n + 1):
        lean = top + (bottom - top) * ease(f / n)
        r.reset()
        r.body(Rx(lean), ankle)
        for s in ('Left', 'Right'):
            r.keep_rest_rot(s + 'Foot')
            r.keep_rest_rot(s + 'ToeBase')
            out = 1 if s == 'Left' else -1
            r.two_bone(s + 'Arm', s + 'ForeArm', s + 'Hand', hands[s], Vector((out * 0.7, 0.1, -1)))
            r.hand(s, Vector((out * 0.15, 0, 1)), Vector((0, -1, 0)))
        r.key(f)
    r.reset(); r.body(Rx(bottom), ankle)
    print('WALL face gap', round(r.head('headfront').y - wall_y, 3), 'head gap', round(r.head('Head').y - wall_y, 3))
    wall = box('prop_wall', (1.5, 0.05, 2.2), (0, wall_y - 0.025, 1.1), (0.80, 0.78, 0.74))
    return [wall]


def floor_push(r, knees):
    """Push-up (on the toes, or on the knees): one straight line from head to heels or knees."""
    if knees:
        piv = (r.rest_head('LeftLeg') + r.rest_head('RightLeg')) / 2
        piv = Vector((piv.x, piv.y + 0.03, 0.05))  # the knees on the mat
    else:
        piv = (r.rest_head('LeftToeBase') + r.rest_head('RightToeBase')) / 2
    def shoulder_z(tilt):
        r.reset(); r.body(Rx(tilt), piv)
        return (r.head('LeftArm').z + r.head('RightArm').z) / 2
    # the top: arms nearly long under the shoulders; the bottom: chest a hand's width above the floor
    arm_len = (r.rest_head('LeftHand') - r.rest_head('LeftArm')).length
    top = next(t for t in [x / 2 for x in range(100, 181)] if shoulder_z(t) <= arm_len * 0.97 + 0.05)
    bottom = next(t for t in [x / 2 for x in range(100, 181)] if shoulder_z(t) <= 0.21)
    print('PUSH', 'knees' if knees else 'toes', top, bottom)
    r.reset(); r.body(Rx(top), piv)
    hands = {s: Vector((r.head(s + 'Arm').x * 1.45, r.head(s + 'Arm').y - 0.04, 0.035)) for s in ('Left', 'Right')}
    n = int(FPS * 2.4)
    for f in range(n + 1):
        tilt = top + (bottom - top) * ease(f / n)
        r.reset()
        r.body(Rx(tilt), piv)
        for s in ('Left', 'Right'):
            out = 1 if s == 'Left' else -1
            if not knees:
                r.keep_rest_rot(s + 'ToeBase')
            r.two_bone(s + 'Arm', s + 'ForeArm', s + 'Hand', hands[s], Vector((out * 0.55, 0.8, 0.35)))
            r.hand(s, Vector((out * 0.1, -1, 0)), Vector((0, 0, -1)))
        if knees:
            for s in ('Left', 'Right'):
                # bend at the knee so the shins lie on the mat, pointing back
                knee = r.head(s + 'Leg')
                ankle = knee + Vector((0, 0.36, 0.02))
                r.aim(s + 'Leg', r.head(s + 'Foot'), ankle)
                r.keep_rest_rot(s + 'Foot', Rx(-60))
        r.key(f)
    mat = box('prop_mat', (0.7, 1.9, 0.012), (0, piv.y - 0.75, 0.006), (0.76, 0.80, 0.78))
    return [mat]


def bridge(r):
    """Glute bridge: lying on the back, feet flat, hips up to a straight line shoulders–knees, and down."""
    lie = Rx(-90)                      # front of the body up, head toward +y
    back = r.rest_head('Hips').y + 0.11  # rest depth from the hip joint to the back of the body
    shift = Vector((0, 0, back - 0.005))
    lying = lambda name: lie @ r.rest_head(name) + shift
    pivot = (lying('neck') + lying('Spine')) / 2  # between the shoulder blades and the neck: both stay (nearly) down
    feet, wrists = {}, {}
    for s in ('Left', 'Right'):
        out = 1 if s == 'Left' else -1
        hip = lying(s + 'UpLeg')
        feet[s] = Vector((hip.x * 1.5, hip.y - 0.47, r.rest_head(s + 'Foot').z))
        wrists[s] = Vector((out * 0.27, hip.y + 0.02, 0.035))
    n = int(FPS * 3.0)
    for f in range(n + 1):
        lift = ease(f / n)  # 0 down, 1 up
        T = Rx(-28 * lift)
        r.reset()
        r.set('Hips', pivot + T @ (lying('Hips') - pivot), T @ lie @ r.rest_rot('Hips'))
        r.keep_rest_rot('neck', lie)
        for s in ('Left', 'Right'):
            out = 1 if s == 'Left' else -1
            r.two_bone(s + 'UpLeg', s + 'Leg', s + 'Foot', feet[s], Vector((out * 0.15, -0.2, 1)))
            r.keep_rest_rot(s + 'Foot')
            r.keep_rest_rot(s + 'ToeBase')
            r.two_bone(s + 'Arm', s + 'ForeArm', s + 'Hand', wrists[s], Vector((out * 1, 0, 0.4)))
            r.hand(s, Vector((out * 0.1, -1, 0)), Vector((0, 0, -1)))
        r.key(f)
    mat = box('prop_mat', (0.7, 1.9, 0.012), (0, pivot.y - 0.5, 0.006), (0.76, 0.80, 0.78))
    return [mat]


MOVES = {
    'wallpush': wallpush,
    'pushup': lambda r: floor_push(r, False),
    'kneepush': lambda r: floor_push(r, True),
    'bridge': bridge,
}

for name, fn in MOVES.items():
    if ONLY and name not in ONLY:
        continue
    arm = load()
    rig = Rig(arm)
    arm.animation_data.action = bpy.data.actions.new(name)
    props = fn(rig)
    bpy.context.scene.frame_start, bpy.context.scene.frame_end = 0, int(arm.animation_data.action.frame_range[1])
    export(arm, name, props)
