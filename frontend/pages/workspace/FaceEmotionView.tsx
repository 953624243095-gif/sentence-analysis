import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Camera,
  CameraOff,
  Loader2,
  ScanFace,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { FaceEmotionResult } from '../../../shared/types';
import { apiFetch } from '../../lib/api';
import {
  emotionEmoji,
  formatPct,
  moodEmoji,
  moodSurfaceClass,
  moodTextClass,
  sentimentEmoji,
  sentimentTextClass,
} from '../../lib/styles';
import { TiltCard } from '../../components/TiltCard';

interface FaceEmotionViewProps {
  deepAvailable: boolean;
  onSendTextToAnalyzer: (text: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function FaceEmotionView({
  deepAvailable,
  onSendTextToAnalyzer,
  onNotify,
}: FaceEmotionViewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FaceEmotionResult | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  async function startCamera() {
    setCameraError(null);
    setError(null);
    setPreviewUrl(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera API is unavailable in this browser. Please upload a face photo instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access in your browser or upload a photo.'
          : 'Could not start webcam. You can upload a clear portrait image below.';
      setCameraError(msg);
      setCameraActive(false);
    }
  }

  async function sendImageForEmotion(base64Data: string, mimeType: 'image/jpeg' | 'image/png' | 'image/webp') {
    setAnalyzing(true);
    setError(null);
    try {
      const data = await apiFetch<FaceEmotionResult>('/api/v1/analysis/face-emotion', {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: base64Data,
          mimeType,
        }),
      });
      setResult(data);
      if (!data.faceDetected) {
        onNotify('No clear face detected in the frame. Try better lighting.', 'info');
      } else {
        onNotify(
          `Detected ${moodEmoji(data.dominantMood)} ${data.dominantMood} (${data.dominantEmotion})`,
          'success'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Face emotion detection failed.');
    } finally {
      setAnalyzing(false);
    }
  }

  async function captureAndAnalyze() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !cameraActive) return;

    const w = video.videoWidth || 640;
    const h = video.videoHeight || 480;
    const scale = Math.min(1, 768 / Math.max(w, h));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setPreviewUrl(dataUrl);
    const base64 = dataUrl.split(',')[1] || '';
    await sendImageForEmotion(base64, 'image/jpeg');
  }

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setError(null);
    setCameraError(null);

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please upload a JPEG, PNG, or WebP portrait image.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Image must be 4 MB or smaller.');
      return;
    }

    stopCamera();
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      setPreviewUrl(dataUrl);
      const base64 = dataUrl.split(',')[1] || '';
      await sendImageForEmotion(
        base64,
        file.type as 'image/jpeg' | 'image/png' | 'image/webp'
      );
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-[#171512] dark:text-[#F5F1E6] flex items-center gap-2.5">
          <span>🎭</span>
          <span>Face Emotion Detection</span>
        </h1>
        <p className="text-sm text-[#5A5243] dark:text-[#B8AE96] mt-1">
          Capture a live camera snapshot or upload a portrait to detect facial mood, micro-expression cues, and emotional energy via server-side vision analysis.
        </p>
      </div>

      {!deepAvailable && (
        <div className="px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300/60 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300">
          Live facial emotion inference requires GEMINI_API_KEY configured on the server. Images are never stored on disk.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live Camera & Upload Stage */}
        <div className="lg:col-span-6 bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-5 space-y-4">
          <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-[#0E0D0A] border border-[#D4AF37]/25 flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${cameraActive ? 'block -scale-x-100' : 'hidden'}`}
            />
            {!cameraActive && previewUrl && (
              <img
                src={previewUrl}
                alt="Captured portrait for emotion analysis"
                className="w-full h-full object-cover"
              />
            )}
            {!cameraActive && !previewUrl && (
              <div className="text-center px-6 space-y-3">
                <div className="w-14 h-14 mx-auto rounded-2xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 flex items-center justify-center">
                  <ScanFace className="w-7 h-7 text-[#D4AF37]" />
                </div>
                <p className="text-sm font-medium text-[#F5F1E6]">
                  Camera ready when you are
                </p>
                <p className="text-xs text-[#A89E88] max-w-xs mx-auto">
                  Start your webcam to scan your expression in real time, or upload a portrait photo.
                </p>
              </div>
            )}

            {/* Golden viewfinder corner frame */}
            {(cameraActive || previewUrl) && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-6">
                <span className="absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 border-[#E5C158] rounded-tl-md" />
                <span className="absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 border-[#E5C158] rounded-tr-md" />
                <span className="absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 border-[#E5C158] rounded-bl-md" />
                <span className="absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 border-[#E5C158] rounded-br-md" />
              </div>
            )}

            {analyzing && (
              <div className="absolute inset-0 bg-black/55 backdrop-blur-xs flex flex-col items-center justify-center gap-3 text-[#F5E6B3]">
                <Loader2 className="w-8 h-8 animate-spin text-[#D4AF37]" />
                <span className="text-xs font-medium tracking-wide uppercase">
                  Scanning facial cues...
                </span>
              </div>
            )}
          </div>

          <canvas ref={canvasRef} className="hidden" />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileUpload}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-2.5">
            {!cameraActive ? (
              <button
                type="button"
                onClick={startCamera}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm rounded-xl gold-btn whitespace-nowrap"
              >
                <Camera className="w-4 h-4" />
                Start Camera
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={captureAndAnalyze}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm rounded-xl gold-btn disabled:opacity-60 whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4" />
                  {analyzing ? 'Detecting...' : 'Capture & Detect Emotion'}
                </button>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-xl border border-[#D4AF37]/30 text-[#5A5243] dark:text-[#D9CFAF] hover:bg-[#D4AF37]/10"
                >
                  <CameraOff className="w-4 h-4" />
                  Stop Camera
                </button>
              </>
            )}

            <button
              type="button"
              disabled={analyzing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-xl border border-[#E6DEC8] dark:border-[#2C271E] text-[#171512] dark:text-[#E8E1CE] hover:border-[#D4AF37]/60 hover:bg-[#D4AF37]/8 transition-colors"
            >
              <Upload className="w-4 h-4 text-[#B8860B] dark:text-[#E5C158]" />
              Upload Photo
            </button>
          </div>

          {(cameraError || error) && (
            <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl px-3.5 py-2.5">
              {cameraError || error}
            </div>
          )}

          <p className="text-[11px] text-[#7A705D] dark:text-[#9C927C]">
            Privacy guarantee: frames are processed once for expression cues and immediately discarded. Nothing is saved to disk or shared.
          </p>
        </div>

        {/* Right: Emotion Report */}
        <div className="lg:col-span-6 space-y-4">
          {!result && (
            <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-8 text-center space-y-3 gold-surface">
              <div className="text-3xl">😊 😢 😠 🤩</div>
              <h2 className="text-base font-display font-semibold text-[#171512] dark:text-[#F5F1E6]">
                Awaiting facial scan
              </h2>
              <p className="text-xs text-[#5A5243] dark:text-[#A89E88] max-w-sm mx-auto leading-relaxed">
                You will receive dominant mood, emotion probabilities, eye/eyebrow/mouth cue observations, energy level, and a reflection sentence ready for deeper text analysis.
              </p>
            </div>
          )}

          {result && (
            <div className="space-y-4">
              <TiltCard
                maxTilt={3.5}
                className={`bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-6 bg-gradient-to-br ${moodSurfaceClass(result.dominantMood)}`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-medium text-[#7A705D] dark:text-[#B8AE96]">
                      {result.faceDetected ? 'Detected Facial Expression' : 'No Face Detected'}
                    </div>
                    <div className={`mt-1 text-3xl font-display font-bold flex items-center gap-2.5 ${moodTextClass(result.dominantMood)}`}>
                      <span>{moodEmoji(result.dominantMood)}</span>
                      <span>{result.dominantMood}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                      <span className="text-[#171512] dark:text-[#EDE6D4]">
                        {emotionEmoji(result.dominantEmotion)} {result.dominantEmotion}
                      </span>
                      <span aria-hidden="true" className="text-[#B8860B]/60">·</span>
                      <span className={sentimentTextClass(result.sentiment)}>
                        {sentimentEmoji(result.sentiment)} {result.sentiment}
                      </span>
                      <span aria-hidden="true" className="text-[#B8860B]/60">·</span>
                      <span className="text-[#5A5243] dark:text-[#C4B99E]">
                        Energy: <strong>{result.energyLevel}</strong>
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs text-[#7A705D] dark:text-[#9C927C]">Confidence</div>
                    <div className="text-2xl font-mono font-semibold tabular-nums gold-text">
                      {formatPct(result.confidence)}
                    </div>
                    <div className="text-[11px] text-[#7A705D] dark:text-[#9C927C] mt-0.5">
                      {result.engine}
                    </div>
                  </div>
                </div>
                <p className="mt-4 text-sm text-[#3E382D] dark:text-[#DFD7C2] leading-relaxed">
                  {result.summary}
                </p>
              </TiltCard>

              {/* Emotion probabilities */}
              <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-5 space-y-3">
                <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-[#9A7008] dark:text-[#E5C158]">
                  Emotion probability breakdown
                </h3>
                <div className="space-y-2.5">
                  {[...result.emotionBreakdown]
                    .sort((a, b) => b.probability - a.probability)
                    .map((item) => (
                      <div key={item.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#171512] dark:text-[#EDE6D4]">
                            {emotionEmoji(item.label)} {item.label}
                          </span>
                          <span className="font-mono tabular-nums text-[#7A705D] dark:text-[#B8AE96]">
                            {formatPct(item.probability)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#F3EFE4] dark:bg-[#1F1C16] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F4DC8B] transition-all duration-500"
                            style={{ width: `${Math.max(2, Math.round(item.probability * 100))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                </div>
              </div>

              {/* Observed Facial Cues */}
              <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-5 space-y-3">
                <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-[#9A7008] dark:text-[#E5C158]">
                  Observed facial cues
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#FAF8F3] dark:bg-[#171510] border border-[#E6DEC8]/70 dark:border-[#2C271E]">
                    <dt className="font-semibold text-[#7A705D] dark:text-[#C5B99E]">Eyes</dt>
                    <dd className="mt-1 text-[#171512] dark:text-[#F2ECE0]">{result.facialCues.eyes}</dd>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FAF8F3] dark:bg-[#171510] border border-[#E6DEC8]/70 dark:border-[#2C271E]">
                    <dt className="font-semibold text-[#7A705D] dark:text-[#C5B99E]">Eyebrows</dt>
                    <dd className="mt-1 text-[#171512] dark:text-[#F2ECE0]">{result.facialCues.eyebrows}</dd>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FAF8F3] dark:bg-[#171510] border border-[#E6DEC8]/70 dark:border-[#2C271E]">
                    <dt className="font-semibold text-[#7A705D] dark:text-[#C5B99E]">Mouth</dt>
                    <dd className="mt-1 text-[#171512] dark:text-[#F2ECE0]">{result.facialCues.mouth}</dd>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FAF8F3] dark:bg-[#171510] border border-[#E6DEC8]/70 dark:border-[#2C271E]">
                    <dt className="font-semibold text-[#7A705D] dark:text-[#C5B99E]">Posture &amp; poise</dt>
                    <dd className="mt-1 text-[#171512] dark:text-[#F2ECE0]">{result.facialCues.overallPosture}</dd>
                  </div>
                </dl>
              </div>

              {/* Handoff to text analyzer */}
              {result.suggestedReflectionSentence && (
                <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9A7008] dark:text-[#E5C158]">
                      Suggested reflection sentence
                    </div>
                    <p className="mt-1 text-sm italic text-[#171512] dark:text-[#F5F1E6]">
                      “{result.suggestedReflectionSentence}”
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSendTextToAnalyzer(result.suggestedReflectionSentence)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs rounded-xl gold-btn shrink-0 whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Analyze Text
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
