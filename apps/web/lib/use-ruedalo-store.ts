'use client';

import { useMemo, useSyncExternalStore, useCallback, useEffect, useState } from 'react';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import { CATEGORY_FALLBACK_IMAGE } from '@/lib/catalog';
import type { BookingRecord, Vehicle, VehicleCategory } from '@/lib/rental-logic';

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
  const [dbVehicles, setDbVehicles] = useState<Vehicle[]>([]);

  useEffect(() => {
    let active = true;
    try {
      const supabase = createBrowserSupabaseClient();
      const loadVehicles = async () => {
        const { data } = await supabase
          .from('vehicles')
          .select('id, host_id, make, model, year, body_type, city, airport_delivery_available, daily_rate_usd, security_deposit_usd, seats, transmission, fuel_type, zone, vehicle_photos(public_url, is_cover)')
          .eq('status', 'approved')
          .order('created_at', { ascending: false });

        if (!active || !data) return;

        const mapped: Vehicle[] = data.map((v: Record<string, unknown>) => {
          const body = String(v.body_type ?? 'sedan');
          const category: VehicleCategory =
            body === '4x4' ? '4x4' : body === 'suv' ? 'SUV' : 'Sedán';
          const photos = (v.vehicle_photos as { public_url: string; is_cover: boolean }[] | null) ?? [];
          const cover = photos.find((p) => p.is_cover) ?? photos[0];
          const imageUrl = cover?.public_url?.startsWith('http')
            ? cover.public_url
            : CATEGORY_FALLBACK_IMAGE[category];
          return {
            id: String(v.id),
            title: `${v.make} ${v.model}`,
            brand: String(v.make),
            model: String(v.model),
            year: Number(v.year),
            category,
            city: String(v.city ?? 'Caracas'),
            airportDelivery: Boolean(v.airport_delivery_available),
            dailyRate: Number(v.daily_rate_usd ?? 0),
            depositAmount: Number(v.security_deposit_usd ?? 0),
            rating: 5.0,
            tripsCount: 0,
            seats: Number(v.seats ?? 5),
            transmission: v.transmission === 'automatic' ? 'Automático' : 'Sincrónico',
            fuel: (String(v.fuel_type ?? 'Gasolina') as Vehicle['fuel']),
            mileagePolicy: '300 km/día incluidos',
            imageUrl,
            hostName: 'Anfitrión verificado',
            hostTrips: 0,
            hostResponseMinutes: 15,
            instantBook: false,
            pickupZone: String(v.zone ?? v.city ?? 'Caracas'),
            description: '',
            features: ['Verificado en RUEDALO'],
          };
        });
        setDbVehicles(mapped);
      };
      void loadVehicles();
    } catch {
      // Mantiene lista vacía si no hay env
    }
    return () => {
      active = false;
    };
  }, []);

  const allVehicles = useMemo(
    () => dbVehicles,
    [dbVehicles]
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
