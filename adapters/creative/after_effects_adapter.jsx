// JottingLabs Adobe After Effects ExtendScript Adapter
function runAfterEffectsComp(compName, widthPx, heightPx, durationSec, fps) {
  app.beginUndoGroup("JottingLabs Motion Comp");
  var comp = app.project.items.addComp(
    compName || "JottingLabs_Launch_Comp",
    widthPx || 1920,
    heightPx || 1080,
    1.0,
    durationSec || 8.0,
    fps || 30
  );
  var solid = comp.layers.addSolid([0.08, 0.09, 0.08], "Backdrop", comp.width, comp.height, 1.0);
  var textLayer = comp.layers.addText("Northlight Studio");
  textLayer.property("Position").setValue([comp.width / 2, comp.height / 2]);
  app.endUndoGroup();
  return comp.name;
}
