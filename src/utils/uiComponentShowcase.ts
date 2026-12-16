import type { CanvasWidgetType } from './canvasApiConfig';

export interface UiComponentShowcaseItem {
  id: CanvasWidgetType | 'usage-profile';
  title: string;
  subtitle: string;
  description: string;
  imageSrc?: string;
  imageAlt: string;
  liveLatexFallback?: string;
  highlights: string[];
  sdkWidget?: CanvasWidgetType;
}

/**
 * High-fidelity UI component visuals for the Landing Page & Developer API/SDK Documentation.
 * Client-side only (never imported by server.ts).
 */
export const UI_COMPONENT_SHOWCASE: UiComponentShowcaseItem[] = [
  {
    id: 'canvas',
    title: 'Document Canvas & Floating Toolbox',
    subtitle: 'Core Editor · Block Canvas + Formatting Bar',
    description:
      'Drop-in technical document editor supporting structured headings, rich paragraphs, slash commands, inline math, and a hovering formatting toolbox synced via postMessage.',
    imageSrc: '/assets/screenshots/app_canvas_editor.png',
    imageAlt: 'Real screenshot of the JottingLabs Document Canvas with Floating Formatting Toolbox and live KaTeX transfer function',
    highlights: ['Floating formatting toolbox', 'Bidirectional JSON block sync', 'Read-only or interactive modes'],
    sdkWidget: 'canvas',
  },
  {
    id: 'latex',
    title: 'LaTeX Math & Equation Editor Widget',
    subtitle: 'Math & Science · Live KaTeX Composer',
    description:
      'Typeset Maxwell equations, matrices, integrals, and symbolic derivations in real time with quick-insert symbol bars and clean LaTeX source export.',
    imageSrc: '/assets/screenshots/app_latex_widget.png',
    imageAlt: 'Real screenshot of the JottingLabs LaTeX Math Composer rendering Maxwell curl equations and Gaussian integral',
    liveLatexFallback:
      '\\nabla \\times \\mathbf{E} = -\\frac{\\partial \\mathbf{B}}{\\partial t}, \\quad \\mathbf{A} = \\begin{bmatrix} \\cos\\theta & -\\sin\\theta \\\\ \\sin\\theta & \\cos\\theta \\end{bmatrix}',
    highlights: ['Sub-5ms KaTeX preview', 'Quick-insert math templates', 'Raw LaTeX change events'],
    sdkWidget: 'latex',
  },
  {
    id: 'code',
    title: 'Code Blocks & Editable Data Tables',
    subtitle: 'Engineering · Multi-Widget Technical Suite',
    description:
      'Embed syntax-highlighted code editors, live editable structured tables with CSV export, and editorial callouts tailored for documentation portals and LMS apps.',
    imageSrc: '/assets/screenshots/app_code_widget.png',
    imageAlt: 'Real screenshot of the JottingLabs Code Editor widget in dark mode',
    highlights: ['Python, TypeScript, C/C++ & SQL', 'Dynamic row/column tables', 'Info, Tip, Warning & Note callouts'],
    sdkWidget: 'code',
  },
  {
    id: 'diagram',
    title: 'Mermaid Diagrams & Interactive Mindmaps',
    subtitle: 'Visual Thinking · Flowcharts & Concept Trees',
    description:
      'Render architecture diagrams, sequence charts, and branching hierarchical mindmaps directly inside external apps with live source-to-diagram synchronization.',
    imageSrc: '/assets/screenshots/app_diagram_widget.png',
    imageAlt: 'Real screenshot of the JottingLabs Mermaid Architecture Flowchart widget',
    highlights: ['Live Mermaid SVG renderer', 'Hierarchical mindmap trees', 'Zoomable vector output'],
    sdkWidget: 'diagram',
  },
  {
    id: 'usage-profile',
    title: 'Multi-Workspace Governance & API Console',
    subtitle: 'Pro, Team & Developer · Quotas & Webhooks',
    description:
      'Organize tenant workspaces, monitor Supabase storage and monthly API quotas, manage SHA-256 scoped keys, and configure real-time webhook subscriptions from one unified console.',
    imageSrc: '/assets/aistudio/image_4e7a9195.png',
    imageAlt: 'Real screenshot of the JottingLabs Settings and My Workspaces dashboard showing active workspaces, storage quota, and Canvas API tabs',
    highlights: ['Multi-tenant workspace isolation', 'SHA-256 hashed scoped keys', 'Real-time webhook subscriptions'],
  },
];
