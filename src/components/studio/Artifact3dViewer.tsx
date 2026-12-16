import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Box, Grid, Pause, Play, RotateCcw } from 'lucide-react';

interface Artifact3dViewerProps {
  title: string;
  modelUrl?: string;
  specJson?: string;
  height?: number;
}

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|Software|Microsoft Basic/i.test(renderer);
  } catch {
    return true;
  }
}

export const Artifact3dViewer: React.FC<Artifact3dViewerProps> = ({
  title,
  modelUrl,
  specJson,
  height = 280,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [wireframe, setWireframe] = useState(false);
  const [autoSpin, setAutoSpin] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string>('Initializing WebGL viewport...');
  const resetTriggerRef = useRef<() => void>(() => {});
  const autoSpinRef = useRef(autoSpin);
  const wireframeRef = useRef(wireframe);

  useEffect(() => {
    autoSpinRef.current = autoSpin;
  }, [autoSpin]);

  useEffect(() => {
    wireframeRef.current = wireframe;
  }, [wireframe]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSwGl = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSwGl,
      powerPreference: 'high-performance',
      alpha: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSwGl ? 1.5 : 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setSize(container.clientWidth || 360, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#131614');

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(42, (container.clientWidth || 360) / height, 0.1, 100);
    camera.position.set(3.2, 2.3, 3.8);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0.65, 0);
    controls.update();

    const grid = new THREE.GridHelper(8, 16, 0x2f3832, 0x1e2420);
    scene.add(grid);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
    keyLight.position.set(4, 6, 4);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8bb89d, 1.1);
    rimLight.position.set(-4, 3, -3);
    scene.add(rimLight);

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);

    const buildFallbackSpecPreview = () => {
      // Honest geometric proxy when viewing a JSON scene spec prior to local Blender GLB export
      let primaryColor = '#3A453E';
      try {
        const parsed = specJson ? JSON.parse(specJson) : null;
        if (parsed?.materials?.[0]?.baseColor) primaryColor = String(parsed.materials[0].baseColor);
      } catch {}

      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(primaryColor),
        metalness: 0.72,
        roughness: 0.28,
        wireframe: wireframeRef.current,
      });
      const baseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.14, 36), mat);
      baseMesh.position.y = 0.07;
      const bodyMesh = new THREE.Mesh(new THREE.TorusKnotGeometry(0.52, 0.16, 96, 18), mat);
      bodyMesh.position.y = 0.95;
      modelGroup.add(baseMesh, bodyMesh);
      setStatusNote('Procedural scene-spec preview · Run Blender via Bridge for full .glb');
    };

    const fitCameraToGroup = () => {
      const box = new THREE.Box3().setFromObject(modelGroup);
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 0.8);
      controls.target.copy(center);
      camera.position.copy(center).add(new THREE.Vector3(maxDim * 1.45, maxDim * 1.05, maxDim * 1.65));
      controls.update();
    };

    resetTriggerRef.current = fitCameraToGroup;

    if (modelUrl && (modelUrl.startsWith('data:model/') || modelUrl.endsWith('.glb') || modelUrl.endsWith('.gltf'))) {
      setStatusNote('Loading GLB mesh...');
      const loader = new GLTFLoader();
      loader.load(
        modelUrl,
        (gltf) => {
          modelGroup.clear();
          modelGroup.add(gltf.scene);
          fitCameraToGroup();
          setStatusNote('Interactive GLB Mesh');
          requestRender();
        },
        undefined,
        (err) => {
          setLoadError(err instanceof Error ? err.message : 'Unable to parse GLB mesh.');
          buildFallbackSpecPreview();
          fitCameraToGroup();
          requestRender();
        }
      );
    } else {
      buildFallbackSpecPreview();
      fitCameraToGroup();
    }

    let rafId = 0;
    let needsRender = true;
    const requestRender = () => {
      if (rafId) return;
      needsRender = true;
      rafId = requestAnimationFrame(tick);
    };

    const tick = () => {
      rafId = 0;
      let keepGoing = false;
      if (autoSpinRef.current) {
        modelGroup.rotation.y += 0.012;
        keepGoing = true;
      }
      modelGroup.traverse((obj: any) => {
        if (obj.isMesh && obj.material && 'wireframe' in obj.material) {
          if (obj.material.wireframe !== wireframeRef.current) {
            obj.material.wireframe = wireframeRef.current;
          }
        }
      });
      if (controls.update()) keepGoing = true;
      if (needsRender || keepGoing) {
        renderer.render(scene, camera);
        needsRender = false;
      }
      if (keepGoing) requestRender();
    };

    const onControlChange = () => requestRender();
    controls.addEventListener('change', onControlChange);
    requestRender();

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 360;
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.setSize(w, height);
      requestRender();
    });
    ro.observe(container);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      modelGroup.traverse((obj: any) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m: any) => m.dispose?.());
        }
      });
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [modelUrl, specJson, height]);

  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-black/10 bg-[#131614]" style={{ height }}>
      <div ref={containerRef} className="w-full h-full" />
      <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between text-[11px] text-neutral-300">
        <span className="inline-flex items-center gap-1.5 rounded bg-black/55 px-2 py-0.5 backdrop-blur-sm">
          <Box className="w-3 h-3 text-emerald-400" />
          <span className="font-medium truncate max-w-[180px]">{title}</span>
          <span className="text-neutral-400">· {loadError ? loadError : statusNote}</span>
        </span>
      </div>
      <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1 rounded-md border border-white/10 bg-black/65 p-1 backdrop-blur-sm">
        <button
          type="button"
          onClick={() => setAutoSpin((s) => !s)}
          title={autoSpin ? 'Pause turntable' : 'Spin turntable'}
          className="rounded px-1.5 py-1 text-[11px] text-neutral-200 hover:bg-white/10 inline-flex items-center gap-1"
        >
          {autoSpin ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
        </button>
        <button
          type="button"
          onClick={() => setWireframe((w) => !w)}
          title="Toggle wireframe"
          className={`rounded px-1.5 py-1 text-[11px] inline-flex items-center gap-1 ${
            wireframe ? 'bg-emerald-500/25 text-emerald-200' : 'text-neutral-200 hover:bg-white/10'
          }`}
        >
          <Grid className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={() => resetTriggerRef.current()}
          title="Reset camera"
          className="rounded px-1.5 py-1 text-[11px] text-neutral-200 hover:bg-white/10"
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};
