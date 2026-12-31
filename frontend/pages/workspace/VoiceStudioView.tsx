import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  Copy,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Square,
  Upload,
} from 'lucide-react';
import type { AnalysisRecord, VoiceTranscriptionResult } from '../../../shared/types';
import { apiFetch } from '../../lib/api';
import {
  getSpeechRecognitionCtor,
  VOICE_LANGUAGES,
  type SpeechRecognitionInstance,
} from '../../lib/speech';
import { AnalysisReportView } from '../../components/AnalysisReportView';
import { LiveMoodEmoji } from '../../components/LiveMoodEmoji';

interface VoiceStudioViewProps {
  deepAvailable: boolean;
  onRecordChanged: () => void;
  onSendTextToAnalyzer: (text: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function VoiceStudioView({
  deepAvailable,
  onRecordChanged,
  onSendTextToAnalyzer,
  onNotify,
}: VoiceStudioViewProps) {
  const [language, setLanguage] = useState('en-US');
  const [transcript, setTranscript] = useState('');
  const [interimText, setInterimText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisRecord | null>(null);

  const speechSupported = Boolean(getSpeechRecognitionCtor());
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number>(0);
  const waveCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stopWaveform = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  };

  const stopLiveDictation = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore already-stopped errors
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setInterimText('');
    if (!isRecordingClip) {
      stopWaveform();
    }
  };

  useEffect(() => {
    return () => {
      stopLiveDictation();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      stopWaveform();
    };
  }, []);

  async function startWaveformFromStream(stream: MediaStream) {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const draw = () => {
        const canvas = waveCanvasRef.current;
        if (!canvas) return;
        const c = canvas.getContext('2d');
        if (!c) return;
        analyser.getByteFrequencyData(dataArray);
        c.clearRect(0, 0, canvas.width, canvas.height);

        const bars = 36;
        const gap = 3;
        const barW = Math.max(2, (canvas.width - gap * (bars - 1)) / bars);
        const grad = c.createLinearGradient(0, canvas.height, 0, 0);
        grad.addColorStop(0, '#8C6508');
        grad.addColorStop(0.55, '#D4AF37');
        grad.addColorStop(1, '#F8E6A0');
        c.fillStyle = grad;

        for (let i = 0; i < bars; i++) {
          const idx = Math.floor((i / bars) * dataArray.length);
          const v = dataArray[idx] / 255;
          const h = Math.max(4, v * (canvas.height - 8));
          const x = i * (barW + gap);
          const y = (canvas.height - h) / 2;
          c.beginPath();
          c.roundRect(x, y, barW, h, 3);
          c.fill();
        }
        rafRef.current = requestAnimationFrame(draw);
      };
      draw();
    } catch {
      // Waveform visualization is optional; dictation still functions
    }
  }

  async function toggleLiveDictation() {
    setError(null);
    if (isListening) {
      stopLiveDictation();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Live browser dictation is unavailable here. Use "Record Audio Clip" or "Upload Audio" below.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      startWaveformFromStream(stream);
    } catch {
      setError('Microphone permission denied. Allow microphone access or upload an audio clip.');
      return;
    }

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = language;
    recognition.onresult = (ev) => {
      let interim = '';
      let finalChunk = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const piece = res[0]?.transcript || '';
        if (res.isFinal) {
          finalChunk += `${piece} `;
        } else {
          interim += piece;
        }
      }
      if (finalChunk) {
        setTranscript((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${finalChunk}`.trimStart());
      }
      setInterimText(interim);
    };
    recognition.onerror = (ev) => {
      setError(
        ev.error === 'not-allowed'
          ? 'Microphone access was blocked by your browser.'
          : `Voice recognition error: ${ev.error}. You can also record and upload an audio clip.`
      );
      stopLiveDictation();
    };
    recognition.onend = () => {
      setIsListening(false);
      setInterimText('');
      stopWaveform();
    };
    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
    onNotify('Listening… speak clearly into your microphone 🎙️', 'info');
  }

  async function transcribeBase64Audio(base64: string, mimeType: string) {
    setTranscribing(true);
    setError(null);
    try {
      const res = await apiFetch<VoiceTranscriptionResult>('/api/v1/analysis/voice-transcribe', {
        method: 'POST',
        body: JSON.stringify({
          audioBase64: base64,
          mimeType,
          languageHint: VOICE_LANGUAGES.find((l) => l.code === language)?.label,
        }),
      });
      if (res.transcript) {
        setTranscript((prev) => (prev.trim() ? `${prev.trim()} ${res.transcript}` : res.transcript));
        onNotify(`Transcribed cleanly (${res.detectedLanguage}).`, 'success');
      } else {
        onNotify('No clear speech detected in that clip.', 'info');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Audio transcription failed.');
    } finally {
      setTranscribing(false);
    }
  }

  async function toggleRecordClip() {
    setError(null);
    if (isRecordingClip && recorderRef.current) {
      recorderRef.current.stop();
      setIsRecordingClip(false);
      return;
    }

    stopLiveDictation();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Audio clip recording is not supported here. Please upload an MP3, WAV, or WebM file.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      startWaveformFromStream(stream);
      chunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stopWaveform();
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.split(',')[1] || '';
          const cleanMime = (recorder.mimeType || 'audio/webm').split(';')[0];
          void transcribeBase64Audio(base64, cleanMime);
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      setIsRecordingClip(true);
      onNotify('Recording clip… click Stop & Transcribe when done.', 'info');
    } catch {
      setError('Microphone permission denied. Please allow microphone access or upload an audio file.');
    }
  }

  function handleAudioUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setError(null);
    if (file.size > 4.5 * 1024 * 1024) {
      setError('Audio file must be 4.5 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      const mime = (file.type || 'audio/mpeg').split(';')[0];
      void transcribeBase64Audio(base64, mime);
    };
    reader.readAsDataURL(file);
  }

  async function handleAnalyzeTranscript() {
    const cleaned = transcript.trim();
    if (cleaned.length < 3) {
      setError('Speak or type at least 3 characters before analyzing.');
      return;
    }
    setAnalyzing(true);
    setError(null);
    try {
      const rec = await apiFetch<AnalysisRecord>('/api/v1/analysis', {
        method: 'POST',
        body: JSON.stringify({ text: cleaned, mode: 'ml', save: true }),
      });
      setAnalysisResult(rec);
      onRecordChanged();
      onNotify('Voice transcript analyzed successfully.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze transcript.');
    } finally {
      setAnalyzing(false);
    }
  }

  async function copyTranscript() {
    if (!transcript.trim()) return;
    try {
      await navigator.clipboard.writeText(transcript.trim());
      setCopied(true);
      onNotify('Transcript copied to clipboard.', 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Could not copy automatically.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#171512] dark:text-[#F5F1E6] flex items-center gap-2.5">
            <span>🎙️</span>
            <span>Voice-to-Text Studio</span>
          </h1>
          <p className="text-sm text-[#5A5243] dark:text-[#B8AE96] mt-1">
            Speak naturally in English, Tamil, or Hindi to convert speech to text live, then run sentiment and emotion analysis in one click.
          </p>
        </div>

        <select
          aria-label="Dictation language"
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          className="px-3.5 py-2 text-xs font-medium rounded-xl bg-white dark:bg-[#11100D] border gold-border text-[#171512] dark:text-[#F5F1E6] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40 self-start sm:self-auto"
        >
          {VOICE_LANGUAGES.map((lang) => (
            <option key={lang.code} value={lang.code}>
              {lang.label}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-6 space-y-5 gold-surface">
        {/* Waveform & Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-5">
          <div className="flex-1 h-20 rounded-xl bg-[#0E0D0A] border border-[#D4AF37]/25 px-4 flex items-center justify-center overflow-hidden">
            {isListening || isRecordingClip ? (
              <canvas ref={waveCanvasRef} width={480} height={64} className="w-full h-16" />
            ) : (
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {[12, 22, 16, 30, 18, 24, 14, 34, 20, 26, 15, 28, 16, 22, 12].map((h, idx) => (
                  <span
                    key={idx}
                    style={{ height: `${h}px` }}
                    className="w-1.5 rounded-full bg-[#D4AF37]/30"
                  />
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isRecordingClip || transcribing}
              onClick={toggleLiveDictation}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm rounded-xl whitespace-nowrap transition-all ${
                isListening
                  ? 'bg-rose-600 hover:bg-rose-700 text-white font-semibold'
                  : 'gold-btn'
              } disabled:opacity-50`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {isListening ? 'Stop Listening' : 'Start Live Voice'}
            </button>

            <button
              type="button"
              disabled={isListening || transcribing}
              onClick={toggleRecordClip}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap ${
                isRecordingClip
                  ? 'border-rose-500 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                  : 'border-[#D4AF37]/40 text-[#171512] dark:text-[#F2D98D] hover:bg-[#D4AF37]/10'
              } disabled:opacity-50`}
            >
              {isRecordingClip ? <Square className="w-3.5 h-3.5 fill-current" /> : <Mic className="w-3.5 h-3.5" />}
              {isRecordingClip ? 'Stop & Transcribe' : 'Record AI Clip'}
            </button>

            <button
              type="button"
              disabled={transcribing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-xl border border-[#E6DEC8] dark:border-[#2C271E] text-[#5A5243] dark:text-[#D5C9A8] hover:border-[#D4AF37]/60 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#B8860B] dark:text-[#E5C158]" />
              Upload Audio
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              onChange={handleAudioUpload}
              className="hidden"
            />
          </div>
        </div>

        {!speechSupported && (
          <p className="text-xs text-amber-700 dark:text-amber-300">
            Note: Instant browser dictation requires Chrome/Edge/Safari Speech API. Use <strong>Record AI Clip</strong> or <strong>Upload Audio</strong> for server-side Gemini transcription{deepAvailable ? '' : ' (requires GEMINI_API_KEY)'}.
          </p>
        )}

        {transcribing && (
          <div className="flex items-center gap-2 text-xs font-medium text-[#9A7008] dark:text-[#E5C158]">
            <Loader2 className="w-4 h-4 animate-spin" />
            Transcribing audio clip with speech intelligence...
          </div>
        )}

        {/* Editable Transcript Box */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="voice-transcript-box" className="text-xs font-medium text-[#5A5243] dark:text-[#B8AE96]">
              Converted Text Transcript (editable)
            </label>
            <span className="text-xs font-mono tabular-nums text-[#7A705D] dark:text-[#9C927C]">
              {transcript.trim() ? transcript.trim().split(/\s+/).length : 0} words
            </span>
          </div>
          <LiveMoodEmoji text={transcript + (interimText ? `${transcript ? ' ' : ''}${interimText}` : '')} />
          <textarea
            id="voice-transcript-box"
            value={transcript + (interimText ? `${transcript ? ' ' : ''}${interimText}` : '')}
            onChange={(e) => {
              setInterimText('');
              setTranscript(e.target.value);
            }}
            rows={5}
            placeholder="Your spoken words will appear right here automatically. You can also edit or type directly..."
            className="w-full rounded-xl border border-[#E6DEC8] dark:border-[#2C271E] bg-[#FAF8F3] dark:bg-[#0B0A08] px-4 py-3.5 text-base text-[#171512] dark:text-[#F5F1E6] placeholder:text-[#8E846E] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37] leading-relaxed"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={copyTranscript}
              disabled={!transcript.trim()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E6DEC8] dark:border-[#2C271E] text-[#5A5243] dark:text-[#D5C9A8] hover:border-[#D4AF37]/50 disabled:opacity-40"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Text'}
            </button>
            <button
              type="button"
              onClick={() => {
                setTranscript('');
                setInterimText('');
                setAnalysisResult(null);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg text-[#7A705D] dark:text-[#9C927C] hover:text-[#171512] dark:hover:text-[#F5F1E6]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!transcript.trim()}
              onClick={() => onSendTextToAnalyzer(transcript.trim())}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-[#D4AF37]/40 text-[#9A7008] dark:text-[#E5C158] hover:bg-[#D4AF37]/10 disabled:opacity-40"
            >
              <Send className="w-3.5 h-3.5" />
              Open in Deep Analyzer
            </button>
            <button
              type="button"
              disabled={analyzing || !transcript.trim()}
              onClick={handleAnalyzeTranscript}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm rounded-xl gold-btn disabled:opacity-50"
            >
              {analyzing && <Loader2 className="w-4 h-4 animate-spin" />}
              {analyzing ? 'Analyzing...' : 'Analyze Transcript'}
            </button>
          </div>
        </div>

        {error && (
          <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl px-3.5 py-2.5">
            {error}
          </div>
        )}
      </div>

      {analysisResult && (
        <AnalysisReportView
          result={analysisResult}
          text={analysisResult.text}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
