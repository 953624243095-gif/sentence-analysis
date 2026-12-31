import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Compass, RotateCcw, Send } from 'lucide-react';
import type { AnalysisRecord, PaginatedResponse } from '../../../shared/types';
import { apiFetch } from '../../lib/api';
import {
  emotionEmoji,
  formatPct,
  intentEmoji,
  moodChartColor,
  moodEmoji,
  moodTextClass,
  sentimentEmoji,
} from '../../lib/styles';

interface SentimentGalaxy3DViewProps {
  refreshTick: number;
  onSendTextToAnalyzer: (text: string) => void;
}

const MOOD_FILTERS = ['All', 'Happy', 'Excited', 'Sad', 'Angry', 'Fearful', 'Neutral'] as const;

export function SentimentGalaxy3DView({
  refreshTick,
  onSendTextToAnalyzer,
}: SentimentGalaxy3DViewProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const resetCamRef = useRef<(() => void) | null>(null);

  const [records, setRecords] = useState<AnalysisRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [moodFilter, setMoodFilter] = useState<string>('All');
  const [selected, setSelected] = useState<AnalysisRecord | null>(null);
  const [webglError, setWebglError] = useState(false);
  const selectedIdRef = useRef<string | null>(null);

  useEffect(() => {
    selectedIdRef.current = selected?.id ?? null;
  }, [selected?.id]);

  useEffect(() => {
    setLoading(true);
    apiFetch<PaginatedResponse<AnalysisRecord>>('/api/v1/history?page=1&pageSize=120')
      .then((res) => {
        setRecords(res.items);
        if (res.items.length > 0) setSelected((prev) => prev || res.items[0]);
      })
      .catch(() => setRecords([]))
      .finally(() => setLoading(false));
  }, [refreshTick]);

  const filtered = useMemo(() => {
    if (moodFilter === 'All') return records;
    return records.filter((r) => r.mood === moodFilter);
  }, [records, moodFilter]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || loading || filtered.length === 0) return;

    let renderer: THREE.WebGLRenderer;
    try {
      const probeCanvas = document.createElement('canvas');
      const probeGl = (probeCanvas.getContext('webgl2') ||
        probeCanvas.getContext('webgl')) as WebGLRenderingContext | null;
      if (!probeGl) {
        setWebglError(true);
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
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const width = Math.max(container.clientWidth, 240);
      const height = Math.max(container.clientHeight, 240);
      renderer.setSize(width, height, false);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 100);
      camera.position.set(7.5, 4.8, 8.2);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.06;
      controls.minDistance = 3.2;
      controls.maxDistance = 18;

      resetCamRef.current = () => {
        camera.position.set(7.5, 4.8, 8.2);
        controls.target.set(0, 0, 0);
        controls.update();
      };

      // Lighting
      scene.add(new THREE.HemisphereLight('#FFF5D6', '#16130D', 0.95));
      const key = new THREE.DirectionalLight('#FFE599', 2.4);
      key.position.set(6, 9, 6);
      scene.add(key);

      // Golden floor grid & coordinate rings
      const grid = new THREE.GridHelper(10, 10, 0xd4af37, 0x3b3119);
      grid.position.y = -2.6;
      scene.add(grid);

      const ringGeo = new THREE.TorusGeometry(4.2, 0.015, 8, 96);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xd4af37, transparent: true, opacity: 0.25 });
      const eqRing = new THREE.Mesh(ringGeo, ringMat);
      eqRing.rotation.x = Math.PI / 2;
      eqRing.position.y = -2.6;
      scene.add(eqRing);

      // Subtle central vertical axis (Confidence)
      const axisMat = new THREE.LineBasicMaterial({ color: 0xe5c158, transparent: true, opacity: 0.35 });
      const xAxisGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-4.8, -2.6, 0),
        new THREE.Vector3(4.8, -2.6, 0),
      ]);
      const yAxisGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -2.6, 0),
        new THREE.Vector3(0, 3.2, 0),
      ]);
      const zAxisGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -2.6, -4.8),
        new THREE.Vector3(0, -2.6, 4.8),
      ]);
      scene.add(new THREE.Line(xAxisGeo, axisMat));
      scene.add(new THREE.Line(yAxisGeo, axisMat));
      scene.add(new THREE.Line(zAxisGeo, axisMat));

      // Plot each sentence as a glowing 3D gem node
      const nodeGeo = new THREE.OctahedronGeometry(0.24, 1);
      const pickables: THREE.Mesh[] = [];
      const disposablesMat: THREE.Material[] = [];
      const stemGeos: THREE.BufferGeometry[] = [];
      const stemMat = new THREE.LineBasicMaterial({ color: 0xd4af37, transparent: true, opacity: 0.14 });

      filtered.forEach((rec, idx) => {
        // X = sentiment polarity (-3.8..+3.8)
        const sentBase = rec.sentiment === 'Positive' ? 2.6 : rec.sentiment === 'Negative' ? -2.6 : 0;
        const jitterX = (((idx * 37) % 100) / 100 - 0.5) * 2.1;
        const x = sentBase + jitterX;

        // Y = confidence (-2.2..+2.8)
        const y = -2.2 + Math.max(0.05, Math.min(1, rec.moodConfidence)) * 4.8;

        // Z = emotional energy / mood depth
        const energyBase =
          rec.mood === 'Excited' || rec.mood === 'Angry'
            ? 2.2
            : rec.mood === 'Fearful' || rec.mood === 'Happy'
              ? 0.9
              : rec.mood === 'Sad'
                ? -1.6
                : -0.4;
        const jitterZ = (((idx * 59) % 100) / 100 - 0.5) * 2.4;
        const z = energyBase + jitterZ;

        const color = new THREE.Color(moodChartColor(rec.mood));
        const mat = new THREE.MeshPhysicalMaterial({
          color,
          metalness: 0.4,
          roughness: 0.18,
          clearcoat: 0.9,
          emissive: color,
          emissiveIntensity: selected?.id === rec.id ? 0.65 : 0.25,
        });
        disposablesMat.push(mat);

        const baseScale = 0.8 + rec.moodConfidence * 0.65;
        const sphere = new THREE.Mesh(nodeGeo, mat);
        sphere.position.set(x, y, z);
        sphere.scale.setScalar(selectedIdRef.current === rec.id ? baseScale * 1.38 : baseScale);
        sphere.userData = { record: rec, baseScale };
        scene.add(sphere);
        pickables.push(sphere);

        // Vertical drop stem to golden floor plane for instant 3D depth reading
        const sg = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(x, -2.6, z),
          new THREE.Vector3(x, y, z),
        ]);
        stemGeos.push(sg);
        scene.add(new THREE.Line(sg, stemMat));
      });

      // Raycasting click selection
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      const onPointerDown = (ev: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(pickables, false);
        if (hits.length > 0) {
          const rec = hits[0].object.userData.record as AnalysisRecord | undefined;
          if (rec) setSelected(rec);
        }
      };
      renderer.domElement.addEventListener('pointerdown', onPointerDown);

      const ro = new ResizeObserver(() => {
        const w = Math.max(container.clientWidth, 240);
        const h = Math.max(container.clientHeight, 240);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      });
      ro.observe(container);

      let disposed = false;
      let rafId = 0;
      let timerId: ReturnType<typeof setTimeout> | null = null;
      const start = performance.now();

      const animate = () => {
        if (disposed) return;
        const t = (performance.now() - start) * 0.001;
        controls.update();
        pickables.forEach((m, i) => {
          m.rotation.y = t * 0.5 + i;
          const rec = m.userData.record as AnalysisRecord;
          const baseScale = (m.userData.baseScale as number) || 1;
          const isSel = selectedIdRef.current === rec.id;
          const targetScale = isSel ? baseScale * (1.36 + Math.sin(t * 3.2) * 0.08) : baseScale;
          const s = m.scale.x + (targetScale - m.scale.x) * 0.14;
          m.scale.setScalar(s);
          const mat = m.material as THREE.MeshPhysicalMaterial;
          mat.emissiveIntensity = isSel ? 0.72 : 0.25;
        });
        renderer.render(scene, camera);
        if (isSoftwareGl) {
          timerId = setTimeout(() => {
            if (!disposed) rafId = requestAnimationFrame(animate);
          }, 90);
        } else {
          rafId = requestAnimationFrame(animate);
        }
      };
      animate();

      return () => {
        disposed = true;
        if (rafId) cancelAnimationFrame(rafId);
        if (timerId) clearTimeout(timerId);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        ro.disconnect();
        controls.dispose();
        nodeGeo.dispose();
        ringGeo.dispose();
        ringMat.dispose();
        axisMat.dispose();
        xAxisGeo.dispose();
        yAxisGeo.dispose();
        zAxisGeo.dispose();
        stemMat.dispose();
        stemGeos.forEach((g) => g.dispose());
        disposablesMat.forEach((m) => m.dispose());
        renderer.dispose();
      };
    } catch {
      setWebglError(true);
    }
  }, [filtered, loading]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#171512] dark:text-[#F5F1E6] flex items-center gap-2.5">
            <span>🌌</span>
            <span>3D Emotion Galaxy</span>
          </h1>
          <p className="text-sm text-[#5A5243] dark:text-[#B8AE96] mt-1">
            Explore every saved sentence plotted in interactive 3D space — drag to orbit, scroll to zoom, and click any glowing node to inspect.
          </p>
        </div>

        <button
          type="button"
          onClick={() => resetCamRef.current?.()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border gold-border text-[#9A7008] dark:text-[#E5C158] hover:bg-[#D4AF37]/10 self-start sm:self-auto"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Camera
        </button>
      </div>

      {/* Mood filter bar */}
      <div className="flex flex-wrap items-center gap-2">
        {MOOD_FILTERS.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMoodFilter(m)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              moodFilter === m
                ? 'gold-btn border-[#D4AF37]'
                : 'bg-white dark:bg-[#11100D] border-[#E6DEC8] dark:border-[#2C271E] text-[#5A5243] dark:text-[#C5B99E] hover:border-[#D4AF37]/60'
            }`}
          >
            {m === 'All' ? `All (${records.length})` : `${moodEmoji(m)} ${m}`}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-[480px] rounded-2xl bg-[#EFE9DA] dark:bg-[#191712] animate-pulse" />
      ) : filtered.length === 0 || webglError ? (
        <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-12 text-center space-y-3 gold-surface">
          <Compass className="w-10 h-10 mx-auto text-[#D4AF37]" />
          <h2 className="text-lg font-display font-semibold text-[#171512] dark:text-[#F5F1E6]">
            {webglError ? '3D WebGL view unavailable in this browser' : 'No sentences plotted in this view yet'}
          </h2>
          <p className="text-sm text-[#5A5243] dark:text-[#A89E88] max-w-md mx-auto">
            {webglError
              ? 'Your history records are safe in the History and Analytics tabs.'
              : 'Analyze a few sentences (or switch the mood filter back to All) to watch them appear as interactive 3D emotion nodes.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Clean WebGL stage — zero backdrop-filter over canvas */}
          <div className="lg:col-span-8 relative h-[480px] rounded-2xl overflow-hidden border gold-border bg-gradient-to-br from-[#16130D] via-[#0B0A08] to-[#0E0C08] shadow-2xl">
            <div ref={mountRef} className="w-full h-full" />
            <div className="pointer-events-none absolute top-4 left-4 right-4 flex items-center justify-between text-[11px] font-mono text-[#E8D7A2]/80">
              <span>X: Negative ← → Positive</span>
              <span>Y: Confidence ↑</span>
              <span>Z: Emotional Energy</span>
            </div>
            <div className="pointer-events-none absolute bottom-3 left-4 text-[11px] text-[#C5B99E]/75">
              Drag to rotate · Scroll to zoom · Click any gem
            </div>
          </div>

          {/* Selected Node Inspector */}
          <div className="lg:col-span-4 bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-6 space-y-4 gold-surface">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9A7008] dark:text-[#E5C158]">
              Selected 3D Node
            </div>
            {selected ? (
              <>
                <div className={`text-2xl font-display font-bold flex items-center gap-2 ${moodTextClass(selected.mood)}`}>
                  <span>{moodEmoji(selected.mood)}</span>
                  <span>{selected.mood}</span>
                </div>
                <p className="text-sm text-[#171512] dark:text-[#F5F1E6] leading-relaxed bg-[#FAF8F3] dark:bg-[#0B0A08] border gold-border rounded-xl p-3.5">
                  “{selected.text}”
                </p>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-2.5 rounded-xl bg-[#FAF8F3] dark:bg-[#171510] border border-[#E6DEC8]/70 dark:border-[#2C271E]">
                    <div className="text-[#7A705D] dark:text-[#9C927C]">Sentiment</div>
                    <div className="font-semibold mt-0.5 text-[#171512] dark:text-[#F5F1E6]">
                      {sentimentEmoji(selected.sentiment)} {selected.sentiment}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#FAF8F3] dark:bg-[#171510] border border-[#E6DEC8]/70 dark:border-[#2C271E]">
                    <div className="text-[#7A705D] dark:text-[#9C927C]">Emotion</div>
                    <div className="font-semibold mt-0.5 text-[#171512] dark:text-[#F5F1E6]">
                      {emotionEmoji(selected.emotion)} {selected.emotion}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#FAF8F3] dark:bg-[#171510] border border-[#E6DEC8]/70 dark:border-[#2C271E]">
                    <div className="text-[#7A705D] dark:text-[#9C927C]">Intent</div>
                    <div className="font-semibold mt-0.5 text-[#171512] dark:text-[#F5F1E6]">
                      {intentEmoji(selected.intent)} {selected.intent}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#FAF8F3] dark:bg-[#171510] border border-[#E6DEC8]/70 dark:border-[#2C271E]">
                    <div className="text-[#7A705D] dark:text-[#9C927C]">Confidence</div>
                    <div className="font-mono font-semibold mt-0.5 gold-text">
                      {formatPct(selected.moodConfidence)}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-[#5A5243] dark:text-[#B8AE96] leading-relaxed">
                  {selected.explanation}
                </p>
                <button
                  type="button"
                  onClick={() => onSendTextToAnalyzer(selected.text)}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-xs rounded-xl gold-btn"
                >
                  <Send className="w-3.5 h-3.5" />
                  Open in Text Analyzer
                </button>
              </>
            ) : (
              <p className="text-sm text-[#7A705D] dark:text-[#9C927C]">
                Click any glowing gem inside the 3D galaxy to inspect its meaning and probabilities.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
