"""Shared helpers for the Blender build scripts (run with plain python3 and the `bpy` module).

Everything is built from code: meshes with bmesh, textures rendered with Cycles, so the whole kit can be
rebuilt with `python3 tools/blender/kit.py`. Blender is Z-up; the glTF exporter turns it Y-up for the game.
"""

import math
import random

import bpy
import bmesh
from mathutils import Vector, Matrix, Color


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for c in list(bpy.data.collections):
        bpy.data.collections.remove(c)


def srgb(h):
    """Hex colour to a linear RGB tuple (Blender stores linear values)."""
    h = h.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def lerp(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def ramp(cols, t):
    t = max(0.0, min(0.9999, t)) * (len(cols) - 1)
    i = int(t)
    return lerp(cols[i], cols[i + 1], t - i)


def link(obj, coll=None):
    (coll or bpy.context.scene.collection).objects.link(obj)
    return obj


def mesh_object(name, bm, coll=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    return link(ob, coll)


def vertex_color_material(name, rough=0.7, emission=0.0):
    """A material that shows the mesh's colour attribute (for texture renders)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    attr = nt.nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "Col"
    nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    if emission:
        nt.links.new(attr.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission
    return m


def set_corner_colors(me, fn, name="Col"):
    """fn(poly, loop_index, vertex) -> (r, g, b) linear."""
    attr = me.color_attributes.new(name, "FLOAT_COLOR", "CORNER")
    for p in me.polygons:
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index]
            r, g, b = fn(p, li, v)
            attr.data[li].color = (r, g, b, 1.0)
    return attr


def ortho_camera(scale, loc, rot, coll=None):
    cam = bpy.data.cameras.new("cam")
    cam.type = "ORTHO"
    cam.ortho_scale = scale
    ob = bpy.data.objects.new("cam", cam)
    ob.location = loc
    ob.rotation_euler = rot
    link(ob, coll)
    bpy.context.scene.camera = ob
    return ob


def sun(direction_euler, strength=3.0, angle=0.2, color=(1, 1, 1)):
    l = bpy.data.lights.new("sun", "SUN")
    l.energy = strength
    l.angle = angle
    l.color = color
    ob = bpy.data.objects.new("sun", l)
    ob.rotation_euler = direction_euler
    return link(ob)


def world_light(color=(0.6, 0.65, 0.75), strength=0.6):
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (*color, 1)
    bg.inputs[1].default_value = strength
    bpy.context.scene.world = w


def cycles(res_x, res_y, samples=48, transparent=True):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    sc.render.resolution_x = res_x
    sc.render.resolution_y = res_y
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = transparent
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"


def render(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
