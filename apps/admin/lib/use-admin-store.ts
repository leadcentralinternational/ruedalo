'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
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
import {
  INITIAL_ADMIN_BOOKINGS,
  INITIAL_ADMIN_USERS,
  INITIAL_ADMIN_VEHICLES,
  INITIAL_KYC_QUEUE,
} from './admin-seed';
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

const SEED_BOOKINGS_STR = JSON.stringify(INITIAL_ADMIN_BOOKINGS);
const SEED_VEHICLES_STR = JSON.stringify(INITIAL_ADMIN_VEHICLES);
const SEED_KYC_STR = JSON.stringify(INITIAL_KYC_QUEUE);
const SEED_USERS_STR = JSON.stringify(INITIAL_ADMIN_USERS);
const SEED_SETTINGS_STR = JSON.stringify(DEFAULT_PLATFORM_SETTINGS);

export function useAdminStore() {
  const [bookings, setBookings] = useStoredState<AdminBooking[]>(
    ADMIN_STORAGE_KEYS.bookings,
    SEED_BOOKINGS_STR,
    INITIAL_ADMIN_BOOKINGS
  );

  const [vehicles, setVehicles] = useStoredState<AdminVehicle[]>(
    ADMIN_STORAGE_KEYS.vehicles,
    SEED_VEHICLES_STR,
    INITIAL_ADMIN_VEHICLES
  );

  const [verifications, setVerifications] = useStoredState<KycReviewItem[]>(
    ADMIN_STORAGE_KEYS.verifications,
    SEED_KYC_STR,
    INITIAL_KYC_QUEUE
  );

  const [users, setUsers] = useStoredState<AdminUserRecord[]>(
    ADMIN_STORAGE_KEYS.users,
    SEED_USERS_STR,
    INITIAL_ADMIN_USERS
  );

  const [settings, setSettings] = useStoredState<PlatformSettings>(
    ADMIN_STORAGE_KEYS.settings,
    SEED_SETTINGS_STR,
    DEFAULT_PLATFORM_SETTINGS
  );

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
      reviewerNote: string
    ) => {
      let targetItem: KycReviewItem | undefined;
      setVerifications((prev) =>
        prev.map((item) => {
          if (item.id === itemId) {
            targetItem = item;
            return {
              ...item,
              status: decision,
              reviewerNote: reviewerNote.trim() || undefined,
            };
          }
          return item;
        })
      );

      if (targetItem && targetItem.kind === 'identidad') {
        const email = targetItem.applicantEmail.toLowerCase();
        setUsers((prev) =>
          prev.map((u) =>
            u.email.toLowerCase() === email ? { ...u, kycStatus: decision } : u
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
                  documentStatus: decision,
                  operationalStatus:
                    decision === 'verificado' ? 'Activo' : 'Pausado',
                }
              : v
          )
        );
      }
    },
    [setVerifications, setUsers, setVehicles]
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
