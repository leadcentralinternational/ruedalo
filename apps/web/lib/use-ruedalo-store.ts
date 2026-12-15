'use client';

import { useMemo, useSyncExternalStore, useCallback, useEffect, useState } from 'react';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import { CATEGORY_FALLBACK_IMAGE } from '@/lib/catalog';
import {
  isVehicleAvailableWithBuffer,
  type BookingRecord,
  type Vehicle,
  type VehicleCategory,
} from '@/lib/rental-logic';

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
  const [bookedRangesByVehicle, setBookedRangesByVehicle] = useState<
    Record<string, { start: string; end: string }[]>
  >({});

  useEffect(() => {
    let active = true;
    try {
      const supabase = createBrowserSupabaseClient();
      const loadVehicles = async () => {
        const [{ data }, { data: activeBookings }] = await Promise.all([
          supabase
            .from('vehicles')
            .select('id, host_id, make, model, year, body_type, city, airport_delivery_available, daily_rate_usd, security_deposit_usd, seats, transmission, fuel_type, zone, vehicle_photos(public_url, is_cover, sort_order)')
            .eq('status', 'approved')
            .order('created_at', { ascending: false }),
          supabase
            .from('bookings')
            .select('vehicle_id, trip_range')
            .in('status', ['pending_payment', 'payment_under_review', 'confirmed', 'in_progress']),
        ]);

        if (!active) return;

        if (activeBookings) {
          const grouped: Record<string, { start: string; end: string }[]> = {};
          for (const b of activeBookings as { vehicle_id: string; trip_range: string }[]) {
            const match = String(b.trip_range).match(/^[\[(]([^,]+),([^)\]]+)[\])]$/);
            if (!match) continue;
            const start = match[1].replace(/"/g, '').trim();
            const end = match[2].replace(/"/g, '').trim();
            if (!grouped[b.vehicle_id]) grouped[b.vehicle_id] = [];
            grouped[b.vehicle_id].push({ start, end });
          }
          setBookedRangesByVehicle(grouped);
        }

        if (!data) return;

        const mapped: Vehicle[] = data.map((v: Record<string, unknown>) => {
          const body = String(v.body_type ?? 'sedan');
          const category: VehicleCategory =
            body === '4x4' ? '4x4' : body === 'suv' ? 'SUV' : 'Sedán';
          const photos = ((v.vehicle_photos as { public_url: string; is_cover: boolean; sort_order?: number }[] | null) ?? [])
            .slice()
            .sort((a, b) => (a.is_cover === b.is_cover ? (a.sort_order ?? 0) - (b.sort_order ?? 0) : a.is_cover ? -1 : 1));
          const validUrls = photos
            .map((p) => p.public_url)
            .filter((u): u is string => typeof u === 'string' && u.startsWith('http'));
          const imageUrl = validUrls[0] ?? CATEGORY_FALLBACK_IMAGE[category];
          return {
            id: String(v.id),
            title: `${v.make} ${v.model}`,
            brand: String(v.make),
            model: String(v.model),
            year: Number(v.year),
            category,
            city: String(v.city ?? 'Caracas'),
            airportDelivery: Boolean(v.airport_delivery_available),
            images: validUrls.length > 0 ? validUrls : [imageUrl],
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
            hostId: String(v.host_id ?? ''),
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

  const isVehicleAvailable = useCallback(
    (vehicleId: string, startDate: string, endDate: string) =>
      isVehicleAvailableWithBuffer(
        bookedRangesByVehicle[vehicleId] ?? [],
        startDate,
        endDate,
        2
      ),
    [bookedRangesByVehicle]
  );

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
    isVehicleAvailable,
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
