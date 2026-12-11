'use client';

import { useMemo, useSyncExternalStore, useCallback } from 'react';
import { INITIAL_VEHICLES } from '@/lib/catalog';
import type { BookingRecord, Vehicle } from '@/lib/rental-logic';

export const STORAGE_KEYS = {
  favorites: 'ruedalo_favorites_v1',
  bookings: 'ruedalo_bookings_v1',
  customVehicles: 'ruedalo_custom_vehicles_v1',
};

const EMPTY_SERIALIZED = '[]';
const storageListeners = new Map<string, Set<() => void>>();

function subscribeStorage(key: string, callback: () => void) {
  let set = storageListeners.get(key);
  if (!set) {
    set = new Set();
    storageListeners.set(key, set);
  }
  set.add(callback);

  const onStorage = (event: StorageEvent) => {
    if (event.key === key) callback();
  };
  window.addEventListener('storage', onStorage);

  return () => {
    set?.delete(callback);
    window.removeEventListener('storage', onStorage);
  };
}

function readStorageRaw(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? EMPTY_SERIALIZED;
  } catch {
    return EMPTY_SERIALIZED;
  }
}

function writeStorageRaw(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota errors
  }
  storageListeners.get(key)?.forEach((cb) => cb());
}

export function useStoredList<T>(
  key: string
): [T[], (updater: (prev: T[]) => T[]) => void] {
  const raw = useSyncExternalStore(
    useCallback((cb) => subscribeStorage(key, cb), [key]),
    () => readStorageRaw(key),
    () => EMPTY_SERIALIZED
  );

  const items = useMemo<T[]>(() => {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [raw]);

  const update = useCallback(
    (updater: (prev: T[]) => T[]) => {
      let current: T[] = [];
      try {
        const parsed = JSON.parse(readStorageRaw(key));
        if (Array.isArray(parsed)) current = parsed;
      } catch {
        current = [];
      }
      const next = updater(current);
      writeStorageRaw(key, JSON.stringify(next));
    },
    [key]
  );

  return [items, update];
}

export function useRuedaloStore() {
  const [favoriteIds, setFavoriteIds] = useStoredList<string>(
    STORAGE_KEYS.favorites
  );
  const [bookings, setBookings] = useStoredList<BookingRecord>(
    STORAGE_KEYS.bookings
  );
  const [customVehicles, setCustomVehicles] = useStoredList<Vehicle>(
    STORAGE_KEYS.customVehicles
  );

  const allVehicles = useMemo(
    () => [...customVehicles, ...INITIAL_VEHICLES],
    [customVehicles]
  );

  const favoriteVehicles = useMemo(
    () => allVehicles.filter((v) => favoriteIds.includes(v.id)),
    [allVehicles, favoriteIds]
  );

  const activeBookingsCount = useMemo(
    () => bookings.filter((b) => b.status === 'Confirmada').length,
    [bookings]
  );

  const toggleFavorite = useCallback(
    (vehicleId: string) => {
      setFavoriteIds((prev) =>
        prev.includes(vehicleId)
          ? prev.filter((id) => id !== vehicleId)
          : [...prev, vehicleId]
      );
    },
    [setFavoriteIds]
  );

  const addBooking = useCallback(
    (record: BookingRecord) => {
      setBookings((prev) => [record, ...prev]);
    },
    [setBookings]
  );

  const cancelBooking = useCallback(
    (bookingId: string) => {
      setBookings((prev) =>
        prev.map((item) =>
          item.id === bookingId ? { ...item, status: 'Cancelada' } : item
        )
      );
    },
    [setBookings]
  );

  const publishVehicle = useCallback(
    (vehicle: Vehicle) => {
      setCustomVehicles((prev) => [vehicle, ...prev]);
    },
    [setCustomVehicles]
  );

  return {
    allVehicles,
    customVehicles,
    favoriteIds,
    favoriteVehicles,
    bookings,
    activeBookingsCount,
    toggleFavorite,
    addBooking,
    cancelBooking,
    publishVehicle,
  };
}
