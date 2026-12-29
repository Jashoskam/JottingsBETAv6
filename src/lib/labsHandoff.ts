import type {Project} from './labsProject';

// Keep text out of executable syntax. Each application receives literal strings
// and validated numeric color channels only. Scripts do not read files or use a network.
function literal(value:string){
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}
function rgb(hex:string){
  return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
}
export function nativeFiles(p:Project,ink:string){
  const color=rgb(p.color),text=rgb(ink);
  const title=literal(p.name),headline=literal(p.headline),cta=literal(p.action);
  const afterEffects=`// Run in After Effects via File > Scripts > Run Script File.
(function(){
  app.beginUndoGroup("JottingLabs title sequence");
  try {
    if (!app.project) app.newProject();
    var comp = app.project.items.addComp(${title},1920,1080,1,6,30);
    comp.layers.addSolid([${color}],"Brand",1920,1080,1,6);
    function caption(str, size, y, delay){
      var layer = comp.layers.addText(str);
      var source = layer.property("ADBE Text Properties").property("ADBE Text Document");
      var doc = source.value;
      doc.fontSize = size;
      doc.applyFill = true;
      doc.fillColor = [${text}];
      doc.justification = ParagraphJustification.LEFT_JUSTIFY;
      source.setValue(doc);
      var box = layer.sourceRectAtTime(0,false);
      var transform = layer.property("ADBE Transform Group");
      var fit = Math.min(100,166000/Math.max(1,box.width));
      transform.property("ADBE Scale").setValue([fit,fit]);
      var pos = transform.property("ADBE Position");
      pos.setValueAtTime(delay,[128,y+50]);
      pos.setValueAtTime(delay+0.5,[128,y]);
      var opacity = transform.property("ADBE Opacity");
      opacity.setValueAtTime(delay,0);
      opacity.setValueAtTime(delay+0.5,100);
    }
    caption(${title},60,160,0);
    caption(${headline},146,590,0.45);
    caption(${cta},64,948,1.2);
    comp.openInViewer();
  } finally { app.endUndoGroup(); }
}());`;
  // JSON parsing preserves surrogate pairs for non-BMP names in Python.
  const py=(value:string)=>'json.loads('+literal(value)+')';
  const blender=`# Blender > Scripting > Open > Run Script. Creates a separate scene.
import bpy, json
scene = bpy.data.scenes.new(${py(title)})
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.render.resolution_percentage = 100
scene.frame_end = 180
scene.render.fps = 30
scene.view_settings.view_transform = "Standard"
def linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
scene.world = bpy.data.worlds.new("Brand")
scene.world.use_nodes = True
scene.world.node_tree.nodes.get("Background").inputs[0].default_value = [linear(c) for c in [${color}]] + [1]
def place(name, data, xyz):
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = xyz
    return obj
camera = place("Orthographic", bpy.data.cameras.new("Camera"), (0,0,14))
camera.data.type = "ORTHO"
camera.data.ortho_scale = 18
scene.camera = camera
material = bpy.data.materials.new("Ink")
material.use_nodes = True
nodes = material.node_tree.nodes
emission = nodes.new("ShaderNodeEmission")
emission.inputs[0].default_value = [${text},1]
material.node_tree.links.new(emission.outputs[0],nodes.get("Material Output").inputs[0])
for i, (body,y,size) in enumerate([(${py(title)},3,1),(${py(headline)},0,2),(${py(cta)},-3,0.85)]):
    curve = bpy.data.curves.new("Lettering", "FONT")
    curve.body = body
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.size = min(size, 15 / max(len(body),1))
    curve.extrude = 0.08
    curve.bevel_depth = 0.012
    curve.materials.append(material)
    obj = place("Title",curve,(0,y,0))
    obj.rotation_euler.x = 1.57
    obj.keyframe_insert(data_path="rotation_euler",frame=1+i*10)
    obj.rotation_euler.x = 0
    obj.keyframe_insert(data_path="rotation_euler",frame=28+i*10)
scene.frame_set(60)
if bpy.context.window:
    bpy.context.window.scene = scene
`;
  const photoshop=`#target photoshop
(function(){
  var doc = app.documents.add(UnitValue(1080,"px"),UnitValue(1350,"px"),72,${title},NewDocumentMode.RGB,DocumentFill.TRANSPARENT);
  var bg = new SolidColor();
  bg.rgb.hexValue = "${p.color.slice(1)}";
  doc.activeLayer.name = "Brand";
  doc.selection.selectAll();
  doc.selection.fill(bg);
  doc.selection.deselect();
  function add(str,y,pt){
    var layer = doc.artLayers.add();
    layer.kind = LayerKind.TEXT;
    var t = layer.textItem;
    t.contents = str;
    t.position = [UnitValue(68,"px"),UnitValue(y,"px")];
    var c = new SolidColor();
    c.rgb.hexValue = "${ink.slice(1)}";
    t.color = c;
    t.size = UnitValue(pt,"pt");
    var bounds = layer.bounds;
    var width = bounds[2].as("px") - bounds[0].as("px");
    if(width>935) t.size = UnitValue(pt*935/width,"pt");
  }
  add(${title},140,54);
  add(${headline},705,108);
  add(${cta},1245,60);
}());`;
  return {'native/after-effects.jsx':afterEffects,'native/blender.py':blender,'native/photoshop.jsx':photoshop,
    'README.txt':`Open index.html in a browser. Open project.json from JottingLabs Local studio to edit the kit.
The brief and review notes are included. Review them before sharing.
Use square.svg and story.svg directly, or import figma/manifest.json as a local development plugin.
Optional scripts require installed applications. Review the scripts and save your work before running them.
After Effects: File > Scripts > Run Script File. Adds a six-second composition.
Photoshop: File > Scripts > Browse. Creates a new 1080 × 1350 document.
Blender: Scripting > Open > Run Script. Creates and switches to a new scene.
Inspect fonts and line breaks, then save the native document in each app. No render or upload is automatic.
Video timeline exports are separate.`};
}
