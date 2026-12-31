import { useEffect, useRef } from 'react';
import * as THREE from 'three';

interface AmbientGoldOrbs3DProps {
  className?: string;
}

export function AmbientGoldOrbs3D({ className = '' }: AmbientGoldOrbs3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    let renderer: THREE.WebGLRenderer;
    try {
      const probeCanvas = document.createElement('canvas');
      const probeGl = (probeCanvas.getContext('webgl2') ||
        probeCanvas.getContext('webgl')) as WebGLRenderingContext | null;
      if (!probeGl) return;
      const debugExt = probeGl.getExtension('WEBGL_debug_renderer_info');
      const gpuStr = debugExt ? String(probeGl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL)) : '';
      const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuStr);

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'low-power',
      });
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const width = Math.max(container.clientWidth, 120);
      const height = Math.max(container.clientHeight, 120);
      renderer.setSize(width, height, false);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 40);
      camera.position.z = 8;

      const light = new THREE.DirectionalLight('#FFE599', 2.2);
      light.position.set(3, 4, 5);
      scene.add(light);
      scene.add(new THREE.HemisphereLight('#FFF1C1', '#14110B', 0.8));

      const count = isSoftwareGl ? 18 : 34;
      const geo = new THREE.OctahedronGeometry(0.14, 0);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#D4AF37'),
        metalness: 0.88,
        roughness: 0.25,
        transparent: true,
        opacity: 0.42,
      });
      const mesh = new THREE.InstancedMesh(geo, mat, count);
      const dummy = new THREE.Object3D();

      const seeds = Array.from({ length: count }, (_, i) => ({
        x: (((i * 73) % 100) / 100 - 0.5) * 14,
        y: (((i * 41) % 100) / 100 - 0.5) * 8,
        z: (((i * 29) % 100) / 100 - 0.5) * 6 - 1.5,
        speed: 0.2 + ((i * 19) % 25) / 100,
        scale: 0.55 + ((i * 31) % 100) / 120,
      }));
      scene.add(mesh);

      const ro = new ResizeObserver(() => {
        const w = Math.max(container.clientWidth, 120);
        const h = Math.max(container.clientHeight, 120);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      });
      ro.observe(container);

      let disposed = false;
      let rafId = 0;
      let timerId: ReturnType<typeof setTimeout> | null = null;
      const start = performance.now();

      const tick = () => {
        if (disposed) return;
        const t = (performance.now() - start) * 0.001;
        for (let i = 0; i < count; i++) {
          const s = seeds[i];
          dummy.position.set(
            s.x + Math.sin(t * s.speed + i) * 0.35,
            s.y + Math.cos(t * s.speed * 0.8 + i) * 0.3,
            s.z
          );
          dummy.rotation.x = t * 0.35 + i;
          dummy.rotation.y = t * 0.28 + i;
          dummy.scale.setScalar(s.scale);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
        renderer.render(scene, camera);

        if (isSoftwareGl) {
          timerId = setTimeout(() => {
            if (!disposed) rafId = requestAnimationFrame(tick);
          }, 120);
        } else {
          rafId = requestAnimationFrame(tick);
        }
      };
      tick();

      return () => {
        disposed = true;
        if (rafId) cancelAnimationFrame(rafId);
        if (timerId) clearTimeout(timerId);
        ro.disconnect();
        geo.dispose();
        mat.dispose();
        renderer.dispose();
      };
    } catch {
      // Decorative background layer degrades silently
    }
  }, []);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    />
  );
}
