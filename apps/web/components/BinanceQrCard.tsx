'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ExternalLink, QrCode, ZoomIn } from 'lucide-react';
import type { ResolvedBinanceQrDisplay } from '@/lib/binance-pay';

interface BinanceQrCardProps {
  display: ResolvedBinanceQrDisplay;
  onZoomImage?: (src: string, caption: string) => void;
}

export default function BinanceQrCard({ display, onZoomImage }: BinanceQrCardProps) {
  const [generatedDataUrl, setGeneratedDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState(false);

  useEffect(() => {
    let active = true;
    if (!display.qrTextToEncode) {
      setGeneratedDataUrl(null);
      setQrError(false);
      return;
    }

    QRCode.toDataURL(display.qrTextToEncode, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F1E36',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!active) return;
        setGeneratedDataUrl(url);
        setQrError(false);
      })
      .catch(() => {
        if (!active) return;
        setGeneratedDataUrl(null);
        setQrError(true);
      });

    return () => {
      active = false;
    };
  }, [display.qrTextToEncode]);

  const activeQrSrc = display.qrImageUrl ?? generatedDataUrl;

  return (
    <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB]/70 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F1E36]">
          <QrCode className="w-4 h-4 text-[#B45309]" aria-hidden="true" />
          <span>Escanea con Binance Pay</span>
        </span>
        <span
          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
            display.amountPrefilled
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-amber-100 text-amber-900 border-amber-300'
          }`}
        >
          {display.badgeText}
        </span>
      </div>

      {activeQrSrc ? (
        <div className="flex flex-col items-center">
          <button
            type="button"
            onClick={() => onZoomImage?.(activeQrSrc, display.badgeText)}
            className="relative group rounded-2xl bg-white border border-[#E2E8F0] p-3 shadow-xs cursor-zoom-in"
            title="Ampliar código QR"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeQrSrc}
              alt="Código QR de pago Binance"
              className="w-48 h-48 object-contain"
            />
            <span className="absolute bottom-2 right-2 w-7 h-7 rounded-lg bg-[#0F1E36]/80 text-white flex items-center justify-center opacity-80 group-hover:opacity-100 transition-opacity">
              <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </button>
          <p className="mt-1.5 text-[11px] text-[#64748B]">
            Toca el QR para ampliarlo en pantalla completa
          </p>
        </div>
      ) : qrError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          No se pudo renderizar el QR automáticamente. Usa los datos de cuenta abajo para transferir.
        </div>
      ) : display.mode === 'manual_copy_only' ? (
        <div className="rounded-lg border border-amber-200 bg-white/80 px-3 py-2.5 text-xs text-amber-900 leading-relaxed">
          Aún no hay una imagen o enlace QR cargado para Binance Pay. Puedes pagar copiando el{' '}
          <strong>Pay ID / Correo</strong> y el monto exacto abajo.
        </div>
      ) : (
        <div className="h-40 flex items-center justify-center text-xs text-[#64748B]">
          Generando código QR...
        </div>
      )}

      <p className="text-[11px] text-[#475569] leading-relaxed">{display.instructionText}</p>

      {display.checkoutUrl && (
        <a
          href={display.checkoutUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full min-h-[38px] px-3 py-2 rounded-lg bg-[#FCD535] hover:bg-[#F0C419] text-[#0F1E36] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <span>Abrir en Binance</span>
          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
        </a>
      )}
    </div>
  );
}
