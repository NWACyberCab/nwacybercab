# Cybercab studio model.
# One subdivision-surface shell. Door, glass, and tail-cap edges are cage
# loops, so they stay smooth after Catmull-Clark. Panels are cut from that
# shell and sit flush when closed.
# Run: blender --background --python tools/build_cybercab.py

import math
import os

import bpy
import bmesh
from mathutils import Vector, Quaternion

ROOT = os.environ.get("CAB_ROOT", "/agent/repos/nwacybercab")
GLB_PATH = os.path.join(ROOT, "models", "cybercab.glb")
PREVIEW = os.environ.get("CAB_PREVIEW", "/tmp/cab-preview")
SUBDIV = int(os.environ.get("CAB_SUBDIV", "2"))
os.makedirs(os.path.dirname(GLB_PATH), exist_ok=True)
os.makedirs(PREVIEW, exist_ok=True)

IN = 0.0254
LEN = 176.2 * IN
HEIGHT = 1.408
TAIL = -LEN / 2.0
NOSE = LEN / 2.0

# Wheels near the corners. Wheelbase and tracks are not published.
FRONT_Z = NOSE - 0.78
REAR_Z = TAIL + 0.74
FRONT_R = 0.334
REAR_R = 0.392
FRONT_ARCH = FRONT_R * 1.07
REAR_ARCH = REAR_R * 1.06

DOOR_AXIS_R = Vector((0.615, -0.492, 0.615)).normalized()
DOOR_AXIS_L = Vector((0.615, 0.492, -0.615)).normalized()
DOOR_ANGLE = math.radians(64)
TRUNK_AXIS = Vector((1.0, 0.0, 0.0))
TRUNK_ANGLE = math.radians(48)

# t = 0 at the tail, 1 at the nose. Blunt ends, roof peak over the seats.
ROOF_K = [
    (0.00, 0.86), (0.05, 1.02), (0.12, 1.20), (0.22, 1.34),
    (0.34, 1.40), (0.43, HEIGHT), (0.52, 1.28), (0.60, 1.08),
    (0.68, 0.96), (0.76, 0.90), (0.84, 0.78), (0.92, 0.66),
    (1.00, 0.58),
]
BELLY_K = [
    (0.00, 0.34), (0.06, 0.20), (0.14, 0.155), (0.80, 0.155),
    (0.90, 0.22), (0.96, 0.32), (1.00, 0.40),
]
WID_K = [
    (0.00, 0.52), (0.06, 0.64), (0.16, 0.74), (0.28, 0.82),
    (0.48, 0.855), (0.66, 0.877), (0.76, 0.86), (0.86, 0.72),
    (0.94, 0.55), (1.00, 0.42),
]


def clamp(v, a, b):
    return max(a, min(b, v))


def smoother(t):
    t = clamp(t, 0.0, 1.0)
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def sample(knots, t):
    if t <= knots[0][0]:
        return knots[0][1]
    if t >= knots[-1][0]:
        return knots[-1][1]
    for i in range(1, len(knots)):
        if knots[i][0] >= t:
            a, b = knots[i - 1], knots[i]
            u = smoother((t - a[0]) / (b[0] - a[0]))
            return a[1] * (1.0 - u) + b[1] * u
    return knots[-1][1]


def roof(t):
    return sample(ROOF_K, t)


def belly(t):
    return max(0.15, sample(BELLY_K, t))


def half_width(t):
    return sample(WID_K, t)


def t_of(z):
    return (z - TAIL) / LEN


def z_of(t):
    return TAIL + t * LEN


def B(x, y, z):
    """Three.js (x right, y up, z nose) -> Blender."""
    return (x, -z, y)


def from_b(co):
    return (co.x, co.z, -co.y)


def edge_y(z):
    """Lower edge of the side skin. Rides up in a circle over each wheel."""
    t = clamp(t_of(z), 0.0, 1.0)
    y = max(0.20, belly(t) + 0.04)
    for wz, wy, wr in ((FRONT_Z, FRONT_R, FRONT_ARCH), (REAR_Z, REAR_R, REAR_ARCH)):
        dz = z - wz
        if abs(dz) < wr * 0.992:
            y = max(y, wy + math.sqrt(max(0.0, wr * wr - dz * dz)))
    return min(y, roof(t) - 0.22)


def on_arch(z):
    for wz, wr in ((FRONT_Z, FRONT_ARCH), (REAR_Z, REAR_ARCH)):
        if abs(z - wz) < wr * 0.96:
            return True
    return False


def lip_half(t, ey):
    w = half_width(t)
    u = clamp((ey - 0.22) / 0.55, 0.0, 1.0)
    return w * (0.90 + 0.10 * u)


def side_point(t, v, ey):
    """v = 0 at the outer lip, v = 1 at the roof center.

    The side is fullest at the belt, then a quarter-ellipse rolls onto a
    flat crown so the left and right meet without a spine.
    """
    w = half_width(t)
    lx = lip_half(t, ey)
    y_top = roof(t)
    if v <= 0.36:
        p = v / 0.36
        x = lx + (w - lx) * math.sin(p * math.pi * 0.5)
        y = ey + (y_top - ey) * 0.38 * p
    else:
        p = (v - 0.36) / 0.64
        x = w * math.cos(p * math.pi * 0.5)
        y_belt = ey + (y_top - ey) * 0.38
        y = y_belt + (y_top - y_belt) * math.sin(p * math.pi * 0.5)
    return x, y


def srgb(r, g, b, a=1.0):
    def f(u):
        u = u / 255.0
        return u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    return (f(r), f(g), f(b), a)


def set_input(node, names, value):
    for name in names:
        sock = node.inputs.get(name)
        if sock is not None:
            sock.default_value = value
            return


def make_mat(name, rgba, metallic, roughness, transmission=0.0, emission=None, emit_strength=0.0, coat=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = rgba
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    set_input(bsdf, ["Base Color"], rgba)
    set_input(bsdf, ["Metallic"], metallic)
    set_input(bsdf, ["Roughness"], roughness)
    if transmission:
        set_input(bsdf, ["Transmission Weight", "Transmission"], transmission)
        set_input(bsdf, ["IOR"], 1.45)
    if emission is not None:
        set_input(bsdf, ["Emission Color", "Emission"], emission)
        set_input(bsdf, ["Emission Strength"], emit_strength)
    if coat:
        set_input(bsdf, ["Coat Weight", "Clearcoat"], coat)
        set_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.16)
    mat.use_backface_culling = False
    return mat


def link_obj(obj):
    bpy.context.scene.collection.objects.link(obj)
    obj["cab"] = 1
    return obj


def new_mesh_obj(name, bm, materials):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    for mat in materials:
        obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return link_obj(obj)


def apply_mods(obj):
    if not obj.modifiers:
        return
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    new_mesh = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    old = obj.data
    obj.data = new_mesh
    obj.modifiers.clear()
    bpy.data.meshes.remove(old)
    for poly in obj.data.polygons:
        poly.use_smooth = True


def station_plan():
    items = []

    def add(t, role=""):
        items.append((clamp(t, 0.0, 1.0), role))

    add(0.0, "tail")
    add(0.03)
    add(0.06, "bumper")
    for deg in range(-88, 89, 8):
        z = REAR_Z + REAR_ARCH * math.sin(math.radians(deg))
        add(t_of(z), "rear_axle" if abs(deg) < 4 else "arch")
    add(t_of(REAR_Z + REAR_ARCH + 0.05), "quarter")
    add(0.34, "hatch")
    add(0.36)
    add(0.42, "door_rear")
    add(0.50)
    add(0.58)
    add(0.66)
    add(0.735, "door_front")
    for deg in range(-88, 89, 8):
        z = FRONT_Z + FRONT_ARCH * math.sin(math.radians(deg))
        add(t_of(z), "front_axle" if abs(deg) < 4 else "arch")
    add(0.92, "cowl")
    add(0.94)
    add(1.0, "nose")
    rank = {
        "": 0, "arch": 1, "quarter": 2, "bumper": 2, "peak": 2,
        "front_axle": 3, "rear_axle": 3, "header": 4,
        "cowl": 5, "door_front": 5, "door_rear": 5, "hatch": 5,
        "tail": 5, "nose": 5,
    }
    items.sort(key=lambda it: it[0])
    out = []
    for t, role in items:
        if out and t - out[-1][0] < 0.008:
            if rank.get(role, 0) > rank.get(out[-1][1], 0):
                out[-1] = (t, role)
            continue
        out.append((t, role))
    return out


def role_index(roles, name):
    for i, role in enumerate(roles):
        if role == name:
            return i
    raise KeyError(name)


def build_body(mats, index):
    plan = station_plan()
    roles = [role for _, role in plan]
    ts = [t for t, _ in plan]
    nstat = len(ts)
    # Rings 0..11. 0 is the inner lip, 11 is the roof center (shared).
    ring_v = [0.0, 0.0, 0.10, 0.20, 0.32, 0.44, 0.56, 0.68, 0.78, 0.88, 0.95, 1.0]
    nr = len(ring_v)
    i_hatch = role_index(roles, "hatch")
    i_door_r = role_index(roles, "door_rear")
    i_door_f = role_index(roles, "door_front")
    i_cowl = role_index(roles, "cowl")
    print("stations", nstat, "hatch", i_hatch, "door", i_door_r, i_door_f, "cowl", i_cowl)

    bm = bmesh.new()
    right = []
    left = []
    belly_vs = []
    arch_station = []
    for i, t in enumerate(ts):
        z = z_of(t)
        ey = edge_y(z)
        arch_station.append(on_arch(z))
        rv, lv = [], []
        for j, v in enumerate(ring_v):
            if j == 0:
                x, y = lip_half(t, ey) * 0.90, ey
            else:
                x, y = side_point(t, v, ey)
            vert = bm.verts.new(B(x, y, z))
            rv.append(vert)
            if j == nr - 1:
                lv.append(vert)
            else:
                lv.append(bm.verts.new(B(-x, y, z)))
        right.append(rv)
        left.append(lv)
        belly_vs.append(bm.verts.new(B(0.0, max(0.15, min(ey - 0.02, 0.22)), z)))

    rear_ids = [k for k, flag in enumerate(arch_station) if flag and ts[k] < 0.5]
    rear_min = min(rear_ids) if rear_ids else 0

    def face(verts, station, ring, side):
        try:
            f = bm.faces.new(verts)
        except ValueError:
            return None
        f.smooth = True
        f.material_index = choose_mat(station, ring, side)
        return f

    def choose_mat(i, j, side):
        # j is the lower ring of the face. Door is the side skin: gold below, glass above.
        on_door = side != 0 and i_door_r <= i < i_door_f and 2 <= j <= 8
        if on_door and j >= 6:
            return index["DoorGlassR"] if side > 0 else index["DoorGlassL"]
        if on_door:
            return index["DoorR"] if side > 0 else index["DoorL"]
        # One canopy: windshield, roof over the seats, and the crown, full width.
        if i_door_r <= i < i_cowl and j >= 5:
            return index["Glass"]
        # Fastback tail cap: one smooth cut across the upper body, behind the cabin.
        if i < i_hatch and j >= 8:
            return index["Trunk"]
        if side != 0 and j == 2 and not arch_station[min(i, len(arch_station) - 1)] and not (i_door_r <= i < i_door_f):
            return index["Black"]
        if i >= i_cowl and j <= 1:
            return index["Black"]
        if i < rear_min and j <= 2:
            return index["Black"]
        return index["Gold"]

    for i in range(nstat - 1):
        for j in range(nr - 1):
            face((right[i][j], right[i + 1][j], right[i + 1][j + 1], right[i][j + 1]), i, j, 1)
            face((left[i][j], left[i][j + 1], left[i + 1][j + 1], left[i + 1][j]), i, j, -1)
        # Belly, skipped over the arches so the opening is round.
        if not arch_station[i] and not arch_station[i + 1]:
            face((right[i][0], belly_vs[i], belly_vs[i + 1], right[i + 1][0]), i, 0, 0)
            face((belly_vs[i], left[i][0], left[i + 1][0], belly_vs[i + 1]), i, 0, 0)

    def cap(loop, z_pole, y_pole, trunk_cap):
        pole = bm.verts.new(B(0.0, y_pole, z_pole))
        n = len(loop)
        for j in range(n):
            tri = (loop[j], pole, loop[(j + 1) % n]) if not trunk_cap else (loop[j], loop[(j + 1) % n], pole)
            try:
                f = bm.faces.new(tri)
            except ValueError:
                continue
            f.smooth = True
            y_here = (from_b(loop[j].co)[1] + from_b(loop[(j + 1) % n].co)[1]) * 0.5
            if not trunk_cap:
                f.material_index = index["Gold"]
            elif y_here > 0.50:
                f.material_index = index["Trunk"]
            else:
                f.material_index = index["Black"]

    nose_loop = list(right[-1]) + list(reversed(left[-1][1:-1]))
    tail_loop = list(right[0]) + list(reversed(left[0][1:-1]))
    cap(nose_loop, NOSE + 0.012, (roof(1) + belly(1)) * 0.5, False)
    cap(tail_loop, TAIL - 0.012, (roof(0) + 0.34) * 0.5, True)

    # Recess the glass so it reads as a pane, not a decal. Boundary stays put.
    glass_ids = {index["Glass"], index["DoorGlassR"], index["DoorGlassL"]}
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.normal_update()
    total, glass_n = {}, {}
    for f in bm.faces:
        for v in f.verts:
            total[v] = total.get(v, 0) + 1
            if f.material_index in glass_ids:
                glass_n[v] = glass_n.get(v, 0) + 1
    for v, n in glass_n.items():
        depth = 0.010 if n == total[v] else 0.003
        v.co -= v.normal * depth
    return new_mesh_obj("Body", bm, mats)


def split_materials(obj, names, new_name):
    src = obj.data
    wanted = {src.materials.find(n) for n in names}
    wanted.discard(-1)
    bm = bmesh.new()
    bm.from_mesh(src)
    bm.faces.ensure_lookup_table()
    take = [f for f in bm.faces if f.material_index in wanted]
    if not take:
        bm.free()
        print("no faces for", new_name)
        return None
    nbm = bmesh.new()
    vmap = {}
    for face in take:
        verts = []
        for v in face.verts:
            if v.index not in vmap:
                vmap[v.index] = nbm.verts.new(v.co)
            verts.append(vmap[v.index])
        nf = nbm.faces.new(verts)
        nf.material_index = face.material_index
        nf.smooth = True
    bmesh.ops.delete(bm, geom=take, context="FACES")
    bm.to_mesh(src)
    bm.free()
    mesh = bpy.data.meshes.new(new_name)
    nbm.to_mesh(mesh)
    nbm.free()
    for mat in src.materials:
        mesh.materials.append(mat)
    out = bpy.data.objects.new(new_name, mesh)
    for poly in out.data.polygons:
        poly.use_smooth = True
    return link_obj(out)


def paint_inner(obj):
    inner_mat = None
    for m in obj.data.materials:
        if m and m.name == "Inner":
            inner_mat = m
            break
    if inner_mat is None:
        return
    inner_i = obj.data.materials.find("Inner")
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    cabin = Vector((0.0, 0.72, 0.1))
    for face in bm.faces:
        x, y, z = from_b(face.calc_center_median())
        nx, ny, nz = face.normal.x, face.normal.z, -face.normal.y
        toward = Vector((x, y, z)) - cabin
        if toward.length < 1e-6:
            continue
        toward.normalize()
        if nx * toward.x + ny * toward.y + nz * toward.z < 0.1:
            face.material_index = inner_i
    bm.to_mesh(obj.data)
    bm.free()


def solidify(obj, thickness):
    mod = obj.modifiers.new("solid", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = -1.0
    mod.use_rim = True
    apply_mods(obj)
    if obj.data.materials.find("Inner") < 0:
        for m in bpy.data.materials:
            if m.name == "Inner":
                obj.data.materials.append(m)
                break
    paint_inner(obj)


def extrude_openings(obj, depth=0.02):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.edges.ensure_lookup_table()
    edges = []
    for e in bm.edges:
        if not e.is_boundary:
            continue
        pts = [from_b(v.co) for v in e.verts]
        cx = sum(p[0] for p in pts) / 2.0
        cy = sum(p[1] for p in pts) / 2.0
        cz = sum(p[2] for p in pts) / 2.0
        near_arch = False
        for wz, wy, wr in ((FRONT_Z, FRONT_R, FRONT_ARCH), (REAR_Z, REAR_R, REAR_ARCH)):
            if abs(cx) > 0.3 and math.hypot(cz - wz, cy - wy) < wr * 1.15:
                near_arch = True
        doorish = (-0.85 < cz < 1.15) and (0.35 < cy < 1.25) and abs(cx) > 0.35
        trunkish = cz < -0.55 and cy > 0.45 and abs(cx) < 0.95
        if near_arch or not (doorish or trunkish):
            continue
        edges.append(e)
    if not edges:
        bm.free()
        return 0
    before = set(bm.faces)
    ret = bmesh.ops.extrude_edge_only(bm, edges=edges)
    cabin = Vector((0.0, 0.75, 0.05))
    for g in ret["geom"]:
        if isinstance(g, bmesh.types.BMVert):
            x, y, z = from_b(g.co)
            d = Vector((x, y, z)) - cabin
            if d.length < 1e-5:
                continue
            d.normalize()
            g.co = Vector(B(x - d.x * depth, y - d.y * depth * 0.35, z - d.z * depth))
    inner_i = obj.data.materials.find("Inner")
    if inner_i >= 0:
        for face in bm.faces:
            if face not in before:
                face.material_index = inner_i
    bm.to_mesh(obj.data)
    bm.free()
    return len(edges)


def empty(name, loc):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.12
    obj.location = Vector(B(*loc))
    return link_obj(obj)


def parent_keep(child, parent):
    bpy.context.view_layer.update()
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()


def set_hinge_angle(obj, axis, angle):
    obj.rotation_mode = "QUATERNION"
    if abs(angle) < 1e-8:
        obj.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        return
    b_axis = Vector((axis.x, -axis.z, axis.y)).normalized()
    obj.rotation_quaternion = Quaternion(b_axis, angle)


def world_verts(obj):
    bpy.context.view_layer.update()
    out = []
    for v in obj.data.vertices:
        w = obj.matrix_world @ v.co
        out.append(from_b(w))
    return out


def door_hinge(obj, side):
    """Pivot at the outer front corner so the whole panel swings out and up."""
    pts = world_verts(obj)
    zmax = max(p[2] for p in pts)
    ymax = max(p[1] for p in pts)
    front = [p for p in pts if p[2] > zmax - 0.10 and p[1] > ymax - 0.28]
    if not front:
        front = pts
    hx = side * max(abs(p[0]) for p in front)
    hy = max(p[1] for p in front)
    hz = max(p[2] for p in front)
    return (hx + side * 0.015, hy - 0.02, hz + 0.02)


def trunk_hinge(obj):
    pts = world_verts(obj)
    zmax = max(p[2] for p in pts)
    front = [p for p in pts if p[2] > zmax - 0.05 and p[1] > 0.7]
    if not front:
        front = [p for p in pts if p[2] > zmax - 0.05]
    hy = sum(p[1] for p in front) / len(front)
    hz = sum(p[2] for p in front) / len(front)
    return (0.0, hy, hz)


def tag_hinge(obj, axis, angle):
    obj["open_axis_x"] = float(axis.x)
    obj["open_axis_y"] = float(axis.y)
    obj["open_axis_z"] = float(axis.z)
    obj["open_angle"] = float(angle)


def mesh_rows(name, rows, mat):
    bm = bmesh.new()
    built = [[bm.verts.new(B(*p)) for p in row] for row in rows]
    for i in range(len(built) - 1):
        a, b = built[i], built[i + 1]
        if len(a) == 1:
            for k in range(len(b)):
                try:
                    bm.faces.new((a[0], b[k], b[(k + 1) % len(b)]))
                except ValueError:
                    pass
        elif len(a) == len(b):
            m = len(a)
            for k in range(m):
                try:
                    bm.faces.new((a[k], b[k], b[(k + 1) % m], a[(k + 1) % m]))
                except ValueError:
                    pass
    return new_mesh_obj(name, bm, [mat])


def add_tire(name, cx, cy, cz, radius, tube, side, mat):
    rows = []
    n_maj, n_min = 64, 16
    for i in range(n_maj):
        a = 2.0 * math.pi * i / n_maj
        row = []
        major = radius - tube
        for j in range(n_min):
            b = 2.0 * math.pi * j / n_min
            y = cy + major * math.cos(a) + tube * math.cos(b) * math.cos(a)
            z = cz + major * math.sin(a) + tube * math.cos(b) * math.sin(a)
            x = cx + side * tube * math.sin(b)
            row.append((x, y, z))
        rows.append(row)
    rows.append(rows[0])
    return mesh_rows(name, rows, mat)


def add_cover(name, cy, cz, radius, face_x, side, mat, dish):
    steps, segs = 8, 40
    rings = []
    for s in range(steps + 1):
        u = s / steps
        r = radius * u
        inset = dish * ((1.0 - u) ** 1.4)
        x = side * (abs(face_x) - inset)
        count = 1 if s == 0 else segs
        row = []
        for k in range(count):
            a = 0.0 if count == 1 else 2.0 * math.pi * k / count
            row.append((x, cy + r * math.cos(a), cz + r * math.sin(a)))
        rings.append(row)
    return mesh_rows(name, rings, mat)


def add_box(name, center, size, mat, tilt=0.0, subdiv=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    cx, cy, cz = center
    sx, sy, sz = size
    c, s = math.cos(tilt), math.sin(tilt)
    for v in bm.verts:
        x = cx + v.co.x * sx
        y = cy + v.co.y * sy
        z = cz + v.co.z * sz
        if tilt:
            y -= cy
            z -= cz
            y, z = y * c - z * s, y * s + z * c
            y += cy
            z += cz
        v.co = Vector(B(x, y, z))
    obj = new_mesh_obj(name, bm, [mat])
    if subdiv:
        mod = obj.modifiers.new("sub", "SUBSURF")
        mod.levels = subdiv
        apply_mods(obj)
    return obj


def add_bar(name, x0, x1, y, z, h, d, mat):
    bm = bmesh.new()
    verts = []
    for x in (x0, x1):
        for yy in (y - h * 0.5, y + h * 0.5):
            for zz in (z - d * 0.5, z + d * 0.5):
                verts.append(bm.verts.new(B(x, yy, zz)))
    bmesh.ops.convex_hull(bm, input=verts)
    return new_mesh_obj(name, bm, [mat])


def outermost(obj, z, side, y0, y1):
    best = None
    for x, y, zz in world_verts(obj):
        if side * x <= 0 or abs(zz - z) > 0.15 or not (y0 < y < y1):
            continue
        if best is None or abs(x) > abs(best):
            best = x
    return best


def aim(cam, loc, target):
    cam.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def render_to(path, loc, target, lens=64, ortho=None):
    cam = bpy.data.objects["Cam"]
    aim(cam, loc, target)
    cam.data.type = "ORTHO" if ortho else "PERSP"
    if ortho:
        cam.data.ortho_scale = ortho
    else:
        cam.data.lens = lens
    bpy.context.scene.camera = cam
    bpy.context.scene.render.filepath = path
    bpy.context.view_layer.update()
    bpy.ops.render.render(write_still=True)
    print("rendered", path)


def bbox_three():
    xs, ys, zs = [], [], []
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH" or not obj.get("cab"):
            continue
        for corner in obj.bound_box:
            x, y, z = from_b(obj.matrix_world @ Vector(corner))
            xs.append(x)
            ys.append(y)
            zs.append(z)
    print(
        "size W {:.3f} H {:.3f} L {:.3f}  y {:.3f}..{:.3f}".format(
            max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs), min(ys), max(ys)
        )
    )


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"

    gold = make_mat("Gold", srgb(214, 162, 58), 1.0, 0.20, coat=0.6)
    glass = make_mat("Glass", srgb(10, 14, 18), 0.0, 0.035, transmission=0.94)
    black = make_mat("Black", srgb(16, 15, 14), 0.4, 0.5)
    door_r = make_mat("DoorR", srgb(214, 162, 58), 1.0, 0.20, coat=0.6)
    door_l = make_mat("DoorL", srgb(214, 162, 58), 1.0, 0.20, coat=0.6)
    door_gr = make_mat("DoorGlassR", srgb(10, 14, 18), 0.0, 0.035, transmission=0.94)
    door_gl = make_mat("DoorGlassL", srgb(10, 14, 18), 0.0, 0.035, transmission=0.94)
    for pane in (glass, door_gr, door_gl):
        pane.diffuse_color = srgb(55, 90, 120)
    trunk_m = make_mat("Trunk", srgb(214, 162, 58), 1.0, 0.20, coat=0.6)
    inner = make_mat("Inner", srgb(24, 22, 20), 0.05, 0.7)
    rubber = make_mat("Rubber", srgb(6, 6, 6), 0.0, 0.98)
    seat_m = make_mat("Seat", srgb(138, 126, 110), 0.0, 0.7)
    cabin_m = make_mat("Cabin", srgb(36, 33, 30), 0.06, 0.84)
    bay_m = make_mat("Bay", srgb(96, 88, 76), 0.0, 0.9)
    lamp_m = make_mat("Lamp", srgb(255, 248, 236), 0.0, 0.2, emission=srgb(255, 246, 230), emit_strength=10.0)
    tail_m = make_mat("TailLamp", srgb(120, 18, 14), 0.0, 0.32, emission=srgb(210, 28, 20), emit_strength=5.0)
    screen_m = make_mat("Screen", srgb(8, 10, 12), 0.35, 0.18, emission=srgb(20, 32, 40), emit_strength=1.4)

    mats = [gold, glass, black, door_r, door_gl, door_l, door_gr, trunk_m, inner]
    # DoorGlassL was inserted before DoorL to match the list above. Index by name.
    index = {m.name: i for i, m in enumerate(mats)}

    body = build_body(mats, index)
    sub = body.modifiers.new("sub", "SUBSURF")
    sub.levels = SUBDIV
    sub.render_levels = SUBDIV
    apply_mods(body)
    print("body", len(body.data.vertices), "verts", len(body.data.polygons), "faces")

    door_r_obj = split_materials(body, ["DoorR", "DoorGlassR"], "DoorR")
    door_l_obj = split_materials(body, ["DoorL", "DoorGlassL"], "DoorL")
    trunk_obj = split_materials(body, ["Trunk"], "Trunk")
    for part in (door_r_obj, door_l_obj, trunk_obj, body):
        if part is None:
            raise RuntimeError("missing panel")
        print(part.name, len(part.data.polygons))

    for part in (door_r_obj, door_l_obj, trunk_obj):
        solidify(part, 0.022)

    hr = door_hinge(door_r_obj, 1)
    hl = door_hinge(door_l_obj, -1)
    ht = trunk_hinge(trunk_obj)
    print("hinge R", tuple(round(v, 3) for v in hr), "L", tuple(round(v, 3) for v in hl), "T", tuple(round(v, 3) for v in ht))

    hinge_r = empty("HingeDoorR", hr)
    hinge_l = empty("HingeDoorL", hl)
    hinge_t = empty("HingeTrunk", ht)
    tag_hinge(hinge_r, DOOR_AXIS_R, DOOR_ANGLE)
    tag_hinge(hinge_l, DOOR_AXIS_L, DOOR_ANGLE)
    tag_hinge(hinge_t, TRUNK_AXIS, TRUNK_ANGLE)
    parent_keep(door_r_obj, hinge_r)
    parent_keep(door_l_obj, hinge_l)
    parent_keep(trunk_obj, hinge_t)

    for tag, z, radius, side in (
        ("FR", FRONT_Z, FRONT_R, 1),
        ("FL", FRONT_Z, FRONT_R, -1),
        ("RR", REAR_Z, REAR_R, 1),
        ("RL", REAR_Z, REAR_R, -1),
    ):
        lip = outermost(body, z, side, radius * 0.7, radius * 2.15)
        if not lip:
            lip = side * half_width(t_of(z))
        tube = radius * 0.09
        face = lip - side * 0.012
        center_x = face - side * (tube + 0.006)
        add_tire(f"Tire{tag}", center_x, radius, z, radius, tube, side, rubber)
        add_cover(f"Cover{tag}", radius, z, radius * 0.90, abs(face) - 0.004, side, gold, 0.012)
        add_cover(f"Cap{tag}", radius, z, radius * 0.14, abs(face) - 0.001, side, black, 0.002)

    for sx, tag in ((-0.33, "L"), (0.33, "R")):
        add_box(f"Cushion{tag}", (sx, 0.50, 0.08), (0.46, 0.10, 0.48), seat_m, subdiv=2)
        add_box(f"Back{tag}", (sx, 0.78, -0.08), (0.44, 0.38, 0.09), seat_m, tilt=-0.45, subdiv=2)
    add_box("Armrest", (0.0, 0.58, 0.06), (0.14, 0.07, 0.26), seat_m, subdiv=2)
    add_box("Screen", (0.0, 0.78, 0.62), (0.46, 0.26, 0.018), screen_m, tilt=0.18, subdiv=1)
    add_box("Dash", (0.0, 0.64, 0.70), (1.05, 0.08, 0.22), cabin_m, subdiv=2)
    add_box("Floor", (0.0, 0.40, 0.15), (1.05, 0.04, 0.9), cabin_m, subdiv=1)
    add_box("Bulkhead", (0.0, 0.78, -0.48), (1.15, 0.55, 0.04), cabin_m, subdiv=1)
    add_box("TrunkFloor", (0.0, 0.55, -1.55), (0.55, 0.03, 0.42), bay_m, subdiv=1)

    front_lamp = add_bar("FrontLamp", -0.58, 0.58, 0.55, NOSE - 0.22, 0.014, 0.01, lamp_m)
    rear_lamp = add_bar("RearLamp", -0.48, 0.48, 0.72, TAIL + 0.18, 0.016, 0.01, tail_m)
    parent_keep(rear_lamp, hinge_t)
    add_bar("BumperLampR", 0.22, 0.55, 0.38, TAIL + 0.08, 0.03, 0.012, tail_m)
    add_bar("BumperLampL", -0.55, -0.22, 0.38, TAIL + 0.08, 0.03, 0.012, tail_m)

    root = empty("Cybercab", (0.0, 0.0, 0.0))
    for obj in list(scene.objects):
        if obj.get("cab") and obj is not root and obj.parent is None:
            parent_keep(obj, root)

    for obj in scene.objects:
        if obj.type == "MESH" and obj.get("cab"):
            obj.data.name = obj.name

    bbox_three()

    world = bpy.data.worlds.new("Studio")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.02, 0.018, 0.016, 1.0)
    bg.inputs["Strength"].default_value = 0.2
    scene.world = world

    def area(name, loc, energy, size, color):
        light = bpy.data.lights.new(name, "AREA")
        light.energy = energy
        light.size = size
        light.color = color
        obj = bpy.data.objects.new(name, light)
        obj.location = Vector(loc)
        scene.collection.objects.link(obj)
        direction = Vector((0.0, 0.0, 0.6)) - obj.location
        obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    area("Key", B(-3.0, 4.6, 3.2), 2800, 3.2, (1.0, 0.93, 0.84))
    area("Fill", B(3.6, 2.0, 1.6), 800, 4.0, (0.72, 0.8, 0.9))
    area("Rim", B(0.2, 2.8, -3.8), 1600, 2.4, (1.0, 0.75, 0.42))

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.clip_start = 0.05
    cam_data.clip_end = 80.0
    cam = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam)

    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    try:
        scene.display.shading.background_type = "WORLD"
    except Exception:
        pass
    scene.render.image_settings.file_format = "PNG"
    scene.render.resolution_percentage = 100
    target = B(0.0, 0.64, 0.0)

    def shot(name, loc, ortho, lens, res, tgt=None):
        scene.render.resolution_x, scene.render.resolution_y = res
        render_to(os.path.join(PREVIEW, name + ".png"), loc, tgt or target, lens=lens, ortho=ortho)

    shot("side", (8.0, 0.0, 0.72), 5.5, 50, (1600, 860))
    shot("front", (0.0, -8.0, 0.72), 2.6, 50, (1100, 800))
    shot("rear", (0.0, 8.0, 0.75), 2.7, 50, (1100, 800))
    shot("top", (0.02, -0.01, 9.0), 5.2, 50, (1400, 780), B(0.0, 0.4, 0.0))
    shot("threeq", (3.6, -5.4, 1.55), None, 70, (1500, 900))

    set_hinge_angle(hinge_l, DOOR_AXIS_L, DOOR_ANGLE)
    bpy.context.view_layer.update()
    shot("door", (3.8, -4.6, 1.35), None, 58, (1500, 900))
    set_hinge_angle(hinge_l, DOOR_AXIS_L, 0.0)

    set_hinge_angle(hinge_t, TRUNK_AXIS, TRUNK_ANGLE)
    bpy.context.view_layer.update()
    shot("trunk", (-3.4, 5.0, 1.4), None, 58, (1500, 900), B(0.0, 0.7, -0.6))
    set_hinge_angle(hinge_t, TRUNK_AXIS, 0.0)
    bpy.context.view_layer.update()

    if os.environ.get("CAB_CYCLES", "0") == "1":
        scene.render.engine = "CYCLES"
        scene.cycles.device = "CPU"
        scene.cycles.samples = int(os.environ.get("CAB_SAMPLES", "32"))
        scene.cycles.use_denoising = True
        try:
            scene.view_settings.view_transform = "AgX"
        except Exception:
            pass
        shot("beauty", (3.5, -5.2, 1.45), None, 68, (1400, 880))
        set_hinge_angle(hinge_l, DOOR_AXIS_L, DOOR_ANGLE)
        bpy.context.view_layer.update()
        shot("beauty-door", (3.6, -4.5, 1.25), None, 56, (1400, 880))
        set_hinge_angle(hinge_l, DOOR_AXIS_L, 0.0)
        set_hinge_angle(hinge_t, TRUNK_AXIS, TRUNK_ANGLE)
        bpy.context.view_layer.update()
        shot("beauty-trunk", (-3.2, 4.8, 1.35), None, 58, (1400, 880), B(0.0, 0.72, -0.5))
        set_hinge_angle(hinge_t, TRUNK_AXIS, 0.0)
        bpy.context.view_layer.update()

    for obj in scene.objects:
        obj.select_set(bool(obj.get("cab")))
    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_extras=True,
        export_yup=True,
        export_cameras=False,
        export_lights=False,
    )
    print("exported", GLB_PATH, os.path.getsize(GLB_PATH))


if __name__ == "__main__":
    main()
