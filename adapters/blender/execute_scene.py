"""
JottingLabs Headless Blender Scene Executor
Usage:
  blender --background --python adapters/blender/execute_scene.py -- --spec /path/to/spec.json
"""
import argparse
import json
import math
import os
import sys

try:
    import bpy
except ImportError:
    bpy = None


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Execute JottingLabs Blender scene specification")
    parser.add_argument("--spec", required=True, help="Path to JSON scene spec")
    return parser.parse_args(argv)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def hex_to_rgba(hex_str: str):
    h = hex_str.lstrip("#")
    if len(h) == 6:
        r, g, b = int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0
        return (r, g, b, 1.0)
    return (0.2, 0.25, 0.22, 1.0)


def create_studio_scene(spec: dict):
    clear_scene()
    scene = bpy.context.scene
    prompt_lower = str(spec.get("prompt", "")).lower()

    # Materials
    mat_primary = bpy.data.materials.new(name="Anodized_Primary")
    mat_primary.use_nodes = True
    bsdf = mat_primary.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_to_rgba(spec.get("primaryColor", "#1F2421"))
        bsdf.inputs["Metallic"].default_value = 0.82
        bsdf.inputs["Roughness"].default_value = 0.28

    mat_accent = bpy.data.materials.new(name="Studio_Accent")
    mat_accent.use_nodes = True
    bsdf_acc = mat_accent.node_tree.nodes.get("Principled BSDF")
    if bsdf_acc:
        bsdf_acc.inputs["Base Color"].default_value = hex_to_rgba(spec.get("accentColor", "#2E6F4E"))
        bsdf_acc.inputs["Metallic"].default_value = 0.25
        bsdf_acc.inputs["Roughness"].default_value = 0.35

    # Ground backdrop
    bpy.ops.mesh.primitive_plane_add(size=18, location=(0, 0, -0.02))
    ground = bpy.context.active_object
    ground.name = "Studio_Floor"

    # Subject assembly tailored to prompt keywords
    if "lamp" in prompt_lower:
        bpy.ops.mesh.primitive_cylinder_add(radius=0.65, depth=0.08, location=(0, 0, 0.04))
        base = bpy.context.active_object
        base.data.materials.append(mat_primary)

        bpy.ops.mesh.primitive_cylinder_add(radius=0.05, depth=2.1, location=(0, 0, 1.1))
        stem = bpy.context.active_object
        stem.data.materials.append(mat_primary)

        bpy.ops.mesh.primitive_cone_add(radius1=0.6, radius2=0.18, depth=0.55, location=(0, 0, 2.25))
        shade = bpy.context.active_object
        shade.data.materials.append(mat_accent)
    elif "bike" in prompt_lower or "bicycle" in prompt_lower or "frame" in prompt_lower:
        # Procedural bicycle frame + two wheels
        for wx in (-1.05, 1.05):
            bpy.ops.mesh.primitive_torus_add(
                major_radius=0.58,
                minor_radius=0.05,
                location=(wx, 0, 0.62),
                rotation=(math.pi / 2, 0, 0),
            )
            wheel = bpy.context.active_object
            wheel.data.materials.append(mat_primary)
        bpy.ops.mesh.primitive_cylinder_add(radius=0.04, depth=1.3, location=(0, 0, 1.05), rotation=(0, math.pi / 2, 0))
        top_tube = bpy.context.active_object
        top_tube.data.materials.append(mat_accent)
        bpy.ops.mesh.primitive_cylinder_add(radius=0.04, depth=1.1, location=(0.25, 0, 0.72), rotation=(0, 0.45, 0))
        seat_tube = bpy.context.active_object
        seat_tube.data.materials.append(mat_accent)
    else:
        # Architectural hero sculpture
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.85, location=(0, 0, 0.9))
        hero = bpy.context.active_object
        hero.data.materials.append(mat_primary)
        bpy.ops.mesh.primitive_torus_add(major_radius=1.25, minor_radius=0.09, location=(0, 0, 0.9), rotation=(0.45, 0.35, 0))
        ring = bpy.context.active_object
        ring.data.materials.append(mat_accent)

    # Three-point studio lighting
    bpy.ops.object.light_add(type="AREA", location=(4.0, -3.5, 4.5))
    key_light = bpy.context.active_object
    key_light.data.energy = 320
    key_light.data.size = 2.5

    bpy.ops.object.light_add(type="AREA", location=(-4.2, -2.0, 2.8))
    fill_light = bpy.context.active_object
    fill_light.data.energy = 120
    fill_light.data.size = 3.0

    bpy.ops.object.light_add(type="SPOT", location=(0.0, 4.5, 3.8))
    rim_light = bpy.context.active_object
    rim_light.data.energy = 260

    # Camera
    bpy.ops.object.camera_add(location=(3.8, -4.4, 2.4))
    cam = bpy.context.active_object
    direction = cam.location - bpy.data.objects[0].location
    cam.rotation_euler = (math.radians(68), 0.0, math.radians(40))
    scene.camera = cam

    # Subtle turntable keyframe animation
    scene.frame_start = 1
    scene.frame_end = 48
    if len(bpy.data.objects) > 1:
        subj = bpy.data.objects[1]
        subj.rotation_euler = (0, 0, 0)
        subj.keyframe_insert(data_path="rotation_euler", frame=1)
        subj.rotation_euler = (0, 0, math.tau)
        subj.keyframe_insert(data_path="rotation_euler", frame=48)

    # Execute custom Python snippet if provided in spec
    custom_py = spec.get("scriptContent")
    if isinstance(custom_py, str) and custom_py.strip():
        exec(compile(custom_py, "<jottinglabs_custom_scene>", "exec"), {"bpy": bpy, "math": math})


def main():
    if bpy is None:
        print("Error: execute_scene.py must run inside Blender Python runtime.", file=sys.stderr)
        sys.exit(2)

    args = parse_args()
    with open(args.spec, "r", encoding="utf-8") as f:
        spec = json.load(f)

    create_studio_scene(spec)

    blend_out = spec.get("blendOut")
    if blend_out:
        os.makedirs(os.path.dirname(blend_out), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=blend_out)

    if spec.get("exportGlb") and spec.get("glbOut"):
        os.makedirs(os.path.dirname(spec["glbOut"]), exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=spec["glbOut"], export_format="GLB")

    if spec.get("renderPreview") and spec.get("pngOut"):
        os.makedirs(os.path.dirname(spec["pngOut"]), exist_ok=True)
        scene = bpy.context.scene
        scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "CYCLES"
        scene.render.resolution_x = 1280
        scene.render.resolution_y = 720
        scene.render.filepath = spec["pngOut"]
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
