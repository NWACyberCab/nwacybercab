# Cybercab studio model.
# Coarse quad cage, Catmull-Clark subdivision, then wheel-arch booleans.
# The windshield and the door glass are separate transparent panes.
# The roof stays gold. Doors swing out and up about the front fender.
# The tail cap lifts; the bumper stays.
# Run: blender --background --python tools/build_cybercab.py

import math
import os

import bpy
import bmesh
from mathutils import Matrix, Quaternion, Vector

ROOT = os.environ.get("CAB_ROOT", "/agent/repos/nwacybercab")
GLB_PATH = os.path.join(ROOT, "models", "cybercab.glb")
PREVIEW = os.environ.get("CAB_PREVIEW", "/tmp/cab-preview")
os.makedirs(os.path.dirname(GLB_PATH), exist_ok=True)
os.makedirs(PREVIEW, exist_ok=True)

# z forward (nose +), y up, x to the right. Blender gets B().
# z, roof, belly, half-width. Kept taut. Gold and the canopy carry the pebble read.
STATIONS = [
    (-2.12, 0.78, 0.40, 0.48),
    (-1.86, 0.98, 0.26, 0.64),
    (-1.52, 1.14, 0.17, 0.73),
    (-1.14, 1.26, 0.155, 0.78),
    (-0.70, 1.35, 0.15, 0.83),
    (-0.22, 1.40, 0.15, 0.86),
    (0.16, 1.405, 0.15, 0.872),
    (0.50, 1.36, 0.15, 0.878),
    (0.70, 1.16, 0.15, 0.880),
    (0.96, 0.88, 0.152, 0.878),
    (1.26, 0.84, 0.155, 0.868),
    (1.54, 0.86, 0.16, 0.848),
    (1.82, 0.74, 0.22, 0.70),
    (2.04, 0.62, 0.30, 0.52),
    (2.20, 0.52, 0.38, 0.34),
]

# name, z, tire radius, arch radius. Rear is larger and sits inboard.
WHEELS = (
    ("F", 1.50, 0.330, 0.372),
    ("R", -1.18, 0.372, 0.418),
)
TIRE_DROP = 0.02

# Side-view shut lines, (z, y). The door front edge is the dihedral hinge.
DOOR_ZY = (
    (1.00, 0.42),
    (0.02, 0.40),
    (0.02, 1.08),
    (0.52, 1.10),
)
WINDOW_ZY = (
    (0.84, 0.70),
    (0.14, 0.68),
    (0.14, 1.02),
    (0.46, 1.04),
)

# Half-section fractions: (x / half_width, y within belly..roof). Flat roof, flat side, round corners.
SECTION = (
    (0.00, 1.000),
    (0.34, 0.993),
    (0.66, 0.962),
    (0.88, 0.890),
    (0.985, 0.760),
    (1.000, 0.540),
    (1.000, 0.320),
    (0.965, 0.145),
    (0.68, 0.018),
    (0.00, 0.000),
)


def clamp(v, a, b):
    return max(a, min(b, v))


def B(x, y, z):
    return (x, -z, y)


def from_b(co):
    return (co.x, co.z, -co.y)


def model_normal(n):
    return (n.x, n.z, -n.y)


def to_blender_axis(axis):
    return Vector((axis.x, -axis.z, axis.y)).normalized()


def srgb(r, g, b):
    def f(u):
        u = u / 255.0
        return u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    return (f(r), f(g), f(b), 1.0)


def set_input(node, names, value):
    for name in names:
        sock = node.inputs.get(name)
        if sock is not None:
            sock.default_value = value
            return


def make_mat(name, rgba, metallic, roughness, transmission=0.0, emission=None, emit=0.0, coat=0.0):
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
        set_input(bsdf, ["Thickness"], 0.02)
    if emission is not None:
        set_input(bsdf, ["Emission Color", "Emission"], emission)
        set_input(bsdf, ["Emission Strength"], emit)
    if coat:
        set_input(bsdf, ["Coat Weight", "Clearcoat"], coat)
        set_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.28)
    mat.use_backface_culling = False
    return mat


def link_obj(obj):
    bpy.context.scene.collection.objects.link(obj)
    obj["cab"] = 1
    return obj


def shade_smooth(obj):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    try:
        bpy.ops.object.shade_smooth()
    except Exception as exc:
        print("shade", exc)
    obj.select_set(False)


def finish_mesh(name, bm, materials):
    for face in bm.faces:
        face.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    for mat in materials:
        obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj = link_obj(obj)
    shade_smooth(obj)
    return obj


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


def section_pts(roof, belly, width):
    span = max(0.05, roof - belly)
    return [(fx * width, belly + fy * span) for fx, fy in SECTION]


def build_cage():
    bm = bmesh.new()
    rings = []
    for z, roof, belly, width in STATIONS:
        pts = section_pts(roof, belly, width)
        right = [bm.verts.new(B(x, y, z)) for x, y in pts]
        left = []
        last = len(pts) - 1
        for j, (x, y) in enumerate(pts):
            if j == 0 or j == last:
                left.append(right[j])
            else:
                left.append(bm.verts.new(B(-x, y, z)))
        rings.append(right + left[-2:0:-1])

    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        n = len(a)
        for j in range(n):
            j2 = (j + 1) % n
            try:
                face = bm.faces.new((a[j], b[j], b[j2], a[j2]))
                face.smooth = True
            except ValueError:
                pass

    def cap(ring, z_pole, y_pole):
        pole = bm.verts.new(B(0.0, y_pole, z_pole))
        n = len(ring)
        for j in range(n):
            try:
                face = bm.faces.new((ring[j], ring[(j + 1) % n], pole))
                face.smooth = True
            except ValueError:
                pass

    nose = STATIONS[-1]
    tail = STATIONS[0]
    cap(rings[-1], nose[0] + 0.07, (nose[1] + nose[2]) * 0.5)
    cap(rings[0], tail[0] - 0.06, (tail[1] + tail[2]) * 0.5)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=0.0001)
    open_edges = [e for e in bm.edges if not e.is_manifold]
    print("cage verts", len(bm.verts), "faces", len(bm.faces), "open", len(open_edges))
    return bm


def cut_arches(body):
    for name, z, tire_r, arch_r in WHEELS:
        cy = tire_r + TIRE_DROP
        for side in (1.0, -1.0):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=96,
                radius=arch_r,
                depth=0.72,
                location=B(side * 0.78, cy, z),
                rotation=(0.0, math.pi / 2.0, 0.0),
            )
            cyl = bpy.context.active_object
            mod = body.modifiers.new("arch", "BOOLEAN")
            mod.operation = "DIFFERENCE"
            mod.object = cyl
            mod.solver = "EXACT"
            apply_mods(body)
            bpy.data.objects.remove(cyl, do_unlink=True)
            print("arch", name, int(side), "faces", len(body.data.polygons))
    shade_smooth(body)


def face_info(face):
    c = face.calc_center_median()
    x, y, z = from_b(c)
    nx, ny, nz = model_normal(face.normal)
    return x, y, z, nx, ny, nz


def hull_cutter(points):
    """Closed convex cutter. points are model-space (x, y, z). Not part of the export."""
    mesh = bpy.data.meshes.new("cutter")
    obj = bpy.data.objects.new("cutter", mesh)
    link_obj(obj)
    obj["cab"] = 0
    bm = bmesh.new()
    verts = [bm.verts.new(B(*p)) for p in points]
    bmesh.ops.convex_hull(bm, input=verts)
    bm.to_mesh(mesh)
    bm.free()
    return obj


def cutter_planes(obj):
    bpy.context.view_layer.update()
    mw = obj.matrix_world
    nmat = mw.to_3x3()
    planes = []
    for poly in obj.data.polygons:
        center = mw @ poly.center
        normal = (nmat @ poly.normal).normalized()
        planes.append((center, normal))
    return planes


def delete_coplanar(obj, planes, eps=0.006):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    kill = []
    for face in bm.faces:
        center = face.calc_center_median()
        normal = face.normal.normalized()
        for pc, pn in planes:
            if abs(normal.dot(pn)) > 0.972 and abs((center - pc).dot(pn)) < eps:
                kill.append(face)
                break
    bmesh.ops.delete(bm, geom=kill, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(obj.data)
    obj.data.update()
    bm.free()
    return len(kill)


def assign_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.material_index = 0
        poly.use_smooth = True


def ensure_outward(obj, prefer):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    acc = Vector((0.0, 0.0, 0.0))
    for face in bm.faces:
        nx, ny, nz = model_normal(face.normal)
        acc += Vector((nx, ny, nz)) * face.calc_area()
    if acc.dot(Vector(prefer)) < 0.0:
        bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
    bm.to_mesh(obj.data)
    bm.free()


def boolean_op(target, cutter, operation):
    mod = target.modifiers.new("cut", "BOOLEAN")
    mod.operation = operation
    mod.object = cutter
    mod.solver = "EXACT"
    apply_mods(target)


def extract_piece(snapshot, cutter, name, mat, prefer):
    """Skin of the closed body that lies inside the cutter."""
    planes = cutter_planes(cutter)
    piece = snapshot.copy()
    piece.data = snapshot.data.copy()
    piece.name = name
    link_obj(piece)
    boolean_op(piece, cutter, "INTERSECT")
    removed = delete_coplanar(piece, planes)
    assign_mat(piece, mat)
    ensure_outward(piece, prefer)
    shade_smooth(piece)
    print(name, "faces", len(piece.data.polygons), "caps", removed)
    return piece, planes


def punch(body, cutter, planes):
    boolean_op(body, cutter, "DIFFERENCE")
    delete_coplanar(body, planes)
    shade_smooth(body)


def prism_points(outline_zy, x0, x1):
    """outline_zy is (z, y) pairs. Extrude across x."""
    pts = []
    for z, y in outline_zy:
        pts.append((x0, y, z))
        pts.append((x1, y, z))
    return pts


def slab_points(x0, x1, y0, y1, z0, z1):
    pts = []
    for x in (x0, x1):
        for y in (y0, y1):
            for z in (z0, z1):
                pts.append((x, y, z))
    return pts


def windshield_points():
    """Thick slab lying on the steep windshield, narrower than the A-pillars."""
    header = Vector((0.52, 1.34, 0.0))
    cowl = Vector((1.02, 0.84, 0.0))
    tangent = cowl - header
    normal = Vector((tangent.y, -tangent.x, 0.0)).normalized()
    if normal.y < 0.0:
        normal = -normal
    pts = []
    for end in (header, cowl):
        for sign in (-1.0, 1.0):
            center = end + normal * (sign * 0.28)
            for x in (-0.62, 0.62):
                pts.append((x, center.y, center.x))
    return pts


def split_window(door, outline_zy, glass_mat):
    """Bisect only this door panel and lift the inner polygon out as glass."""
    bm = bmesh.new()
    bm.from_mesh(door.data)
    n = len(outline_zy)
    cz = sum(p[0] for p in outline_zy) / n
    cy = sum(p[1] for p in outline_zy) / n
    planes = []
    for i in range(n):
        z1, y1 = outline_zy[i]
        z2, y2 = outline_zy[(i + 1) % n]
        p1 = Vector(B(0.0, y1, z1))
        edge = Vector(B(0.0, y2, z2)) - p1
        normal = edge.cross(Vector((1.0, 0.0, 0.0)))
        if normal.length < 1e-8:
            continue
        normal.normalize()
        if (Vector(B(0.0, cy, cz)) - p1).dot(normal) < 0.0:
            normal = -normal
        planes.append((p1.copy(), normal.copy()))
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(
            bm, geom=geom, dist=0.0001, plane_co=p1, plane_no=normal,
            clear_inner=False, clear_outer=False,
        )
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    inside = []
    for face in bm.faces:
        center = face.calc_center_median()
        if all((center - co).dot(no) >= -1e-4 for co, no in planes):
            inside.append(face)
    if len(inside) < 4:
        bm.free()
        print("window missed", door.name, len(inside))
        return None
    gbm = bmesh.new()
    vmap = {}
    for face in inside:
        verts = []
        for vert in face.verts:
            nv = vmap.get(vert.index)
            if nv is None:
                nv = gbm.verts.new(vert.co)
                vmap[vert.index] = nv
            verts.append(nv)
        nf = gbm.faces.new(verts)
        nf.smooth = True
    bmesh.ops.delete(bm, geom=inside, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(door.data)
    door.data.update()
    bm.free()
    glass = finish_mesh(door.name + "Glass", gbm, [glass_mat])
    ensure_outward(glass, (1.0 if "R" in door.name else -1.0, 0.2, 0.0))
    print(door.name, "window", len(glass.data.polygons))
    return glass


def paint_inner(obj, inner_index, skip_names):
    slots = [m.name if m else "" for m in obj.data.materials]
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    cabin = Vector((0.0, 0.78, 0.15))
    for face in bm.faces:
        name = slots[face.material_index] if face.material_index < len(slots) else ""
        if any(key in name for key in skip_names):
            continue
        x, y, z = from_b(face.calc_center_median())
        nx, ny, nz = model_normal(face.normal)
        toward = Vector((x, y, z)) - cabin
        if toward.length < 1e-6:
            continue
        toward.normalize()
        if nx * toward.x + ny * toward.y + nz * toward.z < 0.05:
            face.material_index = inner_index
    bm.to_mesh(obj.data)
    bm.free()


def solidify(obj, thickness, inner_mat, skip_names=("Glass",)):
    mod = obj.modifiers.new("solid", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = -1.0
    mod.use_rim = True
    mod.use_even_offset = True
    apply_mods(obj)
    if obj.data.materials.find(inner_mat.name) < 0:
        obj.data.materials.append(inner_mat)
    paint_inner(obj, obj.data.materials.find(inner_mat.name), skip_names)
    shade_smooth(obj)


def shrink_panel(obj, amount_x):
    """Pull a panel just inside the skin and in from its own outline so the shut line reads."""
    pts = [from_b(v.co) for v in obj.data.vertices]
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    cz = sum(p[2] for p in pts) / len(pts)
    for v in obj.data.vertices:
        x, y, z = from_b(v.co)
        x = cx + (x - cx) * 0.988
        y = cy + (y - cy) * 0.988
        z = cz + (z - cz) * 0.988
        if abs(x) > 0.15:
            x -= math.copysign(amount_x, x)
        v.co = Vector(B(x, y, z))


def inset_along_normal(obj, dist):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.normal_update()
    for v in bm.verts:
        v.co -= v.normal * dist
    bm.to_mesh(obj.data)
    bm.free()


def empty(name, loc):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.15
    obj.location = Vector(B(*loc))
    return link_obj(obj)


def parent_keep(child, parent):
    bpy.context.view_layer.update()
    world = child.matrix_world.copy()
    child.parent = parent
    child.matrix_parent_inverse = Matrix.Identity(4)
    child.matrix_world = world
    bpy.context.view_layer.update()


def tag_hinge(obj, axis, angle):
    obj["open_axis_x"] = float(axis.x)
    obj["open_axis_y"] = float(axis.y)
    obj["open_axis_z"] = float(axis.z)
    obj["open_angle"] = float(angle)


def set_hinge_angle(obj, axis, angle):
    obj.rotation_mode = "QUATERNION"
    if abs(angle) < 1e-8:
        obj.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        return
    obj.rotation_quaternion = Quaternion(to_blender_axis(axis), angle)


def world_verts(obj):
    bpy.context.view_layer.update()
    return [from_b(obj.matrix_world @ v.co) for v in obj.data.vertices]


def choose_rotation(pivot, axis, sample, want_outward_side):
    """Pick the signed angle that lifts the sample and carries it outward."""
    pivot_v = Vector(pivot)
    axis_v = Vector(axis).normalized()
    sample_v = Vector(sample)
    best = None
    for sign in (1.0, -1.0):
        for deg in (62, 72, 82, 92):
            ang = sign * math.radians(deg)
            out = pivot_v + Quaternion(axis_v, ang) @ (sample_v - pivot_v)
            lift = out.y - sample_v.y
            outward = (abs(out.x) - abs(sample_v.x)) * (1.0 if want_outward_side else 1.0)
            score = lift * 1.3 + outward
            if out.y < 1.65:
                score -= 1.5
            if outward < 0.05:
                score -= 1.0
            if best is None or score > best[0]:
                best = (score, ang, out)
    print(
        "swing",
        tuple(round(c, 3) for c in sample),
        "->",
        tuple(round(c, 3) for c in best[2]),
        "deg",
        round(math.degrees(best[1]), 1),
    )
    return best[1], best[2]


def apply_world(obj):
    """Bake the world transform into the mesh and clear parent, location, and rotation."""
    bpy.context.view_layer.update()
    mw = obj.matrix_world.copy()
    if obj.parent is not None:
        obj.parent = None
        obj.matrix_world = mw
        bpy.context.view_layer.update()
        mw = obj.matrix_world.copy()
    for vert in obj.data.vertices:
        vert.co = mw @ vert.co
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
    obj.matrix_world = Matrix.Identity(4)
    bpy.context.view_layer.update()


def rebase_to_point(obj, corner_b):
    """Put corner_b at the object origin. World positions stay put. No rotation."""
    bpy.context.view_layer.update()
    mw = obj.matrix_world.copy()
    if obj.parent is not None:
        parent = obj.parent
        obj.parent = None
        obj.matrix_world = mw
        bpy.context.view_layer.update()
        mw = obj.matrix_world.copy()
        parent = parent  # kept only so the caller can reparent
    for vert in obj.data.vertices:
        vert.co = mw @ vert.co - corner_b
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
    obj.matrix_world = Matrix.Translation(corner_b)
    bpy.context.view_layer.update()


def door_hinge_setup(obj, side):
    """Roll the panel about world forward through the highest front vertex."""
    pts = [Vector(p) for p in world_verts(obj)]
    ymax = max(p.y for p in pts)
    top = [p for p in pts if p.y >= ymax - 0.04]
    # Highest vertex on the front of that top edge, not the low nose of the cut.
    H = max(top, key=lambda p: p.z)
    zmin = min(p.z for p in pts)
    rear = [p for p in pts if p.z <= zmin + 0.08]
    rb = min(rear, key=lambda p: p.y)
    axis = Vector((0.0, 0.15, 1.0)).normalized()

    def baked(sign):
        rot = Matrix.Rotation(sign * math.radians(110.0), 4, axis)
        return H + rot @ (rb - H)

    # Positive roll lifts the right door outboard. The left door is the mirror.
    sign = 1.0 if side > 0 else -1.0
    opened = baked(sign)
    if opened.y < rb.y:
        sign = -sign
        opened = baked(sign)
    lift = opened.y - rb.y
    outward = abs(opened.x) - abs(rb.x)
    print(
        "door",
        "L" if side < 0 else "R",
        "H", tuple(round(c, 3) for c in H),
        "rear", tuple(round(c, 3) for c in rb),
        "open", tuple(round(c, 3) for c in opened),
        "dY", round(lift, 3),
        "dX", round(outward, 3),
        "deg", round(sign * 110.0, 1),
    )
    if lift < 0.40 or outward < 0.25:
        print("DOOR TEST FAILED")
        raise SystemExit(2)
    print("DOOR TEST PASSED")
    kids = [child for child in list(obj.children) if child.type == "MESH"]
    for kid in kids:
        apply_world(kid)
    apply_world(obj)
    if kids:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        for kid in kids:
            kid.select_set(True)
        bpy.ops.object.join()
    corner_b = Vector(B(H.x, H.y, H.z))
    rebase_to_point(obj, corner_b)
    parked = world_verts(obj)
    if parked:
        print(
            "parked",
            "L" if side < 0 else "R",
            "y",
            round(min(p[1] for p in parked), 3),
            round(max(p[1] for p in parked), 3),
        )
    return (H.x, H.y, H.z), axis, sign * math.radians(110.0)


def trunk_hinge_setup(obj):
    pts = world_verts(obj)
    zmax = max(p[2] for p in pts)
    front = [p for p in pts if p[2] > zmax - 0.06]
    top = [p for p in front if p[1] > sum(q[1] for q in front) / len(front)]
    use = top or front
    hy = sum(p[1] for p in use) / len(use)
    hz = sum(p[2] for p in use) / len(use)
    pivot = (0.0, hy, hz)
    axis = Vector((1.0, 0.0, 0.0))
    sample = min(pts, key=lambda p: p[2])
    # A fixed angle keeps the bumper in frame and the lid clearly raised.
    for sign in (1.0, -1.0):
        ang = sign * math.radians(62)
        out = Vector(pivot) + Quaternion(axis, ang) @ (Vector(sample) - Vector(pivot))
        if out.y > sample[1] + 0.35:
            print("trunk sample", tuple(round(c, 3) for c in sample), "->", tuple(round(c, 3) for c in out))
            return pivot, axis, ang
    return pivot, axis, math.radians(62)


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
    for face in bm.faces:
        face.smooth = True
    return finish_mesh(name, bm, [mat])


def add_tire(name, cx, cy, cz, radius, tube, side, mat):
    rows = []
    segs_a, segs_b = 64, 18
    major = radius - tube
    for i in range(segs_a):
        a = 2.0 * math.pi * i / segs_a
        row = []
        for j in range(segs_b):
            b = 2.0 * math.pi * j / segs_b
            y = cy + major * math.cos(a) + tube * math.cos(b) * math.cos(a)
            z = cz + major * math.sin(a) + tube * math.cos(b) * math.sin(a)
            x = cx + side * tube * math.sin(b)
            row.append((x, y, z))
        rows.append(row)
    rows.append(rows[0])
    return mesh_rows(name, rows, mat)


def cover_profile(u):
    """Inward offset of the gold disc. u = 0 center, u = 1 rim."""
    if u > 0.94:
        return 0.0
    if u > 0.82:
        return 0.010
    if u > 0.62:
        return 0.016
    if u > 0.28:
        return 0.020 + 0.018 * (0.62 - u)
    return 0.012


def add_cover(name, cy, cz, radius, face_x, side, mat):
    steps, segs = 10, 56
    rings = []
    for s in range(steps + 1):
        u = s / steps
        r = radius * u
        dish = cover_profile(u)
        x = side * (abs(face_x) - dish)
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
    obj = finish_mesh(name, bm, [mat])
    if subdiv:
        mod = obj.modifiers.new("sub", "SUBSURF")
        mod.levels = subdiv
        apply_mods(obj)
        shade_smooth(obj)
    return obj


def add_bar(name, x0, x1, y, z, h, d, mat):
    bm = bmesh.new()
    verts = [
        bm.verts.new(B(x, yy, zz))
        for x in (x0, x1)
        for yy in (y - h / 2.0, y + h / 2.0)
        for zz in (z - d / 2.0, z + d / 2.0)
    ]
    bmesh.ops.convex_hull(bm, input=verts)
    return finish_mesh(name, bm, [mat])


def arch_lip_x(obj, z, y, side):
    best = None
    for x, yy, zz in world_verts(obj):
        if side * x < 0.25:
            continue
        if abs(zz - z) < 0.08 and abs(yy - y) < 0.10:
            if best is None or abs(x) > abs(best):
                best = x
    return best


def aim(cam, loc, target):
    cam.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def render_to(path, loc, target, lens=58, ortho=None):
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


def bbox_model(obj):
    pts = world_verts(obj)
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    zs = [p[2] for p in pts]
    return (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"

    # Champagne paint. Rough enough that a dark studio still reads as gold, not a black mirror.
    gold_rgba = srgb(164, 120, 54)
    gold = make_mat("Gold", gold_rgba, 0.84, 0.24, coat=0.55)
    glass = make_mat("Glass", srgb(52, 64, 72), 0.0, 0.05, transmission=0.78)
    black = make_mat("Black", srgb(14, 14, 14), 0.08, 0.62)
    door_gold = make_mat("DoorGold", gold_rgba, 0.84, 0.24, coat=0.55)
    door_glass = make_mat("DoorGlass", srgb(52, 64, 72), 0.0, 0.05, transmission=0.78)
    trunk_m = make_mat("Trunk", gold_rgba, 0.84, 0.24, coat=0.55)
    inner = make_mat("Inner", srgb(22, 21, 20), 0.02, 0.72)
    rubber = make_mat("Rubber", srgb(12, 12, 12), 0.0, 0.94)
    seat_m = make_mat("Seat", srgb(72, 74, 78), 0.02, 0.48)
    cabin_m = make_mat("Cabin", srgb(36, 34, 32), 0.04, 0.78)
    lamp_m = make_mat("Lamp", srgb(255, 250, 242), 0.0, 0.18, emission=srgb(255, 248, 236), emit=8.0)
    tail_m = make_mat("TailLamp", srgb(160, 28, 22), 0.0, 0.28, emission=srgb(220, 32, 24), emit=3.5)

    bm = build_cage()
    body = finish_mesh("Body", bm, [gold, black, inner])
    sub = body.modifiers.new("sub", "SUBSURF")
    sub.levels = 2
    sub.render_levels = 2
    apply_mods(body)
    shade_smooth(body)
    print("subsurf", len(body.data.polygons))
    cut_arches(body)

    snapshot = body.copy()
    snapshot.data = body.data.copy()
    snapshot.name = "Snapshot"
    link_obj(snapshot)
    snapshot["cab"] = 0

    def trunk_points():
        def shut_z(y):
            t = clamp((y - 0.50) / 0.78, 0.0, 1.0)
            return -1.70 + t * 0.42
        pts = []
        for y in (0.48, 1.48):
            for x in (-1.35, 1.35):
                pts.append((x, y, shut_z(y)))
                pts.append((x, y, -2.85))
        return pts

    cutters = []

    def take(points, name, mat, prefer):
        cutter = hull_cutter(points)
        piece, planes = extract_piece(snapshot, cutter, name, mat, prefer)
        cutters.append((cutter, planes))
        return piece

    glass_obj = take(windshield_points(), "Windshield", glass, (0.0, 0.65, 0.75))
    door_r = take(prism_points(DOOR_ZY, 0.70, 1.30), "DoorR", door_gold, (1.0, 0.15, 0.0))
    door_l = take(prism_points(DOOR_ZY, -1.30, -0.70), "DoorL", door_gold, (-1.0, 0.15, 0.0))
    trunk = take(trunk_points(), "Trunk", trunk_m, (0.0, 0.35, -1.0))
    rocker = take(slab_points(-1.55, 1.55, -0.25, 0.36, -0.50, 0.88), "Rocker", black, (0.0, -1.0, 0.0))
    chin = take(slab_points(-1.1, 1.1, -0.1, 0.42, 1.90, 2.6), "Chin", black, (0.0, 0.1, 1.0))

    for cutter, planes in cutters:
        punch(body, cutter, planes)
        bpy.data.objects.remove(cutter, do_unlink=True)
    bpy.data.objects.remove(snapshot, do_unlink=True)

    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    black_index = body.data.materials.find("Black")
    if black_index < 0:
        body.data.materials.append(black)
        black_index = body.data.materials.find("Black")
    for face in bm.faces:
        x, y, z, nx, ny, nz = face_info(face)
        if z < -1.48 and y < 0.56:
            face.material_index = black_index
    bm.to_mesh(body.data)
    bm.free()

    if glass_obj and len(glass_obj.data.polygons) > 8:
        inset_along_normal(glass_obj, 0.008)
    else:
        print("windshield failed")
        glass_obj = None
    panes = []
    for door in (door_r, door_l):
        if not door or len(door.data.polygons) < 8:
            print("door failed", door)
            continue
        shrink_panel(door, 0.004)
        pane = split_window(door, WINDOW_ZY, door_glass)
        if pane:
            inset_along_normal(pane, 0.004)
            panes.append((door, pane))
        solidify(door, 0.026, inner, skip_names=("Glass",))
    for door, pane in panes:
        solidify(pane, 0.006, inner, skip_names=("Glass",))
        parent_keep(pane, door)
    if trunk and len(trunk.data.polygons) > 8:
        shrink_panel(trunk, 0.0)
        solidify(trunk, 0.026, inner, skip_names=())
    else:
        print("trunk failed")
        trunk = None
    for extra in (rocker, chin):
        if extra and len(extra.data.polygons) > 8:
            solidify(extra, 0.02, inner, skip_names=())
    solidify(body, 0.024, inner, skip_names=())

    bb = bbox_model(body)
    print("body bbox x", round(bb[0], 3), round(bb[1], 3), "y", round(bb[2], 3), round(bb[3], 3), "z", round(bb[4], 3), round(bb[5], 3))

    hinges = []
    if door_r:
        pr, ar, angr = door_hinge_setup(door_r, 1.0)
        hinge_r = empty("HingeDoorR", pr)
        tag_hinge(hinge_r, ar, angr)
        parent_keep(door_r, hinge_r)
        hinges.append((hinge_r, ar, angr, "R"))
        print("hinge R", tuple(round(v, 3) for v in pr), "axis", tuple(round(v, 3) for v in ar), "deg", round(math.degrees(angr), 1))
    if door_l:
        pl, al, angl = door_hinge_setup(door_l, -1.0)
        hinge_l = empty("HingeDoorL", pl)
        tag_hinge(hinge_l, al, angl)
        parent_keep(door_l, hinge_l)
        hinges.append((hinge_l, al, angl, "L"))
        print("hinge L", tuple(round(v, 3) for v in pl), "axis", tuple(round(v, 3) for v in al), "deg", round(math.degrees(angl), 1))
    if trunk:
        pt, at, angt = trunk_hinge_setup(trunk)
        hinge_t = empty("HingeTrunk", pt)
        tag_hinge(hinge_t, at, angt)
        parent_keep(trunk, hinge_t)
        hinges.append((hinge_t, at, angt, "T"))
        print("hinge T", tuple(round(v, 3) for v in pt), "axis", tuple(round(v, 3) for v in at), "deg", round(math.degrees(angt), 1))

    for name, z, tire_r, arch_r in WHEELS:
        cy = tire_r + TIRE_DROP
        tube = 0.058 if name == "R" else 0.052
        for side, tag in ((1.0, "R"), (-1.0, "L")):
            lip = arch_lip_x(body, z, cy, side)
            if lip is None:
                lip = side * (0.84 if name == "F" else 0.76)
            outer = lip - side * 0.012
            cx = outer - side * tube
            print("wheel", name + tag, "lip", round(lip, 3), "cx", round(cx, 3), "r", tire_r)
            add_tire(f"Tire{name}{tag}", cx, cy, z, tire_r, tube, side, rubber)
            add_cover(f"Cover{name}{tag}", cy, z, tire_r - 0.028, abs(outer) - 0.004, side, gold)

    # Two seats under the glass, side by side, high enough to read through the windshield.
    for sx, tag in ((-0.36, "L"), (0.36, "R")):
        add_box(f"Cushion{tag}", (sx, 0.50, 0.10), (0.46, 0.11, 0.50), seat_m, subdiv=2)
        add_box(f"Back{tag}", (sx, 0.84, -0.08), (0.42, 0.42, 0.10), seat_m, tilt=-0.42, subdiv=2)
        add_box(f"Head{tag}", (sx, 1.08, -0.16), (0.26, 0.16, 0.10), seat_m, tilt=-0.25, subdiv=2)
    add_box("Console", (0.0, 0.56, 0.08), (0.16, 0.10, 0.36), cabin_m, subdiv=2)
    add_box("Floor", (0.0, 0.34, 0.05), (1.20, 0.03, 1.15), cabin_m, subdiv=1)
    add_box("Bulkhead", (0.0, 0.78, -0.42), (1.25, 0.55, 0.05), cabin_m, subdiv=1)
    add_box("Dash", (0.0, 0.68, 0.62), (1.05, 0.08, 0.22), cabin_m, tilt=0.35, subdiv=1)
    add_box("Screen", (0.0, 0.86, 0.48), (0.42, 0.22, 0.015), make_mat("Screen", srgb(28, 30, 34), 0.1, 0.35), tilt=-0.15, subdiv=1)
    add_box("Cargo", (0.0, 0.46, -1.78), (0.85, 0.06, 0.55), cabin_m, subdiv=1)

    # Sit on the nose, no wider than the body there, so the bar does not spear out the sides.
    add_bar("FrontLamp", -0.42, 0.42, 0.50, 2.08, 0.014, 0.01, lamp_m)
    rear_lamp = add_bar("RearLamp", -0.48, 0.48, 0.78, -2.02, 0.016, 0.02, tail_m)
    if trunk:
        parent_keep(rear_lamp, hinge_t)

    root = empty("Cybercab", (0.0, 0.0, 0.0))
    for obj in list(scene.objects):
        if obj.get("cab") and obj is not root and obj.parent is None:
            parent_keep(obj, root)

    world = bpy.data.worlds.new("Studio")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.62, 0.62, 0.64, 1.0)
    bg.inputs["Strength"].default_value = 0.85
    scene.world = world

    def area(name, loc, energy, size, color):
        light = bpy.data.lights.new(name, "AREA")
        light.energy = energy
        light.size = size
        light.color = color
        obj = bpy.data.objects.new(name, light)
        obj.location = Vector(loc)
        scene.collection.objects.link(obj)
        direction = Vector((0.0, 0.0, 0.7)) - obj.location
        obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    area("Key", B(-3.2, 3.4, 3.6), 2500, 4.5, (1.0, 0.97, 0.92))
    area("Fill", B(3.4, 2.2, 1.5), 900, 5.0, (0.86, 0.90, 0.95))
    area("Rim", B(0.4, 2.6, -4.2), 700, 3.0, (1.0, 0.90, 0.75))

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.clip_start = 0.05
    cam_data.clip_end = 80.0
    cam = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.resolution_percentage = 100
    target = B(0.0, 0.72, 0.15)

    skip_render = os.environ.get("CAB_SKIP_RENDER") == "1"
    if not skip_render:
        scene.render.resolution_x, scene.render.resolution_y = 1400, 640
        render_to(os.path.join(PREVIEW, "side.png"), (7.6, 0.15, 0.85), target, ortho=5.6)
        scene.render.resolution_x, scene.render.resolution_y = 1200, 800
        render_to(os.path.join(PREVIEW, "front.png"), (3.4, -5.4, 1.55), target, lens=52)

    if door_l:
        set_hinge_angle(hinge_l, al, angl)
        bpy.context.view_layer.update()
        if not skip_render:
            render_to(os.path.join(PREVIEW, "door.png"), (-4.4, -3.2, 1.35), target, lens=46)
        set_hinge_angle(hinge_l, al, 0.0)
    if trunk:
        set_hinge_angle(hinge_t, at, angt)
        bpy.context.view_layer.update()
        if not skip_render:
            render_to(os.path.join(PREVIEW, "trunk.png"), (-4.2, 4.8, 1.35), B(0.0, 0.75, -1.1), lens=48)
        set_hinge_angle(hinge_t, at, 0.0)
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
