"""Build the devil props' models in Blender (B-30): horns (three shapes) and a tail with a bone chain and a spade tip.

Rerunnable. Each shape is a Blender curve with a bevel, its radius tapering along it, turned into a mesh by Blender; the
spade is a filled, extruded Bezier outline. They are written straight into the format skinned.js readModel reads
(dist/models/horns.json/.bin and tail.json/.bin): points, normals, four bone indices and weights a point, triangles.
The models are kept with the private bodies, never in git. Usage:

  blender -b --python tools/make-devil-props.py -- [models folder]

Frames: Aether's, y up, z the figure's front, x its left (Blender's x, z, -y). A horn is the left one, its base at the
origin (the right is mirrored when built); a tail runs from its root at the origin along +y.
"""
import json
import math
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector

OUT = Path(sys.argv[sys.argv.index('--') + 1]) if '--' in sys.argv and len(sys.argv) > sys.argv.index('--') + 1 \
    else Path(__file__).resolve().parent.parent / 'dist' / 'models'

HEAD_REF = 0.07   # metres: the skull's half-width at the temples the horns are made for (Nefertiti's)
TAIL_LENGTH = 0.75   # metres from the root to the spade's neck
TAIL_BONES = 20

# The horn shapes: the path from the base (Aether frame, metres) and the radius at each point.
HORNS = {
    'curved': ([(0, 0, 0), (0.012, 0.03, -0.004), (0.026, 0.058, -0.014), (0.034, 0.082, -0.012), (0.033, 0.104, 0.002)],
               [0.0155, 0.0125, 0.009, 0.005, 0.0008]),
    'straight': ([(0, 0, 0), (0.007, 0.03, -0.005), (0.014, 0.06, -0.01), (0.02, 0.088, -0.015)],
                 [0.0135, 0.009, 0.0048, 0.0006]),
    'ram': ([(0, 0, 0), (0.008, 0.035, -0.022), (0.022, 0.048, -0.058), (0.036, 0.022, -0.086), (0.046, -0.016, -0.074),
             (0.052, -0.036, -0.04), (0.056, -0.026, -0.008), (0.056, -0.004, 0.0)],
            [0.02, 0.019, 0.016, 0.0135, 0.011, 0.008, 0.0055, 0.002]),
}
# The spade's outline (x across, y along the tail from its neck), filled and extruded.
SPADE = [(0, 0), (0.04, -0.022), (0.075, 0.024), (0.056, 0.09), (0, 0.17), (-0.056, 0.09), (-0.075, 0.024), (-0.04, -0.022)]


def to_blender(point):
    """Aether (x, y, z) to Blender (x, -z, y)."""
    x, y, z = point
    return Vector((x, -z, y))


def to_aether(vector):
    """Blender (x, y, z) to Aether (x, z, -y)."""
    return (vector.x, vector.z, -vector.y)


def clear_scene():
    """Start from an empty file."""
    bpy.ops.wm.read_factory_settings(use_empty=True)


def tube(name, points, radii, resolution=10):
    """A smooth tapered tube along points (Aether frame): a NURBS curve with a round bevel and capped ends."""
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = 1.0
    curve.bevel_resolution = 4
    curve.use_fill_caps = True
    curve.resolution_u = resolution
    spline = curve.splines.new('NURBS')
    spline.points.add(len(points) - 1)
    for point, (at, radius) in zip(spline.points, zip(points, radii)):
        point.co = (*to_blender(at), 1.0)
        point.radius = radius
    spline.use_endpoint_u = True
    spline.order_u = 3
    item = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(item)
    return item


def spade(name, neck_y):
    """The spade tip: its outline as a filled 2D Bezier curve, extruded, standing on the tail's end at neck_y."""
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '2D'
    curve.fill_mode = 'BOTH'
    curve.extrude = 0.005
    curve.bevel_depth = 0.0018
    curve.resolution_u = 8
    spline = curve.splines.new('BEZIER')
    spline.bezier_points.add(len(SPADE) - 1)
    for point, (x, y) in zip(spline.bezier_points, SPADE):
        point.co = (x, y, 0)
        point.handle_left_type = point.handle_right_type = 'AUTO'
    for k in (0, 4):   # the neck and the point stay sharp
        spline.bezier_points[k].handle_left_type = spline.bezier_points[k].handle_right_type = 'VECTOR'
    spline.use_cyclic_u = True
    item = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(item)
    # The outline lies in Blender's x-y plane; stand it in Aether's x-y plane (the tail's, flat side facing z)
    item.rotation_euler = (math.pi / 2, 0, 0)
    item.location = to_blender((0, neck_y - 0.006, 0))
    return item


def mesh_of(item):
    """The evaluated mesh of an object in Aether's frame: [(point, normal)], [triangle corner indices]."""
    graph = bpy.context.evaluated_depsgraph_get()
    evaluated = item.evaluated_get(graph)
    mesh = evaluated.to_mesh()
    mesh.transform(item.matrix_world)
    mesh.calc_loop_triangles()
    points = [(to_aether(v.co), to_aether(v.normal)) for v in mesh.vertices]
    triangles = [tuple(tri.vertices) for tri in mesh.loop_triangles]
    evaluated.to_mesh_clear()
    return points, triangles


def tail_weights(y):
    """A tail point's two bones and weights by its height along the tail: blended between the bones' middles."""
    step = TAIL_LENGTH / TAIL_BONES
    place = min(max(y / step - 0.5, 0.0), TAIL_BONES - 1.0)
    low = int(math.floor(place))
    high = min(low + 1, TAIL_BONES - 1)
    share = place - low
    return [(low, 1 - share), (high, share)]


def write_model(name, bones, parts, extra):
    """Write parts [(points, triangles, weights_of)] as <name>.json/.bin in readModel's format."""
    position, normal, skin_index, skin_weight, index = [], [], [], [], []
    for points, triangles, weights_of in parts:
        base = len(position) // 3
        for at, facing in points:
            position.extend(at)
            normal.extend(facing)
            pairs = (weights_of(at) + [(0, 0.0)] * 4)[:4]
            skin_index.extend(bone for bone, _ in pairs)
            skin_weight.extend(weight for _, weight in pairs)
        for triangle in triangles:
            index.extend(base + corner for corner in triangle)
    count = len(position) // 3
    blob = struct.pack(f'<{len(position)}f', *position) + struct.pack(f'<{len(normal)}f', *normal) \
        + struct.pack(f'<{len(skin_index)}H', *skin_index) + struct.pack(f'<{len(skin_weight)}f', *skin_weight) \
        + struct.pack(f'<{len(index)}I', *index)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f'{name}.bin').write_bytes(blob)
    info = {'points': count, 'triangles': len(index) // 3, 'uv': False, 'bones': bones, **extra}
    (OUT / f'{name}.json').write_text(json.dumps(info, indent=1))
    print(f'{name}: {count} points, {len(index) // 3} triangles, {len(bones)} bones')


def build_horns():
    """The horns model: one root bone per shape, each shape's points weighted wholly to its own bone."""
    clear_scene()
    bones, parts = [], []
    for k, (shape, (points, radii)) in enumerate(HORNS.items()):
        bones.append({'name': shape, 'parent': -1, 'head': [0, 0, 0], 'tail': list(points[-1])})
        found, triangles = mesh_of(tube('horn-' + shape, points, radii))
        parts.append((found, triangles, lambda at, k=k: [(k, 1.0)]))
    write_model('horns', bones, parts, {'side': 'L', 'head': HEAD_REF, 'shapes': list(HORNS),
                                        'source': 'built in Blender by tools/make-devil-props.py (B-30)'})


def build_tail():
    """The tail model: a tapered tube on a chain of bones along +y, and a spade on a bone of its own past the end."""
    clear_scene()
    step = TAIL_LENGTH / TAIL_BONES
    bones = [{'name': f'Tail.{i}', 'parent': i - 1, 'head': [0, i * step, 0], 'tail': [0, (i + 1) * step, 0]} for i in range(TAIL_BONES)]
    bones.append({'name': 'Spade', 'parent': TAIL_BONES - 1, 'head': [0, TAIL_LENGTH, 0], 'tail': [0, TAIL_LENGTH + 0.17, 0]})
    rings = 9
    path = [(0, TAIL_LENGTH * i / (rings - 1), 0) for i in range(rings)]
    radii = [0.019 - 0.0115 * (i / (rings - 1)) ** 0.8 for i in range(rings)]
    found, triangles = mesh_of(tube('tail', path, radii, resolution=14))
    parts = [(found, triangles, lambda at: tail_weights(at[1]))]
    found, triangles = mesh_of(spade('spade', TAIL_LENGTH))
    parts.append((found, triangles, lambda at: [(TAIL_BONES, 1.0)]))
    write_model('tail', bones, parts, {'length': TAIL_LENGTH, 'spade': TAIL_BONES,
                                       'source': 'built in Blender by tools/make-devil-props.py (B-30)'})


build_horns()
build_tail()
