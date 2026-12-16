import type {
  StudioArtifact,
  StudioCanvasNode,
  StudioProject,
  StudioWireEdge,
} from '../types/studio';

function encodeSvgDataUrl(svg: string): string {
  const bytes = new TextEncoder().encode(svg);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof btoa === 'function') {
    return `data:image/svg+xml;base64,${btoa(binary)}`;
  }
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function createMinimalVectorEmblemUrl(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="480" viewBox="0 0 760 480" fill="none">
  <rect width="760" height="480" fill="#F4F4F1"/>
  <path d="M0 120H760M0 240H760M0 360H760M190 0V480M380 0V480M570 0V480" stroke="#141715" stroke-opacity="0.06" stroke-width="1"/>
  <rect x="64" y="56" width="632" height="368" rx="14" stroke="#141715" stroke-opacity="0.14" stroke-width="1.2"/>
  <g transform="translate(116, 128)">
    <rect x="0" y="0" width="224" height="224" rx="28" fill="#141715"/>
    <circle cx="112" cy="112" r="58" stroke="#F6F6F4" stroke-width="10"/>
    <path d="M112 38V186M38 112H186" stroke="#2E6F4E" stroke-width="8" stroke-linecap="round"/>
    <circle cx="112" cy="112" r="16" fill="#F6F6F4"/>
  </g>
  <g transform="translate(384, 152)">
    <text x="0" y="24" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="600" letter-spacing="2.4" fill="#6B726E">NORTHLIGHT · MARK 01</text>
    <text x="0" y="76" font-family="Inter, system-ui, sans-serif" font-size="38" font-weight="600" letter-spacing="-1.2" fill="#141715">Monolith</text>
    <text x="0" y="114" font-family="Inter, system-ui, sans-serif" font-size="16" font-weight="400" fill="#4B524E">Acoustic Precision · Modular Grid</text>
    <line x1="0" y1="142" x2="256" y2="142" stroke="#141715" stroke-opacity="0.14"/>
    <rect x="0" y="164" width="26" height="26" rx="6" fill="#141715"/>
    <rect x="34" y="164" width="26" height="26" rx="6" fill="#2E6F4E"/>
    <rect x="68" y="164" width="26" height="26" rx="6" fill="#6B726E"/>
    <rect x="102" y="164" width="26" height="26" rx="6" fill="#E4E4DF" stroke="#141715" stroke-opacity="0.15"/>
  </g>
</svg>`;
  return encodeSvgDataUrl(svg);
}

export function createSeedBlueprintSvgUrl(
  label: string,
  bg: string,
  fg: string,
  subtitle?: string
): string {
  const safeLabel = label.replace(/[<>&"]/g, '');
  const safeSub = (subtitle || '').replace(/[<>&"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
    <rect width="800" height="500" fill="${bg}" />
    <rect x="36" y="36" width="728" height="428" rx="16" fill="none" stroke="${fg}" stroke-opacity="0.18" stroke-width="1.5" />
    <circle cx="96" cy="96" r="18" fill="${fg}" fill-opacity="0.14" />
    <text x="132" y="103" font-family="Inter, system-ui, sans-serif" font-size="18" font-weight="600" fill="${fg}">${safeLabel}</text>
    <text x="96" y="250" font-family="Inter, system-ui, sans-serif" font-size="38" font-weight="600" fill="${fg}">${safeLabel}</text>
    <text x="96" y="295" font-family="ui-monospace, monospace" font-size="16" fill="${fg}" fill-opacity="0.68">${safeSub}</text>
  </svg>`;
  return encodeSvgDataUrl(svg);
}

export function createShowcaseBoardPreset(projectId: string, now = new Date().toISOString()): {
  nodes: StudioCanvasNode[];
  edges: StudioWireEdge[];
  artifacts: StudioArtifact[];
} {
  const emblemUrl = createMinimalVectorEmblemUrl();

  const artifacts: StudioArtifact[] = [
    {
      id: `art-brief-${projectId}`,
      projectId,
      title: 'Campaign Brief.md',
      kind: 'document',
      sourceApplication: 'JottingLabs',
      mimeType: 'text/markdown',
      version: 1,
      editableNativeFormat: true,
      content: `# Monolith Speaker · Launch Direction

Coordinate physical CAD/3D study, vector mark refinement, interactive WebGL preview, and final deliverables in one board.

## System Tokens
- Surface: Warm Alabaster #F6F6F4 · Carbon #141715
- Accent: Studio Moss #2E6F4E
- Ratio: 16:9 Master Frame (1920 × 1080)

Double-click any card on this canvas to edit live, or drag wires to connect pipeline stages.`,
      versions: [
        {
          version: 1,
          createdAt: now,
          createdBy: 'Workspace Seed',
          summary: 'Initial campaign creative direction',
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `art-blender-py-${projectId}`,
      projectId,
      title: 'studio_rim_lighting.py',
      kind: 'code',
      sourceApplication: 'Blender',
      mimeType: 'text/x-python',
      version: 1,
      editableNativeFormat: true,
      content: `import bpy

# Monolith Studio Three-Point Rim Rig
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 128

mat = bpy.data.materials.new("Anodized_Moss")
mat.use_nodes = True
bsdf = mat.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Base Color"].default_value = (0.18, 0.435, 0.305, 1.0)
bsdf.inputs["Metallic"].default_value = 0.86
bsdf.inputs["Roughness"].default_value = 0.24`,
      versions: [
        {
          version: 1,
          createdAt: now,
          createdBy: 'Workspace Seed',
          summary: 'Procedural Blender PBR shader & lighting setup',
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `art-3d-study-${projectId}`,
      projectId,
      title: 'Monolith Speaker · 3D Rig',
      kind: 'model3d',
      sourceApplication: 'Blender',
      mimeType: 'application/json',
      version: 1,
      editableNativeFormat: true,
      content: JSON.stringify(
        {
          sceneName: 'Monolith_Speaker_Hero',
          camera: { lensMm: 50, location: [3.2, -4.1, 1.9] },
          lighting: 'three_point_rim',
          materials: [
            {
              name: 'Anodized_Moss',
              baseColor: '#2E6F4E',
              metallic: 0.86,
              roughness: 0.24,
            },
          ],
          outputs: ['.blend', '.glb', '.png'],
        },
        null,
        2
      ),
      versions: [
        {
          version: 1,
          createdAt: now,
          createdBy: 'Workspace Seed',
          summary: 'Interactive WebGL 3D study',
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const nodes: StudioCanvasNode[] = [
    // Frame 1: Direction & Brand System
    {
      id: 'frame-direction',
      projectId,
      kind: 'frame',
      title: '01 · Direction & Identity',
      x: 40,
      y: 44,
      width: 688,
      height: 520,
      zIndex: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'node-brief-card',
      projectId,
      kind: 'document',
      title: 'Campaign Brief.md',
      parentFrameId: 'frame-direction',
      x: 68,
      y: 84,
      width: 304,
      height: 220,
      zIndex: 2,
      artifactId: artifacts[0].id,
      sourceApplication: 'JottingLabs',
      content: artifacts[0].content,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'node-vector-emblem',
      projectId,
      kind: 'svg',
      title: 'Northlight Vector Mark.svg',
      parentFrameId: 'frame-direction',
      x: 396,
      y: 84,
      width: 304,
      height: 220,
      zIndex: 3,
      sourceApplication: 'Illustrator',
      mediaUrl: emblemUrl,
      thumbnailUrl: emblemUrl,
      editableNative: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'node-look-board',
      projectId,
      kind: 'artboard',
      title: 'Hero Launch Poster · 16:9',
      parentFrameId: 'frame-direction',
      x: 68,
      y: 326,
      width: 632,
      height: 212,
      zIndex: 4,
      sourceApplication: 'Figma',
      artboard: {
        eyebrow: 'NORTHLIGHT STUDIO · SERIES 01',
        headline: 'Acoustic sculpture milled from solid aluminum.',
        subcopy: 'Live multi-surface workspace connecting Blender, Figma, vector systems, and editorial docs.',
        cta: 'Inspect Specifications →',
        gradient: 'linear-gradient(135deg, #141715 0%, #1F3429 65%, #2E6F4E 100%)',
        aspect: '16:9',
      },
      createdAt: now,
      updatedAt: now,
    },

    // Frame 2: 3D Study & Procedural Lighting
    {
      id: 'frame-3d-study',
      projectId,
      kind: 'frame',
      title: '02 · 3D Viewport & Procedural Shader',
      x: 776,
      y: 44,
      width: 720,
      height: 520,
      zIndex: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'node-3d-viewport',
      projectId,
      kind: 'model3d',
      title: 'Monolith Speaker · 3D Rig',
      parentFrameId: 'frame-3d-study',
      x: 804,
      y: 84,
      width: 372,
      height: 256,
      zIndex: 5,
      artifactId: artifacts[2].id,
      sourceApplication: 'Blender',
      content: artifacts[2].content,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'node-blender-script',
      projectId,
      kind: 'code',
      title: 'studio_rim_lighting.py',
      parentFrameId: 'frame-3d-study',
      x: 1196,
      y: 84,
      width: 274,
      height: 256,
      zIndex: 6,
      artifactId: artifacts[1].id,
      sourceApplication: 'Blender',
      language: 'python',
      content: artifacts[1].content,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'node-render-controls',
      projectId,
      kind: 'generative_ui',
      title: 'Lighting & Exposure Curve',
      parentFrameId: 'frame-3d-study',
      x: 804,
      y: 358,
      width: 666,
      height: 180,
      zIndex: 7,
      sourceApplication: 'JottingLabs UI',
      generativeUiSpec: {
        id: 'ui-render-chart',
        kind: 'chart',
        title: 'Cycles Render Pass Timing',
        subtitle: 'Frame cost across 1080p keyframe passes (ms)',
        payload: {
          chartType: 'area',
          xKey: 'pass',
          yKey: 'ms',
          data: [
            { pass: 'Clay', ms: 18 },
            { pass: 'AO', ms: 29 },
            { pass: 'Rim', ms: 42 },
            { pass: 'PBR', ms: 64 },
            { pass: 'Comp', ms: 31 },
          ],
        },
      },
      createdAt: now,
      updatedAt: now,
    },

    // Frame 3: Production Matrix & Notes
    {
      id: 'frame-deliverables',
      projectId,
      kind: 'frame',
      title: '03 · Production Deliverables',
      x: 40,
      y: 604,
      width: 1456,
      height: 244,
      zIndex: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'node-shot-sheet',
      projectId,
      kind: 'sheet',
      title: 'Deliverable & App Pipeline Matrix',
      parentFrameId: 'frame-deliverables',
      x: 68,
      y: 644,
      width: 920,
      height: 180,
      zIndex: 8,
      sourceApplication: 'JottingLabs',
      sheetData: [
        ['Stage', 'Application', 'Output Format', 'Target Spec', 'Status'],
        ['01 Brief & Spec', 'JottingLabs Docs', 'Markdown (.md)', 'Live Canvas', 'Ready'],
        ['02 Vector Mark', 'Illustrator / Figma', 'SVG & Tokens', 'Modular Grid', 'Ready'],
        ['03 3D Lighting Rig', 'Blender + Three.js', '.blend / .glb / WebGL', '1920 × 1080', 'Interactive'],
        ['04 Master Teaser', 'Premiere / Browser Lab', 'WebM / MP4 Cut', '60fps · sRGB', 'Browser Ready'],
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'node-review-note',
      projectId,
      kind: 'note',
      title: 'Art Direction Note',
      parentFrameId: 'frame-deliverables',
      x: 1012,
      y: 644,
      width: 458,
      height: 180,
      zIndex: 9,
      sourceApplication: 'Review',
      noteText:
        'Keep rim speculars crisp along the chamfered top edge. Use Studio Moss (#2E6F4E) only on mechanical indicators and focus rings—let warm alabaster breathe across the rest of the frame.',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const edges: StudioWireEdge[] = [
    { id: 'edge-brief-emblem', fromNodeId: 'node-brief-card', toNodeId: 'node-vector-emblem', label: 'tokens' },
    { id: 'edge-emblem-3d', fromNodeId: 'node-vector-emblem', toNodeId: 'node-3d-viewport', label: 'finish' },
    { id: 'edge-3d-script', fromNodeId: 'node-3d-viewport', toNodeId: 'node-blender-script', label: 'cycles' },
    { id: 'edge-poster-sheet', fromNodeId: 'node-look-board', toNodeId: 'node-shot-sheet', label: 'spec' },
  ];

  return { nodes, edges, artifacts };
}

export function createFallbackStarterProject(): StudioProject {
  const now = new Date().toISOString();
  const projectId = 'proj-local-fallback';
  const showcase = createShowcaseBoardPreset(projectId, now);
  return {
    id: projectId,
    title: 'Launch film · Monolith 01',
    description:
      'Multi-surface spatial canvas connecting architectural brief, SVG vector marks, interactive 3D rigs, shader scripts, and deliverable tracking.',
    scope: 'private',
    workspaceName: 'Northlight Studio',
    updatedAt: now,
    createdAt: now,
    nodes: showcase.nodes,
    edges: showcase.edges,
    artifacts: showcase.artifacts,
    connectedApps: ['blender', 'figma', 'illustrator', 'photoshop', 'after-effects', 'premiere-pro'],
  };
}
