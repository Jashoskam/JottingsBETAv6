// JottingLabs Figma Plugin Adapter
// Creates frames, auto-layout groups, rectangles, typography styles, color tokens, SVGs, and exports specs.

declare const figma: any;

export interface FigmaActionCommand {
  action: 'create_frame' | 'apply_palette' | 'add_text' | 'insert_svg' | 'export_selection';
  title?: string;
  width?: number;
  height?: number;
  hexColors?: string[];
  text?: string;
  svgString?: string;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255 || 0;
  const g = parseInt(clean.slice(2, 4), 16) / 255 || 0;
  const b = parseInt(clean.slice(4, 6), 16) / 255 || 0;
  return { r, g, b };
}

export async function executeFigmaCommand(cmd: FigmaActionCommand): Promise<Record<string, unknown>> {
  if (cmd.action === 'create_frame') {
    const frame = figma.createFrame();
    frame.name = cmd.title || 'JottingLabs Frame';
    frame.resize(cmd.width || 1440, cmd.height || 900);
    frame.layoutMode = 'VERTICAL';
    frame.itemSpacing = 24;
    frame.paddingLeft = 48;
    frame.paddingRight = 48;
    frame.paddingTop = 48;
    frame.paddingBottom = 48;
    figma.currentPage.appendChild(frame);
    figma.viewport.scrollAndZoomIntoView([frame]);
    return { ok: true, nodeId: frame.id, name: frame.name };
  }

  if (cmd.action === 'apply_palette' && Array.isArray(cmd.hexColors)) {
    const createdStyles: string[] = [];
    for (let i = 0; i < cmd.hexColors.length; i++) {
      const style = figma.createPaintStyle();
      style.name = `JottingLabs/${i + 1} (${cmd.hexColors[i]})`;
      style.paints = [{ type: 'SOLID', color: hexToRgb(cmd.hexColors[i]) }];
      createdStyles.push(style.name);
    }
    return { ok: true, styles: createdStyles };
  }

  if (cmd.action === 'add_text' && cmd.text) {
    await figma.loadFontAsync({ family: 'Inter', style: 'Regular' });
    const textNode = figma.createText();
    textNode.characters = cmd.text;
    textNode.fontSize = 24;
    figma.currentPage.appendChild(textNode);
    return { ok: true, nodeId: textNode.id };
  }

  if (cmd.action === 'insert_svg' && cmd.svgString) {
    const svgNode = figma.createNodeFromSvg(cmd.svgString);
    svgNode.name = cmd.title || 'JottingLabs Vector';
    figma.currentPage.appendChild(svgNode);
    return { ok: true, nodeId: svgNode.id };
  }

  if (cmd.action === 'export_selection') {
    const selection = figma.currentPage.selection;
    if (!selection || selection.length === 0) {
      return { ok: false, error: 'No Figma layer selected for export.' };
    }
    const bytes = await selection[0].exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: 2 } });
    return { ok: true, nodeName: selection[0].name, byteLength: bytes.length };
  }

  return { ok: false, error: `Unsupported Figma action: ${cmd.action}` };
}
