import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface GoldenPrism3DProps {
  className?: string;
  compact?: boolean;
}

const SATELLITE_COLORS = [
  '#10B981', // Happy
  '#E5C158', // Excited
  '#38BDF8', // Sad
  '#E11D48', // Angry
  '#F59E0B', // Fearful
  '#B8AE96', // Neutral
];

export function GoldenPrism3D({ className = '', compact = false }: GoldenPrism3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      const probeCanvas = document.createElement('canvas');
      const probeGl = (probeCanvas.getContext('webgl2') ||
        probeCanvas.getContext('webgl')) as WebGLRenderingContext | null;
      if (!probeGl) {
        setFallback(true);
        return;
      }
      const debugExt = probeGl.getExtension('WEBGL_debug_renderer_info');
      const gpuStr = debugExt ? String(probeGl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL)) : '';
      const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuStr);

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
      });
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.24;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.cursor = 'grab';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const width = Math.max(container.clientWidth, 120);
      const height = Math.max(container.clientHeight, 120);
      renderer.setSize(width, height, false);

      const scene = new THREE.Scene();

      // Studio environment reflections for crisp brushed-gold PBR realism
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;

      const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 60);
      camera.position.set(0, 0.35, compact ? 5.9 : 5.45);

      // Lighting: warm champagne key, subtle gold rim, hemisphere fill
      const hemi = new THREE.HemisphereLight('#FFF5D6', '#191611', 0.92);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight('#FFEAA8', 3.0);
      keyLight.position.set(4.5, 5.2, 5.5);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight('#E6C46A', 1.85);
      rimLight.position.set(-4.2, -2.5, -3.5);
      scene.add(rimLight);

      // Composite luxury sculpture group
      const sculpture = new THREE.Group();
      scene.add(sculpture);

      // Materials
      const brushedGoldMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#D4AF37'),
        metalness: 0.96,
        roughness: 0.18,
        clearcoat: 0.4,
        clearcoatRoughness: 0.16,
      });

      const champagneGoldMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#F5DC8E'),
        metalness: 0.92,
        roughness: 0.13,
        emissive: new THREE.Color('#5A4008'),
        emissiveIntensity: 0.28,
      });

      const obsidianCoreMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#13100B'),
        metalness: 0.38,
        roughness: 0.1,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
      });

      const wireMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#F0CE70'),
        wireframe: true,
        transparent: true,
        opacity: 0.4,
      });

      // 1. Inner chamfered obsidian prism core
      const coreGeo = new THREE.OctahedronGeometry(0.92, 0);
      const coreMesh = new THREE.Mesh(coreGeo, obsidianCoreMat);
      coreMesh.scale.set(0.92, 1.38, 0.92);
      sculpture.add(coreMesh);

      // 2. Crisp glowing golden wireframe shell around core
      const cageGeo = new THREE.OctahedronGeometry(1.08, 0);
      const cageMesh = new THREE.Mesh(cageGeo, wireMat);
      cageMesh.scale.set(0.96, 1.44, 0.96);
      sculpture.add(cageMesh);

      // 3. Equatorial brushed-gold belt facets (4 precision clasps)
      const claspGeo = new THREE.BoxGeometry(0.18, 0.14, 0.42);
      for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2;
        const clasp = new THREE.Mesh(claspGeo, champagneGoldMat);
        clasp.position.set(Math.cos(angle) * 1.15, 0, Math.sin(angle) * 1.15);
        clasp.rotation.y = -angle + Math.PI / 2;
        sculpture.add(clasp);
      }

      // 4. Outer tilted gimbal ring (thick gold torus)
      const ring1Geo = new THREE.TorusGeometry(1.56, 0.048, isSoftwareGl ? 12 : 20, isSoftwareGl ? 48 : 84);
      const ring1 = new THREE.Mesh(ring1Geo, brushedGoldMat);
      ring1.rotation.x = Math.PI * 0.36;
      ring1.rotation.y = Math.PI * 0.12;
      sculpture.add(ring1);

      // 5. Secondary counter-rotating champagne ring
      const ring2Geo = new THREE.TorusGeometry(1.88, 0.025, isSoftwareGl ? 10 : 16, isSoftwareGl ? 48 : 84);
      const ring2 = new THREE.Mesh(ring2Geo, champagneGoldMat);
      ring2.rotation.x = -Math.PI * 0.28;
      ring2.rotation.z = Math.PI * 0.18;
      sculpture.add(ring2);

      // 6. Equatorial thin horizon halo ring
      const ring3Geo = new THREE.TorusGeometry(2.14, 0.012, isSoftwareGl ? 8 : 12, isSoftwareGl ? 48 : 96);
      const ring3 = new THREE.Mesh(ring3Geo, brushedGoldMat);
      ring3.rotation.x = Math.PI * 0.5;
      sculpture.add(ring3);

      // 7. Apex & nadir golden finials
      const finialGeo = new THREE.OctahedronGeometry(0.16, 0);
      const topFinial = new THREE.Mesh(finialGeo, champagneGoldMat);
      topFinial.position.set(0, 1.72, 0);
      sculpture.add(topFinial);

      const bottomFinial = new THREE.Mesh(finialGeo, champagneGoldMat);
      bottomFinial.position.set(0, -1.72, 0);
      sculpture.add(bottomFinial);

      // 8. Six orbiting emotion satellite gems (Happy, Excited, Sad, Angry, Fearful, Neutral)
      const satGeo = new THREE.OctahedronGeometry(0.12, 0);
      const satMats: THREE.MeshPhysicalMaterial[] = [];
      const satMeshes: THREE.Mesh[] = [];
      for (let i = 0; i < SATELLITE_COLORS.length; i++) {
        const c = new THREE.Color(SATELLITE_COLORS[i]);
        const m = new THREE.MeshPhysicalMaterial({
          color: c,
          metalness: 0.5,
          roughness: 0.15,
          clearcoat: 1.0,
          emissive: c,
          emissiveIntensity: 0.32,
        });
        satMats.push(m);
        const mesh = new THREE.Mesh(satGeo, m);
        sculpture.add(mesh);
        satMeshes.push(mesh);
      }

      // 9. Instanced floating gold micro-octahedra halo
      const particleCount = isSoftwareGl ? 24 : 52;
      const pGeo = new THREE.OctahedronGeometry(0.044, 0);
      const pMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#F5DC8E'),
        metalness: 0.9,
        roughness: 0.2,
      });
      const particles = new THREE.InstancedMesh(pGeo, pMat, particleCount);
      const dummy = new THREE.Object3D();
      const radii: number[] = [];
      const angles: number[] = [];
      const heights: number[] = [];
      const speeds: number[] = [];
      for (let i = 0; i < particleCount; i++) {
        radii.push(1.72 + ((i * 37) % 100) / 72);
        angles.push((i / particleCount) * Math.PI * 2);
        heights.push((((i * 53) % 100) / 100 - 0.5) * 2.6);
        speeds.push(0.2 + ((i * 17) % 30) / 100);
        dummy.position.set(
          Math.cos(angles[i]) * radii[i],
          heights[i],
          Math.sin(angles[i]) * radii[i]
        );
        dummy.scale.setScalar(0.75 + ((i * 29) % 100) / 120);
        dummy.updateMatrix();
        particles.setMatrixAt(i, dummy.matrix);
      }
      particles.instanceMatrix.needsUpdate = true;
      sculpture.add(particles);

      // Interactive pointer parallax + drag-to-spin physics
      const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
      const drag = { active: false, lastX: 0, lastY: 0, rotY: 0, rotX: 0, velY: 0, velX: 0 };

      const onPointerDown = (ev: PointerEvent) => {
        drag.active = true;
        drag.lastX = ev.clientX;
        drag.lastY = ev.clientY;
        renderer.domElement.style.cursor = 'grabbing';
      };

      const onPointerUp = () => {
        drag.active = false;
        renderer.domElement.style.cursor = 'grab';
      };

      const onPointerMove = (ev: PointerEvent) => {
        const rect = container.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        pointer.tx = ((ev.clientX - rect.left) / rect.width - 0.5) * 0.9;
        pointer.ty = ((ev.clientY - rect.top) / rect.height - 0.5) * 0.6;

        if (drag.active) {
          const dx = ev.clientX - drag.lastX;
          const dy = ev.clientY - drag.lastY;
          drag.lastX = ev.clientX;
          drag.lastY = ev.clientY;
          drag.velY = dx * 0.008;
          drag.velX = dy * 0.006;
          drag.rotY += drag.velY;
          drag.rotX = Math.max(-0.9, Math.min(0.9, drag.rotX + drag.velX));
        }
      };

      const onPointerLeave = () => {
        pointer.tx = 0;
        pointer.ty = 0;
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      container.addEventListener('pointerleave', onPointerLeave);

      // Resize observer
      const resizeObserver = new ResizeObserver(() => {
        const w = Math.max(container.clientWidth, 120);
        const h = Math.max(container.clientHeight, 120);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      });
      resizeObserver.observe(container);

      // Animation loop with software WebGL fence pacing
      let rafId = 0;
      let timerId: ReturnType<typeof setTimeout> | null = null;
      let disposed = false;
      const startTime = performance.now();

      const afterDraw = (cb: () => void) => {
        if (!isSoftwareGl) {
          rafId = requestAnimationFrame(cb);
          return;
        }
        const gl2 = renderer.getContext() as WebGL2RenderingContext;
        if (gl2 && typeof gl2.fenceSync === 'function') {
          const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl2.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl2.deleteSync(sync);
              return;
            }
            const status = sync
              ? gl2.clientWaitSync(sync, 0, 0)
              : gl2.ALREADY_SIGNALED;
            if (status === gl2.TIMEOUT_EXPIRED) {
              timerId = setTimeout(poll, 16);
            } else {
              if (sync) gl2.deleteSync(sync);
              timerId = setTimeout(() => {
                if (!disposed) rafId = requestAnimationFrame(cb);
              }, 80);
            }
          };
          poll();
        } else {
          timerId = setTimeout(() => {
            if (!disposed) rafId = requestAnimationFrame(cb);
          }, 90);
        }
      };

      const renderFrame = () => {
        if (disposed) return;
        const elapsed = (performance.now() - startTime) * 0.001;

        pointer.x += (pointer.tx - pointer.x) * 0.06;
        pointer.y += (pointer.ty - pointer.y) * 0.06;

        if (!drag.active) {
          drag.velY *= 0.94;
          drag.velX *= 0.94;
          drag.rotY += drag.velY;
          drag.rotX = Math.max(-0.9, Math.min(0.9, drag.rotX + drag.velX));
        }

        sculpture.position.y = Math.sin(elapsed * 0.95) * 0.11;
        sculpture.rotation.y = elapsed * 0.28 + pointer.x * 0.65 + drag.rotY;
        sculpture.rotation.x = 0.14 + Math.sin(elapsed * 0.5) * 0.06 + pointer.y * 0.45 + drag.rotX;

        ring1.rotation.z = elapsed * 0.36;
        ring2.rotation.y = -elapsed * 0.28;
        ring3.rotation.z = elapsed * 0.16;
        cageMesh.rotation.y = -elapsed * 0.2;

        // Orbit the 6 emotion satellite gems along the equatorial horizon ring
        for (let i = 0; i < satMeshes.length; i++) {
          const a = (i / satMeshes.length) * Math.PI * 2 + elapsed * 0.42;
          const m = satMeshes[i];
          m.position.set(
            Math.cos(a) * 2.14,
            Math.sin(elapsed * 1.4 + i * 1.1) * 0.16,
            Math.sin(a) * 2.14
          );
          m.rotation.x = elapsed * 1.1 + i;
          m.rotation.y = elapsed * 0.9 + i;
        }

        for (let i = 0; i < particleCount; i++) {
          const a = angles[i] + elapsed * speeds[i] * 0.45;
          const bob = Math.sin(elapsed * 1.1 + i) * 0.09;
          dummy.position.set(
            Math.cos(a) * radii[i],
            heights[i] + bob,
            Math.sin(a) * radii[i]
          );
          dummy.rotation.x = elapsed * 0.6 + i;
          dummy.rotation.y = elapsed * 0.4 + i;
          dummy.scale.setScalar(0.75 + ((i * 29) % 100) / 120);
          dummy.updateMatrix();
          particles.setMatrixAt(i, dummy.matrix);
        }
        particles.instanceMatrix.needsUpdate = true;

        renderer.render(scene, camera);

        if (!prefersReducedMotion) {
          afterDraw(renderFrame);
        }
      };

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
      renderFrame();

      return () => {
        disposed = true;
        if (rafId) cancelAnimationFrame(rafId);
        if (timerId) clearTimeout(timerId);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointermove', onPointerMove);
        container.removeEventListener('pointerleave', onPointerLeave);
        resizeObserver.disconnect();
        envTex.dispose();
        pmrem.dispose();
        coreGeo.dispose();
        cageGeo.dispose();
        claspGeo.dispose();
        ring1Geo.dispose();
        ring2Geo.dispose();
        ring3Geo.dispose();
        finialGeo.dispose();
        satGeo.dispose();
        pGeo.dispose();
        brushedGoldMat.dispose();
        champagneGoldMat.dispose();
        obsidianCoreMat.dispose();
        wireMat.dispose();
        pMat.dispose();
        satMats.forEach((m) => m.dispose());
        renderer.dispose();
      };
    } catch {
      setFallback(true);
    }
  }, [compact]);

  if (fallback) {
    return (
      <div className={`relative flex items-center justify-center ${className}`}>
        <div className="w-56 h-56 rounded-full border-2 border-[#D4AF37]/40 flex items-center justify-center bg-gradient-to-br from-[#D4AF37]/20 via-[#14110C]/70 to-transparent shadow-2xl">
          <div className="w-28 h-28 rotate-45 border border-[#E5C158]/70 bg-gradient-to-br from-[#F2D98D]/25 to-[#17130C]" />
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      role="img"
      aria-label="Interactive 3D obsidian and brushed-gold prism sculpture with orbiting emotion nodes"
      className={`relative select-none ${className}`}
    />
  );
}
