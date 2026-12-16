bl_info = {
    "name": "JottingLabs Creative Bridge",
    "author": "JottingLabs",
    "version": (2, 0, 0),
    "blender": (3, 6, 0),
    "location": "View3D > Sidebar > JottingLabs",
    "description": "Connects Blender scenes to the JottingLabs Agentic Creative Workspace via Local Bridge.",
    "category": "System",
}

import bpy
import json
import os
import tempfile


class JOTTINGLABS_OT_export_snapshot(bpy.types.Operator):
    bl_idname = "jottinglabs.export_snapshot"
    bl_label = "Export GLB + Render to JottingLabs"

    def execute(self, context):
        out_dir = os.path.join(tempfile.gettempdir(), "jottinglabs_blender_exports")
        os.makedirs(out_dir, exist_ok=True)
        glb_path = os.path.join(out_dir, "active_scene.glb")
        png_path = os.path.join(out_dir, "active_scene.png")
        bpy.ops.export_scene.gltf(filepath=glb_path, export_format="GLB")
        context.scene.render.filepath = png_path
        bpy.ops.render.render(write_still=True)
        manifest = {
            "sceneName": context.scene.name,
            "objectCount": len(context.scene.objects),
            "glbPath": glb_path,
            "pngPath": png_path,
        }
        with open(os.path.join(out_dir, "manifest.json"), "w", encoding="utf-8") as f:
            json.dump(manifest, f, indent=2)
        self.report({"INFO"}, f"Exported scene snapshot to {out_dir}")
        return {"FINISHED"}


class JOTTINGLABS_PT_panel(bpy.types.Panel):
    bl_label = "JottingLabs Bridge"
    bl_idname = "JOTTINGLABS_PT_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "JottingLabs"

    def draw(self, context):
        layout = self.layout
        layout.label(text=f"Scene: {context.scene.name}")
        layout.label(text=f"Objects: {len(context.scene.objects)}")
        layout.operator("jottinglabs.export_snapshot", icon="EXPORT")


def register():
    bpy.utils.register_class(JOTTINGLABS_OT_export_snapshot)
    bpy.utils.register_class(JOTTINGLABS_PT_panel)


def unregister():
    bpy.utils.unregister_class(JOTTINGLABS_PT_panel)
    bpy.utils.unregister_class(JOTTINGLABS_OT_export_snapshot)


if __name__ == "__main__":
    register()
