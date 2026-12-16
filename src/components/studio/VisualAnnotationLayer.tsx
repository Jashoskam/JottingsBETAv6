import React, { useRef, useState } from 'react';
import { ArrowUpRight, Highlighter, PenTool, Send, Square, Trash2, Type } from 'lucide-react';
import type { AnnotationContextPayload, VisualAnnotation } from '../../types/studio';

interface VisualAnnotationLayerProps {
  nodeId: string;
  artifactId?: string;
  annotations: VisualAnnotation[];
  active: boolean;
  videoTimestampSec?: number;
  onAddAnnotation: (ann: VisualAnnotation) => void;
  onDeleteAnnotation: (annotationId: string) => void;
  onSendAnnotationToAssistant: (payload: AnnotationContextPayload) => void;
}

type AnnotationTool = VisualAnnotation['kind'];

export const VisualAnnotationLayer: React.FC<VisualAnnotationLayerProps> = ({
  nodeId,
  artifactId,
  annotations,
  active,
  videoTimestampSec,
  onAddAnnotation,
  onDeleteAnnotation,
  onSendAnnotationToAssistant,
}) => {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [tool, setTool] = useState<AnnotationTool>('box');
  const [color, setColor] = useState('#2E6F4E');
  const [drawing, setDrawing] = useState<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    points: Array<{ x: number; y: number }>;
  } | null>(null);
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string } | null>(null);

  const toNorm = (e: React.PointerEvent): { x: number; y: number } => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!active) return;
    e.stopPropagation();
    const pt = toNorm(e);
    if (tool === 'text') {
      setTextDraft({ x: pt.x, y: pt.y, value: '' });
      return;
    }
    overlayRef.current?.setPointerCapture(e.pointerId);
    setDrawing({
      startX: pt.x,
      startY: pt.y,
      currX: pt.x,
      currY: pt.y,
      points: [pt],
    });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!active || !drawing) return;
    e.stopPropagation();
    const pt = toNorm(e);
    setDrawing((prev) =>
      prev
        ? {
            ...prev,
            currX: pt.x,
            currY: pt.y,
            points: tool === 'freehand' ? [...prev.points, pt] : prev.points,
          }
        : null
    );
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!active || !drawing) return;
    e.stopPropagation();
    const pt = toNorm(e);
    const minX = Math.min(drawing.startX, pt.x);
    const minY = Math.min(drawing.startY, pt.y);
    const w = Math.max(0.03, Math.abs(pt.x - drawing.startX));
    const h = Math.max(0.03, Math.abs(pt.y - drawing.startY));

    const newAnn: VisualAnnotation = {
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      nodeId,
      kind: tool,
      color,
      x: tool === 'arrow' ? drawing.startX : minX,
      y: tool === 'arrow' ? drawing.startY : minY,
      width: tool === 'arrow' ? Math.abs(pt.x - drawing.startX) : w,
      height: tool === 'arrow' ? Math.abs(pt.y - drawing.startY) : h,
      x2: tool === 'arrow' ? pt.x : undefined,
      y2: tool === 'arrow' ? pt.y : undefined,
      points: tool === 'freehand' ? [...drawing.points, pt] : undefined,
      videoTimestampSec,
      createdAt: new Date().toISOString(),
    };
    setDrawing(null);
    onAddAnnotation(newAnn);
  };

  const emitToAssistant = (ann: VisualAnnotation) => {
    onSendAnnotationToAssistant({
      annotationId: ann.id,
      nodeId,
      artifactId,
      kind: ann.kind,
      normalizedBounds: {
        x: Number(ann.x.toFixed(3)),
        y: Number(ann.y.toFixed(3)),
        width: Number((ann.width ?? 0.2).toFixed(3)),
        height: Number((ann.height ?? 0.2).toFixed(3)),
      },
      videoTimestampSec: ann.videoTimestampSec,
      instruction: ann.label || `Modify highlighted ${ann.kind} region`,
    });
  };

  return (
    <div
      ref={overlayRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className={`absolute inset-0 z-10 ${active ? 'cursor-crosshair pointer-events-auto' : 'pointer-events-none'}`}
    >
      {/* Annotation SVG layer */}
      <svg className="h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <marker id="jl-arrow" markerWidth="4" markerHeight="4" refX="3" refY="2" orient="auto">
            <path d="M0,0 L4,2 L0,4 Z" fill={color} />
          </marker>
        </defs>

        {annotations.map((ann) => {
          if (ann.kind === 'freehand' && ann.points && ann.points.length > 1) {
            const d = ann.points
              .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${(p.x * 100).toFixed(2)} ${(p.y * 100).toFixed(2)}`)
              .join(' ');
            return <path key={ann.id} d={d} fill="none" stroke={ann.color} strokeWidth="0.9" strokeLinecap="round" />;
          }
          if (ann.kind === 'arrow' && typeof ann.x2 === 'number' && typeof ann.y2 === 'number') {
            return (
              <line
                key={ann.id}
                x1={ann.x * 100}
                y1={ann.y * 100}
                x2={ann.x2 * 100}
                y2={ann.y2 * 100}
                stroke={ann.color}
                strokeWidth="0.9"
                markerEnd="url(#jl-arrow)"
              />
            );
          }
          if (ann.kind === 'highlight' || ann.kind === 'box' || ann.kind === 'region') {
            return (
              <rect
                key={ann.id}
                x={ann.x * 100}
                y={ann.y * 100}
                width={(ann.width || 0.1) * 100}
                height={(ann.height || 0.1) * 100}
                fill={ann.kind === 'highlight' ? ann.color : 'transparent'}
                fillOpacity={ann.kind === 'highlight' ? 0.22 : 0}
                stroke={ann.color}
                strokeWidth="0.7"
                strokeDasharray={ann.kind === 'region' ? '2 1' : undefined}
              />
            );
          }
          return null;
        })}

        {/* Live drawing preview */}
        {drawing && tool === 'freehand' && drawing.points.length > 1 && (
          <path
            d={drawing.points
              .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${(p.x * 100).toFixed(2)} ${(p.y * 100).toFixed(2)}`)
              .join(' ')}
            fill="none"
            stroke={color}
            strokeWidth="0.9"
          />
        )}
        {drawing && tool === 'arrow' && (
          <line
            x1={drawing.startX * 100}
            y1={drawing.startY * 100}
            x2={drawing.currX * 100}
            y2={drawing.currY * 100}
            stroke={color}
            strokeWidth="0.9"
            markerEnd="url(#jl-arrow)"
          />
        )}
        {drawing && (tool === 'box' || tool === 'highlight' || tool === 'region') && (
          <rect
            x={Math.min(drawing.startX, drawing.currX) * 100}
            y={Math.min(drawing.startY, drawing.currY) * 100}
            width={Math.abs(drawing.currX - drawing.startX) * 100}
            height={Math.abs(drawing.currY - drawing.startY) * 100}
            fill={color}
            fillOpacity={0.14}
            stroke={color}
            strokeWidth="0.7"
          />
        )}
      </svg>

      {/* Text / label callouts + quick AI dispatch action */}
      {annotations.map((ann) => (
        <div
          key={`${ann.id}-tag`}
          style={{ left: `${ann.x * 100}%`, top: `${ann.y * 100}%` }}
          className="pointer-events-auto absolute -translate-y-full pb-1 flex items-center gap-1"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {ann.label && (
            <span className="rounded bg-[#141715] px-1.5 py-0.5 text-[10px] text-white shadow-sm">
              {ann.label}
              {typeof ann.videoTimestampSec === 'number' ? ` @ ${ann.videoTimestampSec.toFixed(1)}s` : ''}
            </span>
          )}
          {active && (
            <>
              <button
                type="button"
                onClick={() => emitToAssistant(ann)}
                title="Send marked region to AI assistant"
                className="rounded bg-[#2E6F4E] p-0.5 text-white hover:bg-[#24593E]"
              >
                <Send className="w-2.5 h-2.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteAnnotation(ann.id)}
                title="Delete annotation"
                className="rounded bg-black/75 p-0.5 text-white hover:bg-red-600"
              >
                <Trash2 className="w-2.5 h-2.5" />
              </button>
            </>
          )}
        </div>
      ))}

      {/* Inline text annotation input */}
      {active && textDraft && (
        <div
          style={{ left: `${textDraft.x * 100}%`, top: `${textDraft.y * 100}%` }}
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute z-30 flex items-center gap-1 rounded border border-black/15 dark:border-white/15 bg-white dark:bg-[#181C1A] p-1 shadow"
        >
          <input
            autoFocus
            value={textDraft.value}
            onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && textDraft.value.trim()) {
                onAddAnnotation({
                  id: `ann-${Date.now()}`,
                  nodeId,
                  kind: 'text',
                  color,
                  x: textDraft.x,
                  y: textDraft.y,
                  width: 0.25,
                  height: 0.1,
                  label: textDraft.value.trim(),
                  videoTimestampSec,
                  createdAt: new Date().toISOString(),
                });
                setTextDraft(null);
              }
              if (e.key === 'Escape') setTextDraft(null);
            }}
            placeholder="Annotation note..."
            className="w-36 bg-transparent px-1 text-[11px] text-[#141715] dark:text-neutral-100 placeholder:text-neutral-400 outline-none"
          />
        </div>
      )}

      {/* Floating Annotation Palette when Annotate mode is active */}
      {active && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute bottom-2 left-2 flex items-center gap-1 rounded-md border border-black/15 dark:border-white/15 bg-white/95 dark:bg-[#181C1A]/95 p-1 text-[#141715] dark:text-neutral-100 shadow-sm"
        >
          {(
            [
              { id: 'box', icon: Square, label: 'Box' },
              { id: 'highlight', icon: Highlighter, label: 'Highlight' },
              { id: 'arrow', icon: ArrowUpRight, label: 'Arrow' },
              { id: 'freehand', icon: PenTool, label: 'Draw' },
              { id: 'text', icon: Type, label: 'Label' },
            ] as Array<{ id: AnnotationTool; icon: any; label: string }>
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTool(t.id)}
                title={t.label}
                className={`rounded p-1 ${tool === t.id ? 'bg-[#141715] dark:bg-[#2E6F4E] text-white' : 'hover:bg-black/5 dark:hover:bg-white/10'}`}
              >
                <Icon className="w-3 h-3" />
              </button>
            );
          })}
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
            title="Annotation color"
          />
        </div>
      )}
    </div>
  );
};
