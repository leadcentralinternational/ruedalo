'use client';

import { useEffect, useRef, useState } from 'react';
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

export interface LightboxImageItem {
  src: string;
  alt?: string;
  caption?: string;
}

interface ImageLightboxProps {
  images: LightboxImageItem[];
  initialIndex?: number;
  onClose: () => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 3.5;

export default function ImageLightbox({
  images,
  initialIndex = 0,
  onClose,
}: ImageLightboxProps) {
  const [index, setIndex] = useState(
    Math.max(0, Math.min(initialIndex, Math.max(0, images.length - 1)))
  );
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(
    null
  );

  const current = images[index] ?? images[0];

  const resetTransform = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const goPrev = () => {
    setIndex((prev) => (prev - 1 + images.length) % images.length);
    resetTransform();
  };

  const goNext = () => {
    setIndex((prev) => (prev + 1) % images.length);
    resetTransform();
  };

  const changeZoom = (delta: number) => {
    setZoom((prev) => {
      const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((prev + delta).toFixed(2))));
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && images.length > 1) goPrev();
      else if (e.key === 'ArrowRight' && images.length > 1) goNext();
      else if (e.key === '+' || e.key === '=') changeZoom(0.5);
      else if (e.key === '-') changeZoom(-0.5);
      else if (e.key === '0') resetTransform();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [images.length]);

  if (!current) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Visor de imagen en tamaño real"
      className="fixed inset-0 z-[80] bg-black/92 backdrop-blur-sm flex flex-col select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Top toolbar */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 bg-black/60 border-b border-white/10 text-white shrink-0">
        <div className="min-w-0 flex items-center gap-3">
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/10 tabular-nums shrink-0">
            {index + 1} / {images.length}
          </span>
          {(current.caption || current.alt) && (
            <p className="text-xs sm:text-sm text-white/85 truncate">
              {current.caption || current.alt}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => changeZoom(-0.5)}
            disabled={zoom <= MIN_ZOOM}
            aria-label="Alejar"
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 flex items-center justify-center transition-colors"
          >
            <ZoomOut className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="min-w-[52px] text-center text-xs font-mono tabular-nums text-white/90">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => changeZoom(0.5)}
            disabled={zoom >= MAX_ZOOM}
            aria-label="Acercar"
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 flex items-center justify-center transition-colors"
          >
            <ZoomIn className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={resetTransform}
            disabled={zoom === 1 && offset.x === 0 && offset.y === 0}
            aria-label="Restablecer zoom"
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 flex items-center justify-center transition-colors"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar visor"
            className="ml-2 w-9 h-9 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Main viewport */}
      <div
        className="relative flex-1 overflow-hidden flex items-center justify-center p-4"
        onWheel={(e) => {
          e.preventDefault();
          changeZoom(e.deltaY < 0 ? 0.35 : -0.35);
        }}
        onPointerDown={(e) => {
          if (zoom <= 1) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          dragStartRef.current = {
            x: e.clientX,
            y: e.clientY,
            origX: offset.x,
            origY: offset.y,
          };
        }}
        onPointerMove={(e) => {
          if (!dragging || !dragStartRef.current) return;
          setOffset({
            x: dragStartRef.current.origX + (e.clientX - dragStartRef.current.x),
            y: dragStartRef.current.origY + (e.clientY - dragStartRef.current.y),
          });
        }}
        onPointerUp={() => {
          setDragging(false);
          dragStartRef.current = null;
        }}
        onPointerCancel={() => {
          setDragging(false);
          dragStartRef.current = null;
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={current.src}
          alt={current.alt ?? 'Foto ampliada'}
          draggable={false}
          onDoubleClick={() => {
            if (zoom > 1) resetTransform();
            else setZoom(2.25);
          }}
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${zoom})`,
          }}
          className={`max-h-full max-w-full object-contain transition-transform ${
            dragging ? 'duration-0 cursor-grabbing' : 'duration-150'
          } ${zoom > 1 ? 'cursor-grab' : 'cursor-zoom-in'}`}
        />

        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Foto anterior"
              className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/80 text-white border border-white/20 flex items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-6 h-6" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Foto siguiente"
              className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/80 text-white border border-white/20 flex items-center justify-center transition-colors"
            >
              <ChevronRight className="w-6 h-6" aria-hidden="true" />
            </button>
          </>
        )}

        <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/60 text-white/75 text-[11px]">
          {zoom > 1
            ? 'Arrastra para recorrer los detalles · Doble clic para restablecer'
            : 'Usa la rueda del mouse, botones +/- o doble clic para acercar'}
        </p>
      </div>

      {/* Bottom thumbnails */}
      {images.length > 1 && (
        <div className="px-4 py-3 bg-black/60 border-t border-white/10 flex items-center justify-center gap-2 overflow-x-auto shrink-0">
          {images.map((img, i) => (
            <button
              key={`${img.src}-${i}`}
              type="button"
              onClick={() => {
                setIndex(i);
                resetTransform();
              }}
              className={`relative w-16 h-11 rounded-lg overflow-hidden border-2 shrink-0 transition-all ${
                i === index
                  ? 'border-[#00B4D8] opacity-100 scale-105'
                  : 'border-transparent opacity-55 hover:opacity-90'
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.src}
                alt={img.alt ?? `Miniatura ${i + 1}`}
                className="w-full h-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
