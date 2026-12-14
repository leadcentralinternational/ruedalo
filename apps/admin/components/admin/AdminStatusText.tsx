'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  PauseCircle,
  ShieldCheck,
  XCircle,
  Wrench,
  CarFront,
} from 'lucide-react';
import type {
  AdminBookingStatus,
  AdminDecisionStatus,
  DepositStatus,
  FleetOperationalStatus,
  PayoutStatus,
} from '@/lib/admin-logic';

export function BookingStatusLabel({ status }: { status: AdminBookingStatus }) {
  switch (status) {
    case 'En curso':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0086A8] whitespace-nowrap">
          <CarFront className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>En curso</span>
        </span>
      );
    case 'Confirmada':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2B4C7E] whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Confirmada</span>
        </span>
      );
    case 'Completada':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Completada</span>
        </span>
      );
    case 'Incidencia':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B91C1C] whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Incidencia</span>
        </span>
      );
    case 'Cancelada':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Cancelada</span>
        </span>
      );
  }
}

export function DecisionStatusLabel({
  status,
}: {
  status: AdminDecisionStatus;
}) {
  switch (status) {
    case 'verificado':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D] whitespace-nowrap">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Verificado</span>
        </span>
      );
    case 'en_revision':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309] whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>En revisión</span>
        </span>
      );
    case 'rechazado':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B91C1C] whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Rechazado</span>
        </span>
      );
    case 'pendiente':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Pendiente</span>
        </span>
      );
  }
}

export function FleetStatusLabel({
  status,
}: {
  status: FleetOperationalStatus;
}) {
  switch (status) {
    case 'Activo':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Activo</span>
        </span>
      );
    case 'En revisión':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309] whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>En revisión</span>
        </span>
      );
    case 'Mantenimiento':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2B4C7E] whitespace-nowrap">
          <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Mantenimiento</span>
        </span>
      );
    case 'Pausado':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] whitespace-nowrap">
          <PauseCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Pausado</span>
        </span>
      );
  }
}

export function DepositStatusLabel({ status }: { status: DepositStatus }) {
  switch (status) {
    case 'Reembolsado':
      return (
        <span className="text-xs font-medium text-[#15803D] whitespace-nowrap">
          Reembolsado
        </span>
      );
    case 'Retenido':
      return (
        <span className="text-xs font-medium text-[#B91C1C] whitespace-nowrap">
          Retenido
        </span>
      );
    case 'En custodia':
    default:
      return (
        <span className="text-xs font-medium text-[#B45309] whitespace-nowrap">
          En custodia
        </span>
      );
  }
}

export function PayoutStatusLabel({ status }: { status: PayoutStatus }) {
  switch (status) {
    case 'Liquidado':
      return (
        <span className="text-xs font-medium text-[#15803D] whitespace-nowrap">
          Liquidado
        </span>
      );
    case 'Retenido':
      return (
        <span className="text-xs font-medium text-[#B91C1C] whitespace-nowrap">
          Retenido
        </span>
      );
    case 'Pendiente':
    default:
      return (
        <span className="text-xs font-medium text-[#B45309] whitespace-nowrap">
          Pendiente
        </span>
      );
  }
}
