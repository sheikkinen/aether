"""Write a rigged Blender body as Aether's skinned-body model: <out>.json (bones, counts) and <out>.bin (arrays).

Run with Blender (5.x):
  blender -b --factory-startup --disable-autoexec <file.blend> --python tools/export-human.py -- <out> <armature> <mesh> [<mesh> ...]
e.g. ... -- dist/models/human "POSE | Figure" "B10 | Controls" Inlay.L Inlay.R

The meshes are taken in the armature's rest pose, Y up and facing +Z (Blender's -Y front), without shape keys or
materials; each point keeps its four strongest bone weights, scaled to sum to one. The .bin holds, in order:
positions and normals (float32 x3 a point), bone indices (uint16 x4), weights (float32 x4), triangles (uint32 x3),
UVs (float32 x2 a point; a vertex on a UV seam is one point per UV).
"""
import bpy
import json
import struct
import sys


def y_up(v):
    """Blender's Z-up, -Y-forward coordinates as Aether's Y-up, +Z-forward ones."""
    return (v[0], v[2], -v[1])


def strongest_weights(vertex, group_bone):
    """The four strongest (bone index, weight) pairs of a vertex, weights summing to one, padded with zeros."""
    pairs = sorted(((g.weight, group_bone[g.group]) for g in vertex.groups
                    if group_bone.get(g.group) is not None and g.weight > 0), reverse=True)[:4]
    total = sum(w for w, _ in pairs) or 1.0
    pairs = [(b, w / total) for w, b in pairs] + [(0, 0.0)] * (4 - len(pairs))
    return [b for b, _ in pairs], [w for _, w in pairs]


def mesh_arrays(obj, index, offset):
    """Points, normals, bone indices, weights, UVs and triangles of one mesh object, triangles offset by `offset`.
    A vertex on a UV seam becomes one point per UV it has, so every point carries one UV."""
    mesh, world = obj.data, obj.matrix_world
    mesh.calc_loop_triangles()
    uv_layer = mesh.uv_layers.active
    group_bone = {g.index: index.get(g.name) for g in obj.vertex_groups}
    pos, nor, bones, weights, uvs, tris, points = [], [], [], [], [], [], {}
    for triangle in mesh.loop_triangles:
        for loop in triangle.loops:
            vertex = mesh.loops[loop].vertex_index
            uv = tuple(round(c, 6) for c in uv_layer.data[loop].uv) if uv_layer else (0.0, 0.0)
            if (vertex, uv) not in points:
                points[(vertex, uv)] = len(points)
                v = mesh.vertices[vertex]
                pos += y_up(world @ v.co)
                nor += y_up((world.to_3x3() @ v.normal).normalized())
                b, w = strongest_weights(v, group_bone)
                bones += b
                weights += w
                uvs += uv
            tris.append(points[(vertex, uv)] + offset)
    return pos, nor, bones, weights, tris, uvs


def export(out, armature_name, mesh_names):
    """Write <out>.json and <out>.bin for the armature and its meshes."""
    arm = bpy.data.objects[armature_name]
    arm.data.pose_position = 'REST'
    bpy.context.view_layer.update()
    index = {b.name: i for i, b in enumerate(arm.data.bones)}
    arrays = [[], [], [], [], [], []]
    for name in mesh_names:
        part = mesh_arrays(bpy.data.objects[name], index, len(arrays[0]) // 3)
        for into, more in zip(arrays, part):
            into += more
    pos, nor, bones, weights, tris, uvs = arrays
    with open(out + '.bin', 'wb') as f:
        for kind, values in (('f', pos), ('f', nor), ('H', bones), ('f', weights), ('I', tris), ('f', uvs)):
            f.write(struct.pack(f'<{len(values)}{kind}', *values))
    skeleton = [{'name': b.name, 'parent': index[b.parent.name] if b.parent else -1,
                 'head': [round(x, 5) for x in y_up(arm.matrix_world @ b.head_local)],
                 'tail': [round(x, 5) for x in y_up(arm.matrix_world @ b.tail_local)]} for b in arm.data.bones]
    with open(out + '.json', 'w', encoding='utf-8') as f:
        json.dump({'points': len(pos) // 3, 'triangles': len(tris) // 3, 'uv': True, 'bones': skeleton}, f, indent=1)
    print('WROTE', out, len(pos) // 3, 'points', len(tris) // 3, 'triangles')


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    export(args[0], args[1], args[2:])
