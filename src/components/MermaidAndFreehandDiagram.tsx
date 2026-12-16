import React, { useEffect, useRef, useState } from 'react';
import mermaid from 'mermaid';
import DOMPurify from 'dompurify';
import { 
  GitFork, 
  PenTool, 
  Download, 
  RefreshCw, 
  Sparkles, 
  Code, 
  Eye, 
  Eraser, 
  RotateCcw, 
  ZoomIn, 
  ZoomOut, 
  Maximize2, 
  Check, 
  Copy,
  ClipboardPaste,
  Image as ImageIcon,
  CheckCircle2,
  X
} from 'lucide-react';
import { isMermaidDiagram, normalizeCodeFences } from '../utils/clipboardParser';
import { useAppTheme } from '../context/ThemeContext';

interface MermaidAndFreehandDiagramProps {
  diagramCode?: string;
  diagramType?: 'mermaid' | 'freehand';
  freehandData?: string;
  onChange: (updates: { diagramCode?: string; diagramType?: 'mermaid' | 'freehand'; freehandData?: string }) => void;
  isReadonly?: boolean;
}

const PRESET_DIAGRAMS = {
  flowchart: `graph TD
    A[Start: System Power On] --> B{Check Diagnostics}
    B -- Pass --> C[Initialize FPGA Core]
    B -- Fail --> D[Trigger Hardware Alarm]
    C --> E[Execute Main Control Loop]
    E --> F[Log Telemetry Data]`,
  
  sequence: `sequenceDiagram
    autonumber
    Client ->> Gateway: HTTP POST /api/v1/telemetry
    Gateway ->> Auth: Validate JWT Token
    Auth -->> Gateway: 200 OK (User Verified)
    Gateway ->> MessageBus: Publish MQTT Payload
    MessageBus ->> Database: Stream Write to TimescaleDB
    Gateway -->> Client: 201 Created (Packet Ack)`,

  classDiagram: `classDiagram
    class Microcontroller {
      +String model
      +int clockSpeedMHz
      +void boot()
      +bool readADC(int channel)
    }
    class SensorArray {
      +float temperature
      +float pressure
      +void calibrate()
    }
    Microcontroller "1" *-- "many" SensorArray : controls`,

  stateDiagram: `stateDiagram-v2
    [*] --> Idle
    Idle --> Calibrating : Sensor Trigger
    Calibrating --> Processing : Matrix Inversion
    Processing --> OutputReady : Convergence Achieved
    Processing --> ErrorState : Matrix Singular
    ErrorState --> Idle : Manual Reset
    OutputReady --> [*]`
};

export const MermaidAndFreehandDiagram: React.FC<MermaidAndFreehandDiagramProps> = ({
  diagramCode = PRESET_DIAGRAMS.flowchart,
  diagramType = 'mermaid',
  freehandData = '',
  onChange,
  isReadonly = false,
}) => {
  const { isLight } = useAppTheme();
  const [mode, setMode] = useState<'mermaid' | 'freehand'>(diagramType);
  const [code, setCode] = useState(diagramCode || PRESET_DIAGRAMS.flowchart);
  const [activeTab, setActiveTab] = useState<'preview' | 'code'>('preview');
  const [svgContent, setSvgContent] = useState<string>('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pasteToast, setPasteToast] = useState<string | null>(null);
  const [isPasteModalOpen, setIsPasteModalOpen] = useState(false);
  const [customPasteInput, setCustomPasteInput] = useState('');

  const showToast = (msg: string) => {
    setPasteToast(msg);
    setTimeout(() => setPasteToast(null), 3500);
  };

  const handleProcessPastedDiagramText = (text: string) => {
    if (!text || !text.trim()) return false;
    const clean = text.trim();

    if (isMermaidDiagram(clean) || clean.includes('-->') || clean.includes('graph ') || clean.includes('flowchart ') || clean.includes('sequenceDiagram')) {
      let codeToUse = normalizeCodeFences(clean).trim();
      if (codeToUse.startsWith('```')) {
        codeToUse = codeToUse.replace(/^```(?:mermaid)?\s*\r?\n?/, '').replace(/\r?\n?```\s*$/, '').trim();
      }
      setCode(codeToUse);
      setMode('mermaid');
      setActiveTab('preview');
      onChange({ diagramCode: codeToUse, diagramType: 'mermaid' });
      showToast('Mermaid diagram pasted & rendered!');
      setIsPasteModalOpen(false);
      setCustomPasteInput('');
      return true;
    }

    if (clean.includes('<svg')) {
      const sanitizedSvg = DOMPurify.sanitize(clean, {
        USE_PROFILES: { svg: true, svgFilters: true },
      });
      const dataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(sanitizedSvg)}`;
      setMode('freehand');
      onChange({ diagramType: 'freehand', freehandData: dataUrl });
      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d');
        const img = new Image();
        img.onload = () => {
          ctx?.clearRect(0, 0, canvasRef.current!.width, canvasRef.current!.height);
          ctx?.drawImage(img, 0, 0, canvasRef.current!.width, canvasRef.current!.height);
        };
        img.src = dataUrl;
      }
      showToast('SVG diagram pasted onto canvas!');
      setIsPasteModalOpen(false);
      setCustomPasteInput('');
      return true;
    }

    if (clean.startsWith('data:image/')) {
      setMode('freehand');
      onChange({ diagramType: 'freehand', freehandData: clean });
      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d');
        const img = new Image();
        img.onload = () => {
          ctx?.clearRect(0, 0, canvasRef.current!.width, canvasRef.current!.height);
          ctx?.drawImage(img, 0, 0, canvasRef.current!.width, canvasRef.current!.height);
        };
        img.src = clean;
      }
      showToast('Diagram image pasted onto canvas!');
      setIsPasteModalOpen(false);
      setCustomPasteInput('');
      return true;
    }

    // Default fallback to Mermaid code
    setCode(clean);
    setMode('mermaid');
    onChange({ diagramCode: clean, diagramType: 'mermaid' });
    showToast('Pasted into Mermaid code editor!');
    setIsPasteModalOpen(false);
    setCustomPasteInput('');
    return true;
  };

  const handleProcessPastedImageFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      if (dataUrl) {
        setMode('freehand');
        onChange({ diagramType: 'freehand', freehandData: dataUrl });
        if (canvasRef.current) {
          const ctx = canvasRef.current.getContext('2d');
          const img = new Image();
          img.onload = () => {
            ctx?.clearRect(0, 0, canvasRef.current!.width, canvasRef.current!.height);
            ctx?.drawImage(img, 0, 0, canvasRef.current!.width, canvasRef.current!.height);
          };
          img.src = dataUrl;
        }
        showToast('Diagram screenshot pasted onto canvas!');
        setIsPasteModalOpen(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleQuickPasteClick = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.read) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imageType = item.types.find((t) => t.startsWith('image/'));
          if (imageType) {
            const blob = await item.getType(imageType);
            const file = new File([blob], 'pasted_diagram.png', { type: imageType });
            handleProcessPastedImageFile(file);
            return;
          }
        }
      }

      if (navigator.clipboard && navigator.clipboard.readText) {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
          handleProcessPastedDiagramText(text);
          return;
        }
      }
    } catch {
      // Browser blocked readText, open paste modal
    }

    setIsPasteModalOpen(true);
  };

  const handleContainerPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    // If user is pasting inside an input or textarea (like the mermaid code editor), let native paste handle it unless it's an image
    const target = e.target as HTMLElement;
    const isInsideTextarea = target.tagName === 'TEXTAREA' || target.tagName === 'INPUT';

    // 1. Check for image in clipboard
    const items = e.clipboardData?.items;
    if (items) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            e.stopPropagation();
            handleProcessPastedImageFile(file);
            return;
          }
        }
      }
    }

    // 2. If not inside textarea, check for Mermaid or SVG diagram text
    if (!isInsideTextarea) {
      const text = e.clipboardData?.getData('text/plain') || '';
      if (text) {
        const handled = handleProcessPastedDiagramText(text);
        if (handled) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    }
  };

  // Freehand Canvas Ref
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [brushColor, setBrushColor] = useState('#38bdf8');
  const [brushSize, setBrushSize] = useState(3);
  const [brushTool, setBrushTool] = useState<'pen' | 'eraser'>('pen');

  // Render Mermaid Diagram with native SVG <text> labels (no foreignObject needed under strict SVG sanitization)
  useEffect(() => {
    if (mode !== 'mermaid') return;

    let isMounted = true;
    const renderDiagram = async () => {
      try {
        setRenderError(null);
        mermaid.initialize({
          startOnLoad: false,
          theme: 'base',
          securityLevel: 'strict',
          htmlLabels: false,
          markdownAutoWrap: false,
          flowchart: {
            htmlLabels: false,
            curve: 'basis',
          },
          themeVariables: isLight
            ? {
                darkMode: false,
                background: '#ffffff',
                primaryColor: '#f1f5f9',
                primaryTextColor: '#0f172a',
                primaryBorderColor: '#0284c7',
                lineColor: '#334155',
                secondaryColor: '#e2e8f0',
                tertiaryColor: '#f8fafc',
                textColor: '#0f172a',
                edgeLabelBackground: '#ffffff',
                fontFamily: 'JetBrains Mono, sans-serif',
              }
            : {
                darkMode: true,
                background: '#080b12',
                primaryColor: '#0f172a',
                primaryTextColor: '#f1f5f9',
                primaryBorderColor: '#38bdf8',
                lineColor: '#7dd3fc',
                secondaryColor: '#1e293b',
                tertiaryColor: '#0b1120',
                textColor: '#f1f5f9',
                edgeLabelBackground: '#0b1120',
                fontFamily: 'JetBrains Mono, sans-serif',
              },
          fontFamily: 'JetBrains Mono, sans-serif',
        });
        const uniqueId = `mermaid-${Math.random().toString(36).substring(2, 9)}`;
        const { svg } = await mermaid.render(uniqueId, code);
        if (isMounted) {
          const cleanSvg = DOMPurify.sanitize(svg, {
            USE_PROFILES: { svg: true, svgFilters: true },
          });
          setSvgContent(cleanSvg);
        }
      } catch (err: any) {
        if (isMounted) {
          setRenderError(err.message || 'Syntax error in Mermaid definition.');
        }
      }
    };

    const timeout = setTimeout(renderDiagram, 150);
    return () => {
      isMounted = false;
      clearTimeout(timeout);
    };
  }, [code, mode, isLight]);

  // Setup Freehand Canvas
  useEffect(() => {
    if (mode !== 'freehand' || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (freehandData) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
      };
      img.src = freehandData;
    } else {
      ctx.fillStyle = isLight ? '#ffffff' : '#0a0a0a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }, [mode, isLight]);

  const handleStartDrawing = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isReadonly || mode !== 'freehand' || !canvasRef.current) return;
    setIsDrawing(true);
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
  };

  const handleDraw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing || isReadonly || mode !== 'freehand' || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    ctx.lineWidth = brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (brushTool === 'eraser') {
      ctx.strokeStyle = isLight ? '#ffffff' : '#0a0a0a';
    } else {
      ctx.strokeStyle = brushColor;
    }

    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleStopDrawing = () => {
    if (!isDrawing || !canvasRef.current) return;
    setIsDrawing(false);
    const dataUrl = canvasRef.current.toDataURL();
    onChange({ diagramType: 'freehand', freehandData: dataUrl });
  };

  const handleClearCanvas = () => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = isLight ? '#ffffff' : '#0a0a0a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    onChange({ diagramType: 'freehand', freehandData: canvas.toDataURL() });
  };

  const handleCodeChange = (newCode: string) => {
    setCode(newCode);
    onChange({ diagramCode: newCode, diagramType: 'mermaid' });
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportSvg = () => {
    if (!svgContent) return;
    const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `diagram_${Date.now()}.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div 
      tabIndex={0}
      onPaste={handleContainerPaste}
      className="relative rounded-xl border border-neutral-800 bg-neutral-950/90 shadow-2xl overflow-hidden font-sans my-3 text-xs focus:border-cyan-500/50 outline-none transition-colors"
    >
      {/* Toast Notification */}
      {pasteToast && (
        <div className="absolute top-3 right-3 z-40 bg-emerald-950 border border-emerald-500/50 text-emerald-200 px-3 py-1.5 rounded-lg shadow-xl flex items-center gap-1.5 text-xs font-mono animate-fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{pasteToast}</span>
        </div>
      )}

      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between border-b border-neutral-800 bg-neutral-900/80 px-3 py-2 gap-2">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 font-bold text-slate-200">
            <GitFork className="h-4 w-4 text-cyan-400" />
            <span>Architecture & Visual Diagramming</span>
          </div>

          {/* Mode Switcher */}
          <div className="flex items-center gap-1 bg-neutral-950 p-0.5 rounded-lg border border-neutral-800">
            <button
              onClick={() => {
                setMode('mermaid');
                onChange({ diagramType: 'mermaid' });
              }}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                mode === 'mermaid'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <Code className="h-3.5 w-3.5" />
              <span>Mermaid.js</span>
            </button>

            <button
              onClick={() => {
                setMode('freehand');
                onChange({ diagramType: 'freehand' });
              }}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                mode === 'freehand'
                  ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <PenTool className="h-3.5 w-3.5" />
              <span>Freehand Vector Canvas</span>
            </button>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2">
          {/* Paste Diagram Button */}
          {!isReadonly && (
            <button
              onClick={handleQuickPasteClick}
              title="Paste Mermaid definition, SVG diagram code, or image screenshot (Ctrl+V supported)"
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-medium transition-colors cursor-pointer"
            >
              <ClipboardPaste className="h-3.5 w-3.5 text-indigo-400" />
              <span>Paste Diagram</span>
            </button>
          )}

          {mode === 'mermaid' && (
            <div className="flex items-center gap-1 bg-neutral-950 p-0.5 rounded-lg border border-neutral-800">
              <button
                onClick={() => setActiveTab('preview')}
                className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer ${
                  activeTab === 'preview' ? 'bg-neutral-800 text-neutral-100' : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <Eye className="h-3 w-3 inline mr-1" />
                Diagram View
              </button>
              <button
                onClick={() => setActiveTab('code')}
                className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer ${
                  activeTab === 'code' ? 'bg-neutral-800 text-neutral-100' : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <Code className="h-3 w-3 inline mr-1" />
                Editor
              </button>
            </div>
          )}

          {mode === 'mermaid' && svgContent && (
            <button
              onClick={handleExportSvg}
              title="Export as SVG vector"
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 text-xs font-medium transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export SVG</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Paste Modal / Dialog */}
      {isPasteModalOpen && (
        <div className="p-4 bg-neutral-900 border-b border-neutral-800 space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-neutral-200">
            <span className="flex items-center gap-1.5 text-indigo-300">
              <ClipboardPaste className="w-4 h-4 text-indigo-400" />
              Paste Architecture / Flow Diagram
            </span>
            <button
              onClick={() => setIsPasteModalOpen(false)}
              className="p-1 text-neutral-400 hover:text-white rounded cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[11px] text-neutral-400">
            Paste raw Mermaid syntax (e.g. <code className="text-cyan-400">graph TD</code>, <code className="text-cyan-400">sequenceDiagram</code>), SVG XML markup, or upload/paste an image screenshot directly:
          </p>
          <textarea
            value={customPasteInput}
            onChange={(e) => setCustomPasteInput(e.target.value)}
            rows={4}
            className="w-full rounded-lg bg-neutral-950 border border-neutral-800 p-2.5 font-mono text-xs text-neutral-200 focus:outline-none focus:border-indigo-500 leading-relaxed custom-scrollbar"
            placeholder="Paste Mermaid diagram code or SVG markup here, or paste screenshot directly..."
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-medium cursor-pointer transition-colors">
                <ImageIcon className="w-3.5 h-3.5 text-purple-400" />
                <span>Upload Image / Screenshot</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleProcessPastedImageFile(file);
                  }}
                />
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsPasteModalOpen(false)}
                className="px-3 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400 text-xs transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => handleProcessPastedDiagramText(customPasteInput)}
                disabled={!customPasteInput.trim()}
                className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs transition-colors cursor-pointer shadow-md"
              >
                Apply Diagram
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Body */}
      {mode === 'mermaid' ? (
        <div className="p-3">
          {activeTab === 'code' && !isReadonly ? (
            <div className="space-y-3">
              {/* Preset Selector */}
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] text-neutral-400 font-semibold">Diagram Presets:</span>
                {Object.keys(PRESET_DIAGRAMS).map((presetKey) => (
                  <button
                    key={presetKey}
                    onClick={() => handleCodeChange(PRESET_DIAGRAMS[presetKey as keyof typeof PRESET_DIAGRAMS])}
                    className="px-2.5 py-1 rounded bg-neutral-900 border border-neutral-800 hover:bg-neutral-800 text-neutral-300 text-[10px] font-mono capitalize transition-colors"
                  >
                    {presetKey}
                  </button>
                ))}
              </div>

              {/* Code Editor */}
              <div className="relative">
                <textarea
                  value={code}
                  onChange={(e) => handleCodeChange(e.target.value)}
                  rows={8}
                  className="w-full rounded-lg bg-neutral-900/90 border border-neutral-800 p-3 font-mono text-xs text-cyan-300/90 focus:outline-none focus:border-cyan-500 leading-relaxed custom-scrollbar"
                  placeholder="Enter Mermaid.js markup definition..."
                />
                <button
                  onClick={handleCopyCode}
                  className="absolute top-2.5 right-2.5 p-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300 transition-colors"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          ) : (
            <div>
              {renderError ? (
                <div className="p-4 rounded-lg bg-rose-950/30 border border-rose-900 text-rose-300 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5 text-rose-400">
                    <Sparkles className="h-4 w-4" /> Mermaid Render Error
                  </div>
                  <pre className="text-[11px] font-mono whitespace-pre-wrap">{renderError}</pre>
                </div>
              ) : (
                <div 
                  className="p-4 flex items-center justify-center bg-neutral-900/40 rounded-xl border border-neutral-800/80 overflow-x-auto custom-scrollbar min-h-[180px]"
                  dangerouslySetInnerHTML={{
                    __html: DOMPurify.sanitize(svgContent, {
                      USE_PROFILES: { svg: true, svgFilters: true },
                    }),
                  }}
                />
              )}
            </div>
          )}
        </div>
      ) : (
        /* Freehand Drawing Canvas Mode */
        <div className="p-3 space-y-3">
          {/* Canvas Toolbar */}
          {!isReadonly && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-neutral-900/60 p-2 rounded-lg border border-neutral-800">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setBrushTool('pen')}
                  className={`p-1.5 rounded transition-colors ${
                    brushTool === 'pen' ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30' : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                  title="Draw Pen Tool"
                >
                  <PenTool className="h-4 w-4" />
                </button>

                <button
                  onClick={() => setBrushTool('eraser')}
                  className={`p-1.5 rounded transition-colors ${
                    brushTool === 'eraser' ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30' : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                  title="Eraser Tool"
                >
                  <Eraser className="h-4 w-4" />
                </button>

                <div className="h-4 w-px bg-neutral-800 mx-1" />

                {/* Color Swatches */}
                <div className="flex items-center gap-1">
                  {['#38bdf8', '#34d399', '#f59e0b', '#ec4899', '#a78bfa', '#f43f5e', '#ffffff'].map((color) => (
                    <button
                      key={color}
                      onClick={() => {
                        setBrushColor(color);
                        setBrushTool('pen');
                      }}
                      className={`h-5 w-5 rounded-full border-2 transition-transform ${
                        brushColor === color && brushTool === 'pen' ? 'scale-110 border-white' : 'border-transparent hover:scale-105'
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>

                <div className="h-4 w-px bg-neutral-800 mx-1" />

                {/* Size Picker */}
                <div className="flex items-center gap-1.5 text-[11px] text-neutral-400 font-mono">
                  <span>Size:</span>
                  <input
                    type="range"
                    min={1}
                    max={12}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="w-20 accent-purple-500 cursor-pointer"
                  />
                  <span>{brushSize}px</span>
                </div>
              </div>

              <button
                onClick={handleClearCanvas}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 text-xs transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Clear Canvas</span>
              </button>
            </div>
          )}

          {/* Canvas Render Element */}
          <div className="flex justify-center bg-neutral-900/30 rounded-xl p-2 border border-neutral-800">
            <canvas
              ref={canvasRef}
              width={720}
              height={360}
              onMouseDown={handleStartDrawing}
              onMouseMove={handleDraw}
              onMouseUp={handleStopDrawing}
              onMouseLeave={handleStopDrawing}
              className={`rounded-lg border cursor-crosshair touch-none ${
                isLight ? 'border-slate-200 bg-white' : 'border-neutral-800 bg-[#0a0a0a]'
              }`}
            />
          </div>
        </div>
      )}
    </div>
  );
};
