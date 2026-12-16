'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, RefreshCw, X } from 'lucide-react';
import { uploadInspectionCameraPhoto } from '@/lib/storage-client';

interface CameraCaptureInputProps {
  label: string;
  angle: string;
  userId: string;
  bookingId: string;
  kind: 'check_in' | 'check_out';
  capturedPath?: string;
  onCaptured: (storagePath: string) => void;
}

export default function CameraCaptureInput({
  label,
  angle,
  userId,
  bookingId,
  kind,
  capturedPath,
  onCaptured,
}: CameraCaptureInputProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopStream();
  }, []);

  const openCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Tu navegador no soporta acceso directo a cámara web.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setError('Debes autorizar el permiso de cámara para tomar esta foto en vivo.');
    }
  };

  const captureAndUpload = async () => {
    const video = videoRef.current;
    if (!video) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    stopStream();
    setCameraOpen(false);
    setUploading(true);
    setError(null);

    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.85)
      );
      if (!blob) throw new Error('No se pudo capturar la imagen.');

      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
      const { storagePath } = await uploadInspectionCameraPhoto({
        userId,
        bookingId,
        kind,
        angle,
        blob,
      });
      onCaptured(storagePath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error subiendo foto.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#0F1E36]">{label}</span>
        {capturedPath && (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0086A8]">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Capturada</span>
          </span>
        )}
      </div>

      {cameraOpen ? (
        <div className="space-y-2">
          <video
            ref={videoRef}
            playsInline
            muted
            className="w-full rounded-lg bg-black aspect-video object-cover"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void captureAndUpload()}
              className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Capturar foto</span>
            </button>
            <button
              type="button"
              onClick={() => {
                stopStream();
                setCameraOpen(false);
              }}
              aria-label="Cerrar cámara"
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white text-xs text-[#64748B]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={label}
              className="w-16 h-12 rounded-md object-cover border border-[#CBD5E1]"
            />
          ) : (
            <span className="text-[11px] text-[#64748B]">
              Solo cámara en vivo (sin galería)
            </span>
          )}
          <button
            type="button"
            disabled={uploading}
            onClick={() => void openCamera()}
            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            {capturedPath ? (
              <>
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retomar</span>
              </>
            ) : (
              <>
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{uploading ? 'Subiendo...' : 'Abrir cámara'}</span>
              </>
            )}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-[11px] text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
