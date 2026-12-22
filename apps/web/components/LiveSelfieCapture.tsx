'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, RefreshCw, SwitchCamera, X, ShieldCheck } from 'lucide-react';
import type { SelfieCaptureMetadata } from '@/lib/auth-verification';

interface LiveSelfieCaptureProps {
  disabled?: boolean;
  capturedFileName?: string;
  capturedMetadata?: SelfieCaptureMetadata | null;
  onCapture: (payload: {
    file: File;
    metadata: SelfieCaptureMetadata;
    previewUrl: string;
  }) => void;
}

export default function LiveSelfieCapture({
  disabled = false,
  capturedFileName,
  capturedMetadata,
  onCapture,
}: LiveSelfieCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopStream();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const startCamera = async (mode: 'user' | 'environment' = facingMode) => {
    setError(null);
    stopStream();

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError(
        'Tu navegador no permite acceso directo a la cámara. Usa Chrome, Safari o Edge con permisos de cámara.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setFacingMode(mode);
      setCameraOpen(true);

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setError(
        'Debes conceder permiso de cámara para tomar tu selfie en vivo. No se permite cargar fotos desde la galería.'
      );
    }
  };

  const handleCapture = async () => {
    const video = videoRef.current;
    if (!video || capturing) return;
    setCapturing(true);
    setError(null);

    try {
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No se pudo inicializar el lienzo de captura.');

      // Espejar si es cámara frontal para que coincida con la vista previa
      if (facingMode === 'user') {
        ctx.save();
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0, width, height);
        ctx.restore();
      } else {
        ctx.drawImage(video, 0, 0, width, height);
      }

      const now = new Date();
      const tz =
        Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Caracas';
      const localStamp = now.toLocaleString('es-VE', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });

      // Sello visual discreto con fecha/hora verificable en la parte inferior
      const barHeight = Math.max(30, Math.round(height * 0.055));
      ctx.fillStyle = 'rgba(15, 30, 54, 0.78)';
      ctx.fillRect(0, height - barHeight, width, barHeight);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `600 ${Math.max(13, Math.round(barHeight * 0.45))}px sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `RUEDALO · Selfie en vivo · ${localStamp} (${tz})`,
        14,
        height - barHeight / 2
      );

      const videoTrack = streamRef.current?.getVideoTracks()?.[0];
      const metadata: SelfieCaptureMetadata = {
        capture_source: 'live_camera',
        captured_at_iso: now.toISOString(),
        captured_at_local: localStamp,
        timezone: tz,
        camera_label: videoTrack?.label || (facingMode === 'user' ? 'Cámara frontal' : 'Cámara trasera'),
        resolution: `${width}x${height}`,
        user_agent:
          typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 220) : 'unknown',
      };

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.88)
      );
      if (!blob) throw new Error('No se pudo generar la fotografía en vivo.');

      stopStream();
      setCameraOpen(false);

      const fileName = `selfie-en-vivo-${now.getTime()}.jpg`;
      const file = new File([blob], fileName, {
        type: 'image/jpeg',
        lastModified: now.getTime(),
      });
      const nextUrl = URL.createObjectURL(blob);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });

      onCapture({ file, metadata, previewUrl: nextUrl });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo capturar la selfie en vivo.'
      );
    } finally {
      setCapturing(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#0086A8] shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold text-[#0F1E36]">
            Captura biométrica en vivo (solo cámara, sin galería)
          </span>
        </div>
        {capturedFileName && !cameraOpen && (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Selfie capturada</span>
          </span>
        )}
      </div>

      {cameraOpen ? (
        <div className="space-y-3">
          <div className="relative overflow-hidden rounded-xl bg-black aspect-[4/3] max-h-[340px] mx-auto">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${
                facingMode === 'user' ? 'scale-x-[-1]' : ''
              }`}
            />
            <div className="pointer-events-none absolute inset-x-3 bottom-3 rounded-lg bg-black/65 px-3 py-1.5 text-center text-[11px] text-white">
              Sostén tu cédula o pasaporte junto a tu rostro, con buena luz y sin reflejos.
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={capturing}
              onClick={() => void handleCapture()}
              className="flex-1 min-h-[42px] px-4 py-2 rounded-lg bg-[#00B4D8] hover:bg-[#00A2C4] disabled:opacity-60 text-[#0F1E36] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              <span>{capturing ? 'Capturando...' : 'Tomar selfie en vivo'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void startCamera(facingMode === 'user' ? 'environment' : 'user')
              }
              title="Cambiar cámara"
              aria-label="Cambiar cámara"
              className="min-h-[42px] px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#0F1E36] inline-flex items-center gap-1.5"
            >
              <SwitchCamera className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Cambiar cámara</span>
            </button>
            <button
              type="button"
              onClick={() => {
                stopStream();
                setCameraOpen(false);
              }}
              aria-label="Cancelar cámara"
              className="min-h-[42px] px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs text-[#64748B] hover:text-[#0F1E36]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt="Vista previa selfie en vivo"
                className="w-20 h-16 rounded-lg object-cover border border-[#CBD5E1] shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-white border border-[#E2E8F0] flex items-center justify-center text-[#2B4C7E] shrink-0">
                <Camera className="w-5 h-5" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0 text-xs">
              {capturedMetadata ? (
                <>
                  <p className="font-semibold text-[#0F1E36] truncate">
                    {capturedFileName || 'Selfie en vivo lista'}
                  </p>
                  <p className="text-[11px] text-[#0086A8] mt-0.5 tabular-nums">
                    Fecha/hora: {capturedMetadata.captured_at_local} ({capturedMetadata.timezone})
                  </p>
                  <p className="text-[11px] text-[#64748B] truncate">
                    Cámara: {capturedMetadata.camera_label} · {capturedMetadata.resolution}
                  </p>
                </>
              ) : capturedFileName ? (
                <>
                  <p className="font-semibold text-[#0F1E36] truncate">
                    Archivo registrado: {capturedFileName}
                  </p>
                  <p className="text-[11px] text-[#64748B] mt-0.5">
                    Capturado en vivo con metadatos de fecha y hora.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-[#0F1E36]">
                    Activa tu cámara para tomar la selfie sosteniendo tu cédula
                  </p>
                  <p className="text-[11px] text-[#64748B] mt-0.5">
                    Se registran automáticamente fecha, hora y zona horaria. No se permiten fotos de
                    galería.
                  </p>
                </>
              )}
            </div>
          </div>

          {!disabled && (
            <button
              type="button"
              onClick={() => void startCamera('user')}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
            >
              {capturedFileName ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retomar selfie</span>
                </>
              ) : (
                <>
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Abrir cámara</span>
                </>
              )}
            </button>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-red-700 font-medium">
          {error}
        </p>
      )}
    </div>
  );
}
