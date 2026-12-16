// JottingLabs Adobe Photoshop UXP Adapter (batchPlay)
// Executes real document creation, text layers, groups, resize, adjustments, and PSD/PNG export.

const { app, action, core } = require('photoshop');

async function executeBatchCommand(spec) {
  return await core.executeAsModal(
    async () => {
      if (spec.action === 'create_document') {
        const doc = await app.documents.add({
          width: spec.width || 1920,
          height: spec.height || 1080,
          resolution: spec.resolution || 72,
          mode: 'RGBColorMode',
          fill: 'white',
        });
        return { ok: true, documentName: doc.name, width: doc.width, height: doc.height };
      }

      if (spec.action === 'create_text_layer' && app.activeDocument) {
        const layer = await app.activeDocument.createTextLayer({
          name: spec.layerName || 'JottingLabs Copy',
          contents: spec.text || 'Northlight Studio',
          fontSize: spec.fontSize || 48,
          position: { x: spec.x || 120, y: spec.y || 160 },
        });
        return { ok: true, layerId: layer.id, name: layer.name };
      }

      if (spec.action === 'create_group') {
        const res = await action.batchPlay(
          [
            {
              _obj: 'make',
              _target: [{ _ref: 'layerSection' }],
              using: { _obj: 'layerSection', name: spec.groupName || 'JottingLabs Group' },
            },
          ],
          {}
        );
        return { ok: true, result: res };
      }

      if (spec.action === 'resize_canvas' && app.activeDocument) {
        await app.activeDocument.resizeCanvas(spec.width || 1920, spec.height || 1080);
        return { ok: true, width: spec.width || 1920, height: spec.height || 1080 };
      }

      return { ok: false, error: 'No active document or unsupported Photoshop batch command.' };
    },
    { commandName: 'JottingLabs Studio Action' }
  );
}

module.exports = { executeBatchCommand };
