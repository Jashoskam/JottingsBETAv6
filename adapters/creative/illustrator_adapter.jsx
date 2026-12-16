// JottingLabs Adobe Illustrator ExtendScript Adapter
function runIllustratorTask(title, widthPt, heightPt, svgExportPath) {
  var doc = app.documents.add(DocumentColorSpace.RGB, widthPt || 1440, heightPt || 900);
  var layer = doc.layers.add();
  layer.name = title || "JottingLabs Brand Layer";
  var rect = layer.pathItems.rectangle(heightPt - 80, 80, widthPt - 160, heightPt - 160);
  rect.stroked = true;
  rect.filled = false;
  if (svgExportPath) {
    var outFile = new File(svgExportPath);
    doc.exportFile(outFile, ExportType.SVG, new ExportOptionsSVG());
  }
  return doc.name;
}
