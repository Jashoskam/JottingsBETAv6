import React, { useMemo, useState } from 'react';
import { motion, MotionConfig } from 'motion/react';
import { Cpu, Plus, RotateCcw, Zap, Link2, Trash2 } from 'lucide-react';
import { ContentBlock } from '../types';

export type GateKind = 'INPUT' | 'AND' | 'OR' | 'NOT' | 'XOR' | 'NAND' | 'OUTPUT';

export interface CircuitGateNode {
  id: string;
  type: GateKind;
  label?: string;
  state?: boolean;
  x: number;
  y: number;
}

export interface CircuitWire {
  id: string;
  fromId: string;
  toId: string;
  fromPin?: string;
  toPin?: string;
}

export interface CircuitDataState {
  gates: CircuitGateNode[];
  connections: CircuitWire[];
}

interface CircuitSimulatorBlockProps {
  block: ContentBlock;
  readOnly?: boolean;
  onUpdateBlock?: (updates: Partial<ContentBlock>) => void;
}

export const CIRCUIT_PRESETS: Record<string, { label: string; data: CircuitDataState }> = {
  halfAdder: {
    label: 'Half Adder',
    data: {
      gates: [
        { id: 'in-a', type: 'INPUT', label: 'A', state: true, x: 70, y: 76 },
        { id: 'in-b', type: 'INPUT', label: 'B', state: true, x: 70, y: 184 },
        { id: 'g-xor', type: 'XOR', label: 'XOR', x: 255, y: 76 },
        { id: 'g-and', type: 'AND', label: 'AND', x: 255, y: 184 },
        { id: 'out-sum', type: 'OUTPUT', label: 'SUM', x: 450, y: 76 },
        { id: 'out-carry', type: 'OUTPUT', label: 'CARRY', x: 450, y: 184 },
      ],
      connections: [
        { id: 'w1', fromId: 'in-a', toId: 'g-xor' },
        { id: 'w2', fromId: 'in-b', toId: 'g-xor' },
        { id: 'w3', fromId: 'in-a', toId: 'g-and' },
        { id: 'w4', fromId: 'in-b', toId: 'g-and' },
        { id: 'w5', fromId: 'g-xor', toId: 'out-sum' },
        { id: 'w6', fromId: 'g-and', toId: 'out-carry' },
      ],
    },
  },
  mux21: {
    label: '2:1 MUX',
    data: {
      gates: [
        { id: 'in-d0', type: 'INPUT', label: 'D0', state: false, x: 64, y: 52 },
        { id: 'in-s', type: 'INPUT', label: 'SEL', state: true, x: 64, y: 132 },
        { id: 'in-d1', type: 'INPUT', label: 'D1', state: true, x: 64, y: 212 },
        { id: 'g-not', type: 'NOT', label: 'INV', x: 185, y: 112 },
        { id: 'g-and0', type: 'AND', label: 'AND0', x: 300, y: 68 },
        { id: 'g-and1', type: 'AND', label: 'AND1', x: 300, y: 188 },
        { id: 'g-or', type: 'OR', label: 'MUX', x: 410, y: 130 },
        { id: 'out-y', type: 'OUTPUT', label: 'Y', x: 520, y: 130 },
      ],
      connections: [
        { id: 'm1', fromId: 'in-s', toId: 'g-not' },
        { id: 'm2', fromId: 'in-d0', toId: 'g-and0' },
        { id: 'm3', fromId: 'g-not', toId: 'g-and0' },
        { id: 'm4', fromId: 'in-s', toId: 'g-and1' },
        { id: 'm5', fromId: 'in-d1', toId: 'g-and1' },
        { id: 'm6', fromId: 'g-and0', toId: 'g-or' },
        { id: 'm7', fromId: 'g-and1', toId: 'g-or' },
        { id: 'm8', fromId: 'g-or', toId: 'out-y' },
      ],
    },
  },
  srLatch: {
    label: 'NAND SR Latch',
    data: {
      gates: [
        { id: 'in-sbar', type: 'INPUT', label: 'S_n', state: false, x: 75, y: 76 },
        { id: 'in-rbar', type: 'INPUT', label: 'R_n', state: true, x: 75, y: 184 },
        { id: 'g-n1', type: 'NAND', label: 'NAND1', x: 255, y: 76 },
        { id: 'g-n2', type: 'NAND', label: 'NAND2', x: 255, y: 184 },
        { id: 'out-q', type: 'OUTPUT', label: 'Q', x: 445, y: 76 },
        { id: 'out-qb', type: 'OUTPUT', label: 'Q_n', x: 445, y: 184 },
      ],
      connections: [
        { id: 'sr1', fromId: 'in-sbar', toId: 'g-n1' },
        { id: 'sr2', fromId: 'g-n2', toId: 'g-n1' },
        { id: 'sr3', fromId: 'in-rbar', toId: 'g-n2' },
        { id: 'sr4', fromId: 'g-n1', toId: 'g-n2' },
        { id: 'sr5', fromId: 'g-n1', toId: 'out-q' },
        { id: 'sr6', fromId: 'g-n2', toId: 'out-qb' },
      ],
    },
  },
};

export function evaluateCircuitStates(circuit: CircuitDataState): Record<string, boolean> {
  const values: Record<string, boolean> = {};
  for (const g of circuit.gates) {
    values[g.id] = Boolean(g.state);
  }

  for (let pass = 0; pass < 16; pass++) {
    let changed = false;
    for (const gate of circuit.gates) {
      if (gate.type === 'INPUT') {
        const nextVal = Boolean(gate.state);
        if (values[gate.id] !== nextVal) {
          values[gate.id] = nextVal;
          changed = true;
        }
        continue;
      }

      const incoming = circuit.connections
        .filter((w) => w.toId === gate.id)
        .map((w) => Boolean(values[w.fromId]));

      let result = false;
      if (gate.type === 'OUTPUT') {
        result = incoming.some(Boolean);
      } else if (gate.type === 'NOT') {
        result = incoming.length > 0 ? !incoming[0] : true;
      } else if (gate.type === 'AND') {
        result = incoming.length > 0 && incoming.every(Boolean);
      } else if (gate.type === 'NAND') {
        result = !(incoming.length > 0 && incoming.every(Boolean));
      } else if (gate.type === 'OR') {
        result = incoming.some(Boolean);
      } else if (gate.type === 'XOR') {
        result = incoming.filter(Boolean).length % 2 === 1;
      }

      if (values[gate.id] !== result) {
        values[gate.id] = result;
        changed = true;
      }
    }
    if (!changed) break;
  }

  return values;
}

export const CircuitSimulatorBlock: React.FC<CircuitSimulatorBlockProps> = ({
  block,
  readOnly = false,
  onUpdateBlock,
}) => {
  const circuit: CircuitDataState = useMemo(() => {
    if (block.circuitData?.gates && block.circuitData.gates.length > 0) {
      return block.circuitData;
    }
    return CIRCUIT_PRESETS.halfAdder.data;
  }, [block.circuitData]);

  const [wireSourceId, setWireSourceId] = useState<string | null>(null);
  const [draggingGateId, setDraggingGateId] = useState<string | null>(null);

  const signalStates = useMemo(() => evaluateCircuitStates(circuit), [circuit]);
  const gateMap = useMemo(() => {
    const map = new Map<string, CircuitGateNode>();
    circuit.gates.forEach((g) => map.set(g.id, g));
    return map;
  }, [circuit.gates]);

  const commitCircuit = (next: CircuitDataState) => {
    onUpdateBlock?.({ circuitData: next });
  };

  const handleToggleInput = (gateId: string) => {
    const nextGates = circuit.gates.map((g) =>
      g.id === gateId && g.type === 'INPUT' ? { ...g, state: !g.state } : g
    );
    commitCircuit({ ...circuit, gates: nextGates });
  };

  const handleAddGate = (type: GateKind) => {
    if (readOnly) return;
    const count = circuit.gates.filter((g) => g.type === type).length + 1;
    const newGate: CircuitGateNode = {
      id: `g-${type.toLowerCase()}-${Date.now().toString(36)}`,
      type,
      label: type === 'INPUT' ? `IN${count}` : type === 'OUTPUT' ? `OUT${count}` : `${type}${count}`,
      state: type === 'INPUT' ? false : undefined,
      x: 160 + ((circuit.gates.length * 42) % 240),
      y: 70 + ((circuit.gates.length * 48) % 150),
    };
    commitCircuit({ ...circuit, gates: [...circuit.gates, newGate] });
  };

  const handleRemoveGate = (gateId: string) => {
    if (readOnly) return;
    commitCircuit({
      gates: circuit.gates.filter((g) => g.id !== gateId),
      connections: circuit.connections.filter((c) => c.fromId !== gateId && c.toId !== gateId),
    });
    if (wireSourceId === gateId) setWireSourceId(null);
  };

  const handleGatePortClick = (gateId: string) => {
    if (readOnly) return;
    if (!wireSourceId) {
      setWireSourceId(gateId);
      return;
    }
    if (wireSourceId === gateId) {
      setWireSourceId(null);
      return;
    }
    const exists = circuit.connections.some((c) => c.fromId === wireSourceId && c.toId === gateId);
    if (!exists) {
      commitCircuit({
        ...circuit,
        connections: [
          ...circuit.connections,
          { id: `w-${Date.now()}`, fromId: wireSourceId, toId: gateId },
        ],
      });
    }
    setWireSourceId(null);
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (readOnly || !draggingGateId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = 600 / rect.width;
    const scaleY = 260 / rect.height;
    const nextX = Math.max(46, Math.min(554, Math.round((e.clientX - rect.left) * scaleX)));
    const nextY = Math.max(36, Math.min(224, Math.round((e.clientY - rect.top) * scaleY)));
    commitCircuit({
      ...circuit,
      gates: circuit.gates.map((g) => (g.id === draggingGateId ? { ...g, x: nextX, y: nextY } : g)),
    });
  };

  const inputs = circuit.gates.filter((g) => g.type === 'INPUT');
  const outputs = circuit.gates.filter((g) => g.type === 'OUTPUT');

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="w-full rounded-2xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0b0d13] shadow-sm overflow-hidden select-none"
      >
        {/* Header Toolbar */}
        <div className="px-4 py-2.5 border-b border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-300 shrink-0">
              <Cpu className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                <span>Interactive Circuit Simulator</span>
                <span aria-hidden="true" className="text-slate-400 dark:text-neutral-600">·</span>
                <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                  {circuit.gates.length} gates / {circuit.connections.length} wires
                </span>
              </div>
            </div>
          </div>

          {!readOnly && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {Object.entries(CIRCUIT_PRESETS).map(([key, preset]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setWireSourceId(null);
                    commitCircuit(preset.data);
                  }}
                  className="px-2 py-1 rounded-md text-[11px] font-medium bg-white dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] border border-slate-200 dark:border-white/[0.09] text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {preset.label}
                </button>
              ))}

              <select
                aria-label="Add logic gate"
                defaultValue=""
                onChange={(e) => {
                  const val = e.target.value as GateKind | '';
                  if (val) handleAddGate(val);
                  e.target.value = '';
                }}
                className="px-2 py-1 rounded-md text-[11px] font-medium bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer focus:outline-none"
              >
                <option value="" disabled>
                  + Gate
                </option>
                <option value="INPUT">INPUT Toggle</option>
                <option value="AND">AND Gate</option>
                <option value="OR">OR Gate</option>
                <option value="NOT">NOT Inverter</option>
                <option value="XOR">XOR Gate</option>
                <option value="NAND">NAND Gate</option>
                <option value="OUTPUT">OUTPUT Probe</option>
              </select>

              <button
                type="button"
                onClick={() => commitCircuit(CIRCUIT_PRESETS.halfAdder.data)}
                title="Reset schematic"
                className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.09] text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Interactive Schematic SVG Canvas */}
        <div className="relative bg-slate-950/95 dark:bg-[#07080d] border-b border-slate-200 dark:border-white/[0.06]">
          {wireSourceId && (
            <div className="absolute top-2.5 left-3 z-10 px-2.5 py-1 rounded-md bg-indigo-600/90 text-white text-[11px] font-medium flex items-center gap-1.5 shadow-lg">
              <Link2 className="w-3 h-3" />
              <span>Click destination gate link port to complete wire</span>
            </div>
          )}

          <svg
            viewBox="0 0 600 260"
            className="w-full h-[250px] sm:h-[270px] touch-none"
            onPointerMove={handleSvgPointerMove}
            onPointerUp={() => setDraggingGateId(null)}
            onPointerLeave={() => setDraggingGateId(null)}
          >
            <defs>
              <pattern id="circuit-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <circle cx="1" cy="1" r="0.8" fill="rgba(148, 163, 184, 0.16)" />
              </pattern>
            </defs>
            <rect width="600" height="260" fill="url(#circuit-grid)" />

            {/* Wires with animated current flow on HIGH */}
            {circuit.connections.map((wire) => {
              const from = gateMap.get(wire.fromId);
              const to = gateMap.get(wire.toId);
              if (!from || !to) return null;

              const x1 = from.x + 34;
              const y1 = from.y;
              const x2 = to.x - 34;
              const y2 = to.y;
              const cx = Math.abs(x2 - x1) * 0.48;
              const pathD = `M ${x1} ${y1} C ${x1 + cx} ${y1}, ${x2 - cx} ${y2}, ${x2} ${y2}`;
              const isHigh = Boolean(signalStates[from.id]);

              return (
                <g
                  key={wire.id}
                  onClick={() => {
                    if (readOnly) return;
                    commitCircuit({
                      ...circuit,
                      connections: circuit.connections.filter((c) => c.id !== wire.id),
                    });
                  }}
                  className={readOnly ? '' : 'cursor-pointer group'}
                >
                  <path d={pathD} fill="none" stroke="transparent" strokeWidth={12} />
                  <path
                    d={pathD}
                    fill="none"
                    stroke={isHigh ? '#10b981' : '#334155'}
                    strokeWidth={isHigh ? 2.8 : 2}
                    strokeLinecap="round"
                  />
                  {isHigh && (
                    <motion.path
                      d={pathD}
                      fill="none"
                      stroke="#6ee7b7"
                      strokeWidth={2.5}
                      strokeDasharray="6 10"
                      animate={{ strokeDashoffset: [32, 0] }}
                      transition={{ duration: 0.9, repeat: Infinity, ease: 'linear' }}
                    />
                  )}
                </g>
              );
            })}

            {/* Gate & I/O Nodes */}
            {circuit.gates.map((gate) => {
              const active = Boolean(signalStates[gate.id]);
              const isInput = gate.type === 'INPUT';
              const isOutput = gate.type === 'OUTPUT';
              const isWiringSource = wireSourceId === gate.id;

              return (
                <g
                  key={gate.id}
                  transform={`translate(${gate.x}, ${gate.y})`}
                  onPointerDown={(e) => {
                    if (readOnly) return;
                    if ((e.target as HTMLElement).dataset.role === 'port') return;
                    setDraggingGateId(gate.id);
                  }}
                  className="cursor-grab active:cursor-grabbing"
                >
                  <rect
                    x={-34}
                    y={-21}
                    width={68}
                    height={42}
                    rx={10}
                    fill={active ? 'rgba(16, 185, 129, 0.16)' : '#111827'}
                    stroke={
                      isWiringSource
                        ? '#818cf8'
                        : active
                        ? '#10b981'
                        : isOutput
                        ? '#38bdf8'
                        : '#334155'
                    }
                    strokeWidth={isWiringSource || active ? 2 : 1.4}
                  />

                  <text
                    x={0}
                    y={-3}
                    textAnchor="middle"
                    className="fill-neutral-100 text-[10px] font-bold font-mono pointer-events-none"
                  >
                    {gate.label || gate.type}
                  </text>

                  <text
                    x={0}
                    y={12}
                    textAnchor="middle"
                    className={`text-[9px] font-mono pointer-events-none ${
                      active ? 'fill-emerald-400 font-bold' : 'fill-slate-400'
                    }`}
                  >
                    {isInput ? (active ? '1 · CLICK' : '0 · CLICK') : `${gate.type} (${active ? '1' : '0'})`}
                  </text>

                  {isInput && (
                    <rect
                      x={-34}
                      y={-21}
                      width={68}
                      height={42}
                      rx={10}
                      fill="transparent"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleInput(gate.id);
                      }}
                      className="cursor-pointer"
                    />
                  )}

                  {/* Wiring port circle */}
                  {!readOnly && (
                    <circle
                      data-role="port"
                      cx={34}
                      cy={0}
                      r={5.5}
                      fill={isWiringSource ? '#818cf8' : active ? '#10b981' : '#64748b'}
                      stroke="#0f172a"
                      strokeWidth={1.5}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleGatePortClick(gate.id);
                      }}
                      className="cursor-crosshair"
                    />
                  )}

                  {!readOnly && (
                    <g
                      transform="translate(27, -20)"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveGate(gate.id);
                      }}
                      className="cursor-pointer opacity-70 hover:opacity-100"
                    >
                      <circle r={6.5} fill="#1e293b" stroke="#475569" strokeWidth={1} />
                      <text x={0} y={3} textAnchor="middle" className="fill-rose-400 text-[9px] font-bold">
                        ×
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Live I/O Truth Readout Bar */}
        <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-neutral-400">
              Inputs:
            </span>
            {inputs.map((inp) => {
              const high = Boolean(signalStates[inp.id]);
              return (
                <button
                  key={inp.id}
                  type="button"
                  onClick={() => handleToggleInput(inp.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono text-[11px] font-semibold border transition-all cursor-pointer ${
                    high
                      ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-100 dark:bg-white/[0.04] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-neutral-400'
                  }`}
                >
                  <Zap className="w-3 h-3" />
                  <span>{inp.label || 'IN'} = {high ? '1' : '0'}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-neutral-400">
              Outputs:
            </span>
            {outputs.map((out) => {
              const high = Boolean(signalStates[out.id]);
              return (
                <span
                  key={out.id}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono text-[11px] font-semibold border ${
                    high
                      ? 'bg-sky-50 dark:bg-sky-500/15 border-sky-300 dark:border-sky-500/40 text-sky-700 dark:text-sky-300'
                      : 'bg-slate-100 dark:bg-white/[0.04] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-neutral-400'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${high ? 'bg-sky-400 animate-pulse' : 'bg-slate-400'}`} />
                  <span>{out.label || 'OUT'} = {high ? '1' : '0'}</span>
                </span>
              );
            })}
          </div>
        </div>
      </motion.div>
    </MotionConfig>
  );
};
