// JottingLabs Adobe Premiere Pro ExtendScript Adapter
function createPremiereSequence(sequenceName) {
  if (!app.project) return "No active Premiere project";
  var seq = app.project.createNewSequence(sequenceName || "JottingLabs_Launch_Cut", "sq-01");
  return seq ? seq.name : "Sequence creation requested";
}
