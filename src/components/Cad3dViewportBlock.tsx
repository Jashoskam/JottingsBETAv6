import React, { useEffect, useRef } from 'react';
import { motion, MotionConfig } from 'motion/react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Box, Grid, Pause, Play, RotateCcw } from 'lucide-react';
import { ContentBlock } from '../types';

type GeometryKind = 'gear' | 'bracket' | 'turbine' | 'cube' | 'cylinder' | 'sphere';

interface Cad3dViewportBlockProps {
  block: ContentBlock;
  readOnly?: boolean;
  onUpdateBlock?: (updates: Partial<ContentBlock>) => void;
}

const MODEL_PRESETS: Array<{ id: GeometryKind; label: string }> = [
  { id: 'gear', label: 'Spur Gear' },
  { id: 'bracket', label: 'L-Bracket' },
  { id: 'turbine', label: 'Turbine Rotor' },
  { id: 'cube', label: 'Precision Block' },
  { id: 'cylinder', label: 'Shaft Cylinder' },
  { id: 'sphere', label: 'Bearing Sphere' },
];

const CAD_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#e11d48', '#cbd5e1'];

function buildCadAssembly(kind: GeometryKind, colorHex: string, wireframe: boolean): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    metalness: 0.45,
    roughness: 0.32,
    wireframe,
  });

  if (kind === 'gear') {
    const outerRadius = 1.45;
    const innerRadius = 1.15;
    const toothCount = 14;
    const shape = new THREE.Shape();
    for (let i = 0; i < toothCount; i++) {
      const a0 = (i / toothCount) * Math.PI * 2;
      const a1 = ((i + 0.3) / toothCount) * Math.PI * 2;
      const a2 = ((i + 0.5) / toothCount) * Math.PI * 2;
      const a3 = ((i + 0.8) / toothCount) * Math.PI * 2;
      const p0x = Math.cos(a0) * innerRadius;
      const p0y = Math.sin(a0) * innerRadius;
      if (i === 0) shape.moveTo(p0x, p0y);
      else shape.lineTo(p0x, p0y);
      shape.lineTo(Math.cos(a1) * outerRadius, Math.sin(a1) * outerRadius);
      shape.lineTo(Math.cos(a2) * outerRadius, Math.sin(a2) * outerRadius);
      shape.lineTo(Math.cos(a3) * innerRadius, Math.sin(a3) * innerRadius);
    }
    shape.closePath();

    const boreHole = new THREE.Path();
    boreHole.absarc(0, 0, 0.42, 0, Math.PI * 2, true);
    shape.holes.push(boreHole);

    const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.45,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    extrudeGeo.center();
    const gearMesh = new THREE.Mesh(extrudeGeo, mat);
    gearMesh.rotation.x = Math.PI * 0.14;
    group.add(gearMesh);

    const hubGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.72, 24);
    const hubMesh = new THREE.Mesh(hubGeo, mat);
    hubMesh.rotation.x = Math.PI / 2 + Math.PI * 0.14;
    group.add(hubMesh);
  } else if (kind === 'bracket') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.35, 1.4), mat);
    base.position.set(0, -0.75, 0);
    group.add(base);

    const upright = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.85, 1.4), mat);
    upright.position.set(-1.02, 0.15, 0);
    group.add(upright);

    const rib = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 0.25), mat);
    rib.position.set(-0.35, -0.15, 0);
    rib.rotation.z = -Math.PI / 4;
    group.add(rib);

    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.55, 24), mat);
    boss.position.set(0.65, -0.5, 0);
    group.add(boss);
  } else if (kind === 'turbine') {
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.75, 28), mat);
    hub.rotation.x = Math.PI / 2;
    group.add(hub);

    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.65, 28), mat);
    cone.rotation.x = Math.PI / 2;
    cone.position.z = 0.65;
    group.add(cone);

    const bladeGeo = new THREE.BoxGeometry(0.26, 1.35, 0.08);
    const blades = 9;
    for (let i = 0; i < blades; i++) {
      const pivot = new THREE.Group();
      pivot.rotation.z = (i / blades) * Math.PI * 2;
      const blade = new THREE.Mesh(bladeGeo, mat);
      blade.position.y = 0.95;
      blade.rotation.y = 0.38;
      pivot.add(blade);
      group.add(pivot);
    }
  } else if (kind === 'cylinder') {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 2.0, 36), mat);
    cyl.rotation.z = Math.PI / 6;
    group.add(cyl);
  } else if (kind === 'sphere') {
    const sph = new THREE.Mesh(new THREE.SphereGeometry(1.2, 32, 24), mat);
    group.add(sph);
  } else {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.65, 1.65), mat);
    group.add(box);
  }

  return group;
}

export const Cad3dViewportBlock: React.FC<Cad3dViewportBlockProps> = ({
  block,
  readOnly = false,
  onUpdateBlock,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  const cad = block.cadModelData || {};
  const geometryType: GeometryKind = (cad.geometryType as GeometryKind) || 'gear';
  const color = cad.color || '#6366f1';
  const wireframe = Boolean(cad.wireframe);
  const autoRotate = cad.autoRotate !== false;
  const showGrid = cad.showGrid !== false;

  const autoRotateRef = useRef(autoRotate);
  useEffect(() => {
    autoRotateRef.current = autoRotate;
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(240, container.clientWidth);
    const height = 270;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(3.2, 2.35, 3.8);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight(0xffffff, 0.85);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x818cf8, 0.7);
    rimLight.position.set(-4, -2, -4);
    scene.add(rimLight);

    if (showGrid) {
      const grid = new THREE.GridHelper(8, 16, 0x475569, 0x1e293b);
      grid.position.y = -1.35;
      scene.add(grid);
    }

    const assembly = buildCadAssembly(geometryType, color, wireframe);
    scene.add(assembly);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 1.8;
    controls.minDistance = 2.0;
    controls.maxDistance = 10;
    controlsRef.current = controls;

    let rafId = 0;
    const renderLoop = () => {
      controls.update();
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(renderLoop);
    };
    renderLoop();

    let resizeRafId = 0;
    const ro = new ResizeObserver((entries) => {
      const nextW = Math.max(200, Math.round(entries[0]?.contentRect.width || width));
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      resizeRafId = requestAnimationFrame(() => {
        resizeRafId = 0;
        camera.aspect = nextW / height;
        camera.updateProjectionMatrix();
        renderer.setSize(nextW, height);
      });
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      ro.disconnect();
      controls.dispose();
      assembly.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material?.dispose();
          }
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      controlsRef.current = null;
      cameraRef.current = null;
    };
  }, [geometryType, color, wireframe, showGrid]);

  const updateCad = (patch: Partial<NonNullable<ContentBlock['cadModelData']>>) => {
    onUpdateBlock?.({
      cadModelData: {
        modelType: 'procedural',
        geometryType,
        color,
        wireframe,
        autoRotate,
        showGrid,
        ...patch,
      },
    });
  };

  const resetCamera = () => {
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(3.2, 2.35, 3.8);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="w-full rounded-2xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0b0d13] shadow-sm overflow-hidden"
      >
        <div className="px-4 py-2.5 border-b border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center text-indigo-600 dark:text-indigo-300 shrink-0">
              <Box className="w-4 h-4" />
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
              <span>3D CAD Model Viewport</span>
              <span aria-hidden="true" className="text-slate-400 dark:text-neutral-600">·</span>
              <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 capitalize">
                {geometryType}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {!readOnly && (
              <select
                aria-label="Select 3D CAD geometry"
                value={geometryType}
                onChange={(e) => updateCad({ geometryType: e.target.value as GeometryKind })}
                className="px-2 py-1 rounded-md text-[11px] font-medium bg-white dark:bg-neutral-900 border border-slate-200 dark:border-white/[0.1] text-slate-800 dark:text-neutral-200 cursor-pointer focus:outline-none"
              >
                {MODEL_PRESETS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            )}

            {!readOnly && (
              <button
                type="button"
                onClick={() => updateCad({ wireframe: !wireframe })}
                className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  wireframe
                    ? 'bg-indigo-600 border-indigo-500 text-white'
                    : 'bg-white dark:bg-white/[0.04] border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-neutral-300'
                }`}
              >
                Wireframe
              </button>
            )}

            {!readOnly && (
              <button
                type="button"
                onClick={() => updateCad({ showGrid: !showGrid })}
                title="Toggle Reference Grid"
                className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                  showGrid
                    ? 'bg-slate-200 dark:bg-white/[0.1] border-slate-300 dark:border-white/[0.15] text-slate-900 dark:text-white'
                    : 'bg-white dark:bg-white/[0.04] border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-neutral-400'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
              </button>
            )}

            {!readOnly && (
              <button
                type="button"
                onClick={() => updateCad({ autoRotate: !autoRotate })}
                title={autoRotate ? 'Pause Auto-Orbit' : 'Resume Auto-Orbit'}
                className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
              >
                {autoRotate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
            )}

            <button
              type="button"
              onClick={resetCamera}
              title="Reset Orbit Camera"
              className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* WebGL Canvas Host */}
        <div className="relative bg-gradient-to-b from-slate-950 to-[#07080d] h-[270px] w-full">
          <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
          <div className="pointer-events-none absolute bottom-2.5 left-3 text-[11px] font-mono text-slate-400/90">
            Drag to orbit · Scroll to zoom
          </div>
          {!readOnly && (
            <div className="absolute bottom-2.5 right-3 flex items-center gap-1.5 bg-black/50 backdrop-blur-sm border border-white/10 rounded-lg px-2 py-1">
              {CAD_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => updateCad({ color: c })}
                  aria-label={`Set CAD finish color ${c}`}
                  className={`w-3.5 h-3.5 rounded-full border transition-transform cursor-pointer hover:scale-125 ${
                    color === c ? 'border-white scale-115' : 'border-white/25'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          )}
        </div>
      </motion.div>
    </MotionConfig>
  );
};
