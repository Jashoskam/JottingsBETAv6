import { GoogleGenAI } from '@google/genai';
import type { BridgeInstalledApp, ToolAvailabilityStatus } from '../types/studio';

export interface AppAdapterCatalogEntry {
  id: string;
  name: string;
  category: '3D & Motion' | 'Design & Vector' | 'Photo & Print' | 'Video & Audio' | 'Code & Docs' | 'Inspiration & Ops';
  kind: 'desktop_app' | 'web_plugin' | 'saas_api' | 'cli_or_bridge';
  adapterFiles: string[];
  supportedOperations: string[];
  unsupportedOperations: string[];
  notes: string;
}

export const APPLICATION_ADAPTER_CATALOG: AppAdapterCatalogEntry[] = [
  {
    id: 'blender',
    name: 'Blender',
    category: '3D & Motion',
    kind: 'desktop_app',
    adapterFiles: ['adapters/blender/jottinglabs_blender_addon.py', 'adapters/blender/execute_scene.py'],
    supportedOperations: [
      'Create/modify parametric geometry & scenes',
      'Assign PBR materials, lighting rigs, cameras & keyframe animation',
      'Render PNG previews and export editable .blend, .glb, .obj, .stl files',
    ],
    unsupportedOperations: [
      'Running without Blender 3.6+ binary installed on the Local Bridge host',
      'Cloud GPU farm rendering unless user configures external render service',
    ],
    notes: 'Executed via Local Bridge CLI (`blender --background --python`) or live add-on socket.',
  },
  {
    id: 'figma',
    name: 'Figma',
    category: 'Design & Vector',
    kind: 'web_plugin',
    adapterFiles: ['adapters/figma/manifest.json', 'adapters/figma/code.ts'],
    supportedOperations: [
      'Generate frames, auto-layout containers, rectangles, vector cards & text styles',
      'Apply Brand Kit color & typography tokens and place images/SVGs',
      'Export PNG/SVG frames and design specs',
    ],
    unsupportedOperations: [
      'Mutating live Figma canvas without the JottingLabs Figma Plugin running in Figma',
      'Direct unauthenticated scraping of private Figma URLs',
    ],
    notes: 'Requires installing `adapters/figma/manifest.json` in Figma Desktop -> Plugins -> Development.',
  },
  {
    id: 'photoshop',
    name: 'Adobe Photoshop',
    category: 'Photo & Print',
    kind: 'desktop_app',
    adapterFiles: ['adapters/photoshop/manifest.json', 'adapters/photoshop/index.js'],
    supportedOperations: [
      'Create layered PSD documents, raster/text/adjustment layers & groups via UXP batchPlay',
      'Resize, crop, color-grade, and export PSD/PNG/WebP deliverables',
    ],
    unsupportedOperations: [
      'Running UXP actions if Photoshop + UXP Developer Tool plugin is not loaded',
    ],
    notes: 'Uses Adobe UXP manifest v5 (`batchPlay`) communicating with Local Bridge.',
  },
  {
    id: 'illustrator',
    name: 'Adobe Illustrator',
    category: 'Design & Vector',
    kind: 'desktop_app',
    adapterFiles: ['adapters/creative/illustrator_adapter.jsx'],
    supportedOperations: [
      'Generate vector artboards, brand typography lockups, color swatches & SVG/AI/PDF exports via ExtendScript',
    ],
    unsupportedOperations: [
      'Direct manipulation without Adobe Illustrator installed on macOS/Windows',
    ],
    notes: 'Invoked via Local Bridge Apple Events / COM automation running `illustrator_adapter.jsx`.',
  },
  {
    id: 'after-effects',
    name: 'Adobe After Effects',
    category: '3D & Motion',
    kind: 'desktop_app',
    adapterFiles: ['adapters/creative/after_effects_adapter.jsx'],
    supportedOperations: [
      'Create compositions, import image/3D render sequences, apply transform/opacity keyframes & queue renders',
    ],
    unsupportedOperations: [
      'Headless cloud rendering without After Effects + aerender on Local Bridge host',
    ],
    notes: 'Driven via ExtendScript (`after_effects_adapter.jsx`) and optional `aerender`.',
  },
  {
    id: 'premiere-pro',
    name: 'Adobe Premiere Pro',
    category: 'Video & Audio',
    kind: 'desktop_app',
    adapterFiles: ['adapters/creative/premiere_adapter.jsx'],
    supportedOperations: [
      'Assemble sequences, insert timeline clips, create marker/caption tracks & export cuts',
    ],
    unsupportedOperations: [
      'Cloud timeline editing without Premiere Pro running on Local Bridge host',
    ],
    notes: 'Falls back to FFmpeg video assembly (`media.ffmpeg_assemble`) when Premiere is unavailable.',
  },
  {
    id: 'davinci-resolve',
    name: 'DaVinci Resolve',
    category: 'Video & Audio',
    kind: 'desktop_app',
    adapterFiles: ['adapters/creative/davinci_resolve_adapter.py'],
    supportedOperations: [
      'Create Resolve Studio/Free timelines, append clips, apply LUT/grade metadata & enqueue renders via Python API',
    ],
    unsupportedOperations: [
      'Remote scripting in Resolve Free versions where external Scripting API requires Resolve running locally',
    ],
    notes: 'Uses Blackmagic `DaVinciResolveScript` Python bridge through Local Bridge.',
  },
  {
    id: 'indesign',
    name: 'Adobe InDesign',
    category: 'Photo & Print',
    kind: 'desktop_app',
    adapterFiles: [],
    supportedOperations: ['ExtendScript layout automation & print-ready PDF spec generation when Bridge detects InDesign'],
    unsupportedOperations: ['Direct cloud InDesign IDML binary compilation without desktop host'],
    notes: 'Requires Adobe InDesign desktop binary on Local Bridge.',
  },
  {
    id: 'affinity',
    name: 'Affinity Suite',
    category: 'Design & Vector',
    kind: 'desktop_app',
    adapterFiles: [],
    supportedOperations: ['Open exported SVG/PSD/PNG artifacts in Affinity Designer/Photo via Local Bridge OS launch'],
    unsupportedOperations: ['Native `.afdesign` programmatic DOM writing (proprietary closed format)'],
    notes: 'Supported via editable SVG/PSD interchange + OS launch.',
  },
  {
    id: 'paper',
    name: 'Paper',
    category: 'Design & Vector',
    kind: 'web_plugin',
    adapterFiles: [],
    supportedOperations: ['SVG & image asset handoff from JottingLabs canvas'],
    unsupportedOperations: ['Private Paper API mutation without user OAuth/plugin'],
    notes: 'Extensible via MCP or asset drag/export.',
  },
  {
    id: 'remotion',
    name: 'Remotion',
    category: 'Video & Audio',
    kind: 'cli_or_bridge',
    adapterFiles: [],
    supportedOperations: [
      'Generate programmatic React TSX composition components & props directly on the canvas',
      'Trigger `npx remotion render` when installed inside Local Bridge workspace',
    ],
    unsupportedOperations: ['Server Chromium bundling when Remotion CLI is not installed in target project'],
    notes: 'Code artifacts created directly; rendering runs via Local Bridge.',
  },
  {
    id: 'jitter',
    name: 'Jitter',
    category: '3D & Motion',
    kind: 'web_plugin',
    adapterFiles: [],
    supportedOperations: ['Motion spec & Figma/SVG asset preparation for Jitter import'],
    unsupportedOperations: ['Unofficial private Jitter account control'],
    notes: 'Honest export-first workflow.',
  },
  {
    id: 'frame-io',
    name: 'Frame.io',
    category: 'Video & Audio',
    kind: 'saas_api',
    adapterFiles: [],
    supportedOperations: ['Timestamped review comments natively inside JottingLabs + Frame.io OAuth token sync if configured'],
    unsupportedOperations: ['Posting to Frame.io without valid Adobe/Frame.io OAuth token'],
    notes: 'Native JottingLabs video timestamp annotations work immediately without Frame.io credentials.',
  },
  {
    id: 'notion',
    name: 'Notion',
    category: 'Code & Docs',
    kind: 'saas_api',
    adapterFiles: [],
    supportedOperations: ['Sync brief/deliverable specs via user Notion integration token or MCP Notion server'],
    unsupportedOperations: ['Unauthenticated workspace access'],
    notes: 'Connect via official Notion MCP server (`https` or `stdio`).',
  },
  {
    id: 'slack',
    name: 'Slack',
    category: 'Inspiration & Ops',
    kind: 'saas_api',
    adapterFiles: [],
    supportedOperations: ['Approval notifications & deliverable summaries via user-configured Slack webhook/MCP'],
    unsupportedOperations: ['Sending workspace messages without explicit user webhook/token & approval'],
    notes: 'Outgoing notifications are gated behind approval.',
  },
  {
    id: 'linear',
    name: 'Linear',
    category: 'Inspiration & Ops',
    kind: 'saas_api',
    adapterFiles: [],
    supportedOperations: ['Convert agent tasks & review comments into Linear issues via Linear API/MCP'],
    unsupportedOperations: ['Issue creation without Linear API key or MCP session'],
    notes: 'Attach official Linear MCP endpoint in Tool & MCP Manager.',
  },
  {
    id: 'google-drive',
    name: 'Google Drive',
    category: 'Inspiration & Ops',
    kind: 'saas_api',
    adapterFiles: [],
    supportedOperations: ['Import/export project deliverables using existing Google OAuth integration if authorized'],
    unsupportedOperations: ['Reading Drive files without user OAuth consent'],
    notes: 'Uses scoped user OAuth tokens only.',
  },
  {
    id: 'github',
    name: 'GitHub',
    category: 'Code & Docs',
    kind: 'saas_api',
    adapterFiles: [],
    supportedOperations: ['Sync generated code/HTML/Remotion/Blender scripts via GitHub MCP or local git CLI'],
    unsupportedOperations: ['Unauthenticated private repo push'],
    notes: 'Supports local `git` through Local Bridge or GitHub MCP.',
  },
  {
    id: 'vercel',
    name: 'Vercel',
    category: 'Code & Docs',
    kind: 'saas_api',
    adapterFiles: [],
    supportedOperations: ['Generate deploy-ready web bundles & trigger Vercel CLI deploy via Local Bridge'],
    unsupportedOperations: ['Zero-auth deployment without Vercel CLI auth or token'],
    notes: 'Interactive HTML/React campaign previews run locally inside JottingLabs immediately.',
  },
  {
    id: 'elevenlabs',
    name: 'ElevenLabs',
    category: 'Video & Audio',
    kind: 'saas_api',
    adapterFiles: [],
    supportedOperations: ['Voiceover & narration synthesis when user supplies ElevenLabs key (with pre-run cost confirmation)'],
    unsupportedOperations: ['Free unauthenticated audio synthesis'],
    notes: 'Requires user API key & explicit confirmation before paid generation.',
  },
  {
    id: 'arena',
    name: 'Are.na',
    category: 'Inspiration & Ops',
    kind: 'saas_api',
    adapterFiles: [],
    supportedOperations: ['Import public Are.na channel moodboards by slug via official public API'],
    unsupportedOperations: ['Private channels without Are.na token'],
    notes: 'Useful for creative direction moodboarding directly onto canvas frames.',
  },
  {
    id: 'savee',
    name: 'Savee',
    category: 'Inspiration & Ops',
    kind: 'web_plugin',
    adapterFiles: [],
    supportedOperations: ['User-uploaded/dragged visual reference boards with Brand Kit palette extraction'],
    unsupportedOperations: ['Scraping authenticated Savee feeds without official API'],
    notes: 'Never uses stealth cookies or scraping.',
  },
  {
    id: 'mobbin',
    name: 'Mobbin',
    category: 'Inspiration & Ops',
    kind: 'web_plugin',
    adapterFiles: [],
    supportedOperations: ['Reference UI screenshots annotated directly via Visual Annotation Layer'],
    unsupportedOperations: ['Automated credentialed scraping of paid Mobbin libraries'],
    notes: 'Import screenshots into canvas frames for UI teardown & Figma token mapping.',
  },
  {
    id: 'vscode',
    name: 'VS Code',
    category: 'Code & Docs',
    kind: 'cli_or_bridge',
    adapterFiles: [],
    supportedOperations: ['Open project artifacts or workspace scripts directly in VS Code (`code <path>`) via Local Bridge'],
    unsupportedOperations: ['Headless extension host control without Local Bridge'],
    notes: 'Works with local `code` CLI or MCP.',
  },
];

export function buildHonestAdapterMatrix(bridgeApps: BridgeInstalledApp[] = []): Array<
  AppAdapterCatalogEntry & {
    installed: boolean;
    running: boolean;
    integrationStatus: ToolAvailabilityStatus;
    executablePath?: string;
    version?: string;
  }
> {
  const bridgeMap = new Map(bridgeApps.map((a) => [a.id, a]));
  return APPLICATION_ADAPTER_CATALOG.map((entry) => {
    const discovered = bridgeMap.get(entry.id);
    if (discovered) {
      return {
        ...entry,
        installed: discovered.installed,
        running: Boolean(discovered.running),
        integrationStatus: discovered.integrationStatus,
        executablePath: discovered.executablePath,
        version: discovered.version,
      };
    }

    let integrationStatus: ToolAvailabilityStatus = 'bridge_required';
    if (entry.id === 'figma' || entry.id === 'paper' || entry.id === 'jitter' || entry.id === 'savee' || entry.id === 'mobbin') {
      integrationStatus = entry.adapterFiles.length > 0 ? 'plugin_required' : 'unavailable';
    } else if (entry.kind === 'saas_api') {
      integrationStatus = 'auth_required';
    }

    return {
      ...entry,
      installed: false,
      running: false,
      integrationStatus,
    };
  });
}

export interface MediaCostEstimate {
  kind: 'image' | 'audio' | 'video';
  provider: string;
  model: string;
  requiresPaidCredits: boolean;
  estimatedCreditsLabel: string;
  estimatedCostUsd: string;
  available: boolean;
  unavailableReason?: string;
}

export function estimateCreativeMediaCost(params: {
  kind: 'image' | 'audio' | 'video';
  aspectRatio?: string;
  hasElevenLabsKey?: boolean;
  hasFfmpeg?: boolean;
}): MediaCostEstimate {
  if (params.kind === 'image') {
    const hasGemini = Boolean((process.env.GEMINI_API_KEY || '').trim());
    return {
      kind: 'image',
      provider: 'Google Gemini Image Generation',
      model: 'gemini-3.1-flash-lite-image',
      requiresPaidCredits: true,
      estimatedCreditsLabel: '1 image generation request (billable Gemini API tier)',
      estimatedCostUsd: '~$0.02 - $0.04 per image',
      available: hasGemini,
      unavailableReason: hasGemini ? undefined : 'GEMINI_API_KEY is not set on the server.',
    };
  }

  if (params.kind === 'audio') {
    const ok = Boolean(params.hasElevenLabsKey);
    return {
      kind: 'audio',
      provider: 'ElevenLabs Speech Synthesis',
      model: 'eleven_multilingual_v2',
      requiresPaidCredits: true,
      estimatedCreditsLabel: '~100–500 characters per clip',
      estimatedCostUsd: '~$0.01 - $0.05 per voiceover',
      available: ok,
      unavailableReason: ok
        ? undefined
        : 'Supply your ElevenLabs API key in Provider Settings to enable real voiceover synthesis.',
    };
  }

  return {
    kind: 'video',
    provider: 'FFmpeg Frame/Motion Assembler',
    model: 'ffmpeg-h264',
    requiresPaidCredits: false,
    estimatedCreditsLabel: '0 cloud credits (local server FFmpeg render)',
    estimatedCostUsd: '$0.00',
    available: Boolean(params.hasFfmpeg),
    unavailableReason: params.hasFfmpeg
      ? undefined
      : 'FFmpeg binary was not detected on this host.',
  };
}

export async function generateGeminiImageAsset(params: {
  prompt: string;
  aspectRatio?: string;
}): Promise<{ dataUrl: string; mimeType: string }> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  const allowedRatios = new Set(['1:1', '3:4', '4:3', '9:16', '16:9']);
  const ratio = params.aspectRatio && allowedRatios.has(params.aspectRatio) ? params.aspectRatio : '16:9';

  const interaction: any = await ai.interactions.create({
    model: 'gemini-3.1-flash-lite-image',
    input: params.prompt,
    response_format: {
      type: 'image',
      aspect_ratio: ratio,
    },
  });

  if (interaction?.output_image?.data) {
    const mime = String(interaction.output_image.mime_type || 'image/png');
    return {
      mimeType: mime,
      dataUrl: `data:${mime};base64,${interaction.output_image.data}`,
    };
  }

  const imageOutput = Array.isArray(interaction?.outputs)
    ? interaction.outputs.find((o: any) => o?.type === 'image' && o?.data)
    : null;
  if (imageOutput) {
    const mime = String(imageOutput.mime_type || 'image/png');
    return {
      mimeType: mime,
      dataUrl: `data:${mime};base64,${imageOutput.data}`,
    };
  }

  throw new Error('Gemini image endpoint did not return image bytes.');
}
