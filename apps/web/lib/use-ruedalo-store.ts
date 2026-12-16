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
        const [{ data }, { data: unavailableRanges }] = await Promise.all([
          supabase
            .from('vehicles')
            .select('id, host_id, make, model, year, body_type, city, airport_delivery_available, daily_rate_usd, security_deposit_usd, daily_km_limit, seats, transmission, fuel_type, zone, description, vehicle_photos(public_url, is_cover, sort_order)')
            .eq('status', 'approved')
            .order('created_at', { ascending: false }),
          supabase.rpc('get_vehicle_unavailable_ranges'),
        ]);

        if (!active) return;

        if (Array.isArray(unavailableRanges)) {
          const grouped: Record<string, { start: string; end: string }[]> = {};
          for (const r of unavailableRanges as {
            vehicle_id: string;
            start_at: string;
            end_at: string;
          }[]) {
            if (!r.vehicle_id || !r.start_at || !r.end_at) continue;
            if (!grouped[r.vehicle_id]) grouped[r.vehicle_id] = [];
            grouped[r.vehicle_id].push({ start: r.start_at, end: r.end_at });
          }
          setBookedRangesByVehicle(grouped);
        }

        if (!data) return;

        const mapped: Vehicle[] = data.map((v: Record<string, unknown>) => {
          const body = String(v.body_type ?? 'sedan');
          const fuelRaw = String(v.fuel_type ?? 'Gasolina');
          const fuelLower = fuelRaw.toLowerCase();
          const fuel: Vehicle['fuel'] =
            fuelLower.includes('eléctr') || fuelLower.includes('electr')
              ? 'Eléctrico'
              : fuelLower.includes('híbr') || fuelLower.includes('hybr')
                ? 'Híbrido'
                : 'Gasolina';
          const category: Exclude<VehicleCategory, 'Todos' | 'Aeropuerto'> =
            fuel === 'Eléctrico'
              ? 'Eléctricos'
              : body === '4x4' || body === 'pickup'
                ? '4x4'
                : body === 'suv' || body === 'van'
                  ? 'SUV'
                  : 'Sedán';
          const photos = ((v.vehicle_photos as { public_url: string; is_cover: boolean; sort_order?: number }[] | null) ?? [])
            .slice()
            .sort((a, b) => (a.is_cover === b.is_cover ? (a.sort_order ?? 0) - (b.sort_order ?? 0) : a.is_cover ? -1 : 1));
          const validUrls = photos
            .map((p) => p.public_url)
            .filter((u): u is string => typeof u === 'string' && u.startsWith('http'));
          const imageUrl = validUrls[0] ?? CATEGORY_FALLBACK_IMAGE[category];
          const kmLimit = Number(v.daily_km_limit ?? 300);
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
            transmission: v.transmission === 'manual' ? 'Sincrónico' : 'Automático',
            fuel,
            mileagePolicy: `${kmLimit} km/día incluidos`,
            imageUrl,
            images: validUrls.length > 0 ? validUrls : [imageUrl],
            hostName: 'Anfitrión verificado',
            hostId: String(v.host_id ?? ''),
            hostTrips: 0,
            hostResponseMinutes: 15,
            instantBook: false,
            pickupZone: String(v.zone ?? v.city ?? 'Caracas'),
            description: String(v.description ?? ''),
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
