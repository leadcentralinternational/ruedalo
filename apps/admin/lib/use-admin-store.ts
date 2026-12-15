'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  DEFAULT_PLATFORM_SETTINGS,
  transitionBookingStatus,
  type AdminBooking,
  type AdminDecisionStatus,
  type AdminUserRecord,
  type AdminVehicle,
  type FleetOperationalStatus,
  type KycReviewItem,
  type PlatformSettings,
} from './admin-logic';
import type { UserRole } from './auth-verification';

const ADMIN_STORAGE_KEYS = {
  bookings: 'ruedalo_admin_bookings_v1',
  vehicles: 'ruedalo_admin_vehicles_v1',
  verifications: 'ruedalo_admin_verifications_v1',
  users: 'ruedalo_admin_users_v1',
  settings: 'ruedalo_admin_settings_v1',
};

const listeners = new Map<string, Set<() => void>>();

function subscribeKey(key: string, cb: () => void) {
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(cb);

  const onStorage = (event: StorageEvent) => {
    if (event.key === key) cb();
  };
  window.addEventListener('storage', onStorage);

  return () => {
    set?.delete(cb);
    window.removeEventListener('storage', onStorage);
  };
}

function readRaw(key: string, fallback: string): string {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeRaw(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota errors
  }
  listeners.get(key)?.forEach((cb) => cb());
}

function useStoredState<T>(
  key: string,
  fallbackSerialized: string,
  fallbackValue: T
): [T, (next: T | ((prev: T) => T)) => void] {
  const raw = useSyncExternalStore(
    useCallback((cb) => subscribeKey(key, cb), [key]),
    () => readRaw(key, fallbackSerialized),
    () => fallbackSerialized
  );

  const value = useMemo<T>(() => {
    try {
      const parsed = JSON.parse(raw);
      return parsed === null || parsed === undefined
        ? fallbackValue
        : (parsed as T);
    } catch {
      return fallbackValue;
    }
  }, [raw, fallbackValue]);

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      let current = fallbackValue;
      try {
        const parsed = JSON.parse(readRaw(key, fallbackSerialized));
        if (parsed !== null && parsed !== undefined) current = parsed as T;
      } catch {
        current = fallbackValue;
      }
      const resolved =
        typeof next === 'function' ? (next as (prev: T) => T)(current) : next;
      writeRaw(key, JSON.stringify(resolved));
    },
    [key, fallbackSerialized, fallbackValue]
  );

  return [value, setValue];
}

const EMPTY_ARRAY: never[] = [];
const SEED_SETTINGS_STR = JSON.stringify(DEFAULT_PLATFORM_SETTINGS);

export function useAdminStore() {
  const [bookings, setBookings] = useState<AdminBooking[]>(EMPTY_ARRAY);
  const [vehicles, setVehicles] = useState<AdminVehicle[]>(EMPTY_ARRAY);
  const [verifications, setVerifications] = useState<KycReviewItem[]>(EMPTY_ARRAY);
  const [users, setUsers] = useState<AdminUserRecord[]>(EMPTY_ARRAY);

  const [settings, setSettings] = useStoredState<PlatformSettings>(
    ADMIN_STORAGE_KEYS.settings,
    SEED_SETTINGS_STR,
    DEFAULT_PLATFORM_SETTINGS
  );

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/data', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        users?: AdminUserRecord[];
        vehicles?: AdminVehicle[];
        verifications?: KycReviewItem[];
        bookings?: AdminBooking[];
      };
      if (!data?.ok) return;
      if (Array.isArray(data.users)) setUsers(data.users);
      if (Array.isArray(data.vehicles)) setVehicles(data.vehicles);
      if (Array.isArray(data.verifications)) setVerifications(data.verifications);
      if (Array.isArray(data.bookings)) setBookings(data.bookings);
    } catch {
      // Mantiene estado actual si falla la red
    }
  }, []);

  // Cargar datos reales desde PostgreSQL (0 usuarios/vehículos si la DB está vacía)
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const addBooking = useCallback(
    (record: AdminBooking) => {
      setBookings((prev) => [record, ...prev]);
    },
    [setBookings]
  );

  const updateBookingAction = useCallback(
    (
      bookingId: string,
      action: 'start' | 'complete_release' | 'flag_incident' | 'cancel',
      note?: string
    ) => {
      setBookings((prev) =>
        prev.map((item) =>
          item.id === bookingId
            ? transitionBookingStatus(item, action, note)
            : item
        )
      );
    },
    [setBookings]
  );

  const markPayoutSettled = useCallback(
    (bookingId: string, reference: string) => {
      setBookings((prev) =>
        prev.map((item) =>
          item.id === bookingId
            ? {
                ...item,
                payoutStatus: 'Liquidado',
                payoutReference: reference.trim() || `LIQ-${Date.now().toString().slice(-5)}`,
              }
            : item
        )
      );
    },
    [setBookings]
  );

  const updateDepositStatus = useCallback(
    (bookingId: string, depositStatus: AdminBooking['depositStatus']) => {
      setBookings((prev) =>
        prev.map((item) =>
          item.id === bookingId ? { ...item, depositStatus } : item
        )
      );
    },
    [setBookings]
  );

  const addVehicle = useCallback(
    (vehicle: AdminVehicle) => {
      setVehicles((prev) => [vehicle, ...prev]);
    },
    [setVehicles]
  );

  const updateVehicleStatus = useCallback(
    (vehicleId: string, operationalStatus: FleetOperationalStatus) => {
      setVehicles((prev) =>
        prev.map((v) =>
          v.id === vehicleId ? { ...v, operationalStatus } : v
        )
      );
    },
    [setVehicles]
  );

  const updateVehicleDailyRate = useCallback(
    (vehicleId: string, dailyRate: number) => {
      setVehicles((prev) =>
        prev.map((v) => (v.id === vehicleId ? { ...v, dailyRate } : v))
      );
    },
    [setVehicles]
  );

  const reviewVerification = useCallback(
    (
      itemId: string,
      decision: Extract<AdminDecisionStatus, 'verificado' | 'rechazado'>,
      reviewerNote: string,
      documentId?: string,
      dailyRateUsd?: number
    ) => {
      const targetItem = verifications.find((item) => item.id === itemId);
      if (!targetItem) return;

      let computedGlobalDecision: AdminDecisionStatus = decision;
      const nextDocStatus = decision === 'verificado' ? 'approved' : 'rejected';
      const nextChecklist = targetItem.checklist.map((doc) => {
        if (!documentId || doc.id === documentId) {
          return {
            ...doc,
            docStatus: nextDocStatus,
            value: nextDocStatus,
            reviewerNote: reviewerNote.trim() || doc.reviewerNote,
          };
        }
        return doc;
      });

      if (documentId) {
        const statuses = nextChecklist.map((d) => d.docStatus ?? d.value);
        const hasRejected = statuses.includes('rejected');
        const allApproved =
          statuses.length > 0 &&
          statuses.every((s) => s === 'approved') &&
          (targetItem.kind !== 'identidad' || statuses.length >= 3);
        computedGlobalDecision = hasRejected
          ? 'rechazado'
          : allApproved
            ? 'verificado'
            : 'en_revision';
      }

      setVerifications((prev) =>
        prev.map((item) => {
          if (item.id === itemId) {
            return {
              ...item,
              status: computedGlobalDecision,
              reviewerNote: reviewerNote.trim() || item.reviewerNote,
              checklist: nextChecklist,
            };
          }
          return item;
        })
      );

      void fetch('/api/admin/verifications/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemId,
          kind: targetItem.kind,
          decision,
          reviewerNote,
          ...(documentId ? { documentId } : {}),
          ...(typeof dailyRateUsd === 'number' && dailyRateUsd > 0 ? { dailyRateUsd } : {}),
        }),
      }).then((res) => {
        if (res.ok) void refresh();
      });

      if (targetItem && targetItem.kind === 'identidad') {
        const email = targetItem.applicantEmail.toLowerCase();
        setUsers((prev) =>
          prev.map((u) =>
            u.email.toLowerCase() === email ? { ...u, kycStatus: computedGlobalDecision } : u
          )
        );
      }
      if (targetItem && targetItem.kind === 'vehiculo') {
        const codePart = targetItem.documentCode.split('·')[0].trim().toUpperCase();
        setVehicles((prev) =>
          prev.map((v) =>
            v.plateNumber.toUpperCase() === codePart
              ? {
                  ...v,
                  documentStatus: computedGlobalDecision,
                  operationalStatus:
                    computedGlobalDecision === 'verificado' ? 'Activo' : 'Pausado',
                }
              : v
          )
        );
      }
    },
    [verifications, setVerifications, setUsers, setVehicles, refresh]
  );

  const toggleUserSuspension = useCallback(
    (userId: string) => {
      setUsers((prev) =>
        prev.map((u) =>
          u.id === userId
            ? {
                ...u,
                accountStatus:
                  u.accountStatus === 'Activa' ? 'Suspendida' : 'Activa',
              }
            : u
        )
      );
    },
    [setUsers]
  );

  const updateUserRole = useCallback(
    (userId: string, role: UserRole) => {
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role } : u))
      );
    },
    [setUsers]
  );

  const saveSettings = useCallback(
    (next: PlatformSettings) => {
      setSettings(next);
    },
    [setSettings]
  );

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_PLATFORM_SETTINGS);
  }, [setSettings]);

  return {
    bookings,
    vehicles,
    verifications,
    users,
    settings,
    refresh,
    addBooking,
    updateBookingAction,
    markPayoutSettled,
    updateDepositStatus,
    addVehicle,
    updateVehicleStatus,
    updateVehicleDailyRate,
    reviewVerification,
    toggleUserSuspension,
    updateUserRole,
    saveSettings,
    resetSettings,
  };
}
