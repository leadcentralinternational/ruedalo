'use client';

import { useMemo, useSyncExternalStore, useCallback } from 'react';
import {
  createInitialIdentityState,
  type AuthProvider,
  type DriverLicenseStep,
  type IdentityDocumentStep,
  type IdentityVerificationState,
  type MedicalSelfieStep,
  type UserAccount,
  type UserRole,
  type VehicleVerificationRecord,
} from '@/lib/auth-verification';

const AUTH_STORAGE_KEYS = {
  user: 'ruedalo_auth_user_v1',
  identity: 'ruedalo_identity_verification_v1',
  vehicleVerifications: 'ruedalo_vehicle_verifications_v1',
};

const NULL_SERIALIZED = 'null';
const EMPTY_ARRAY = '[]';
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
    // Ignore quota errors
  }
  listeners.get(key)?.forEach((cb) => cb());
}

function useStoredValue<T>(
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
      return parsed === null ? fallbackValue : (parsed as T);
    } catch {
      return fallbackValue;
    }
  }, [raw, fallbackValue]);

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      let current = fallbackValue;
      try {
        const parsed = JSON.parse(readRaw(key, fallbackSerialized));
        if (parsed !== null) current = parsed as T;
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

const DEFAULT_IDENTITY_SERIALIZED = JSON.stringify(createInitialIdentityState());

export function useAuthStore() {
  const defaultIdentity = useMemo(() => createInitialIdentityState(), []);
  const emptyList = useMemo<VehicleVerificationRecord[]>(() => [], []);

  const [user, setUser] = useStoredValue<UserAccount | null>(
    AUTH_STORAGE_KEYS.user,
    NULL_SERIALIZED,
    null
  );

  const [identity, setIdentity] = useStoredValue<IdentityVerificationState>(
    AUTH_STORAGE_KEYS.identity,
    DEFAULT_IDENTITY_SERIALIZED,
    defaultIdentity
  );

  const [vehicleVerifications, setVehicleVerifications] = useStoredValue<
    VehicleVerificationRecord[]
  >(AUTH_STORAGE_KEYS.vehicleVerifications, EMPTY_ARRAY, emptyList);

  const signIn = useCallback(
    (params: {
      fullName: string;
      email: string;
      phone?: string;
      city?: string;
      role?: UserRole;
      provider: AuthProvider;
    }) => {
      const account: UserAccount = {
        id: `usr-${Date.now()}`,
        fullName: params.fullName.trim(),
        email: params.email.trim().toLowerCase(),
        phone: params.phone?.trim() ?? '+58 412 555 0190',
        city: params.city?.trim() || 'Caracas',
        role: params.role ?? 'ambos',
        provider: params.provider,
        createdAt: new Date().toISOString(),
      };
      setUser(account);
      setIdentity((prev) => ({
        ...prev,
        phone: {
          ...prev.phone,
          phone: prev.phone.phone || account.phone,
        },
      }));
      return account;
    },
    [setUser, setIdentity]
  );

  const updateProfile = useCallback(
    (patch: Partial<Pick<UserAccount, 'fullName' | 'phone' | 'city' | 'role'>>) => {
      setUser((prev) => (prev ? { ...prev, ...patch } : prev));
      if (patch.phone !== undefined) {
        setIdentity((prev) => ({
          ...prev,
          phone: {
            ...prev.phone,
            phone: patch.phone ?? prev.phone.phone,
          },
        }));
      }
    },
    [setUser, setIdentity]
  );

  const signOut = useCallback(() => {
    setUser(null);
  }, [setUser]);

  const submitIdentityDocument = useCallback(
    (payload: Omit<IdentityDocumentStep, 'status' | 'updatedAt'>) => {
      setIdentity((prev) => ({
        ...prev,
        document: {
          ...payload,
          status: 'en_revision',
          updatedAt: new Date().toISOString(),
        },
      }));
    },
    [setIdentity]
  );

  const submitDriverLicense = useCallback(
    (payload: Omit<DriverLicenseStep, 'status' | 'updatedAt'>) => {
      setIdentity((prev) => ({
        ...prev,
        license: {
          ...payload,
          status: 'en_revision',
          updatedAt: new Date().toISOString(),
        },
      }));
    },
    [setIdentity]
  );

  const submitMedicalSelfie = useCallback(
    (payload: Omit<MedicalSelfieStep, 'status' | 'updatedAt'>) => {
      setIdentity((prev) => ({
        ...prev,
        medicalSelfie: {
          ...payload,
          status: 'en_revision',
          updatedAt: new Date().toISOString(),
        },
      }));
    },
    [setIdentity]
  );

  const verifyPhone = useCallback(
    (phone: string) => {
      setIdentity((prev) => ({
        ...prev,
        phone: {
          phone,
          status: 'verificado',
          verifiedAt: new Date().toISOString(),
        },
      }));
    },
    [setIdentity]
  );

  const submitVehicleVerification = useCallback(
    (record: VehicleVerificationRecord) => {
      setVehicleVerifications((prev) => {
        const exists = prev.some((item) => item.vehicleId === record.vehicleId);
        if (exists) {
          return prev.map((item) =>
            item.vehicleId === record.vehicleId ? record : item
          );
        }
        return [record, ...prev];
      });
    },
    [setVehicleVerifications]
  );

  return {
    user,
    identity,
    vehicleVerifications,
    signIn,
    updateProfile,
    signOut,
    submitIdentityDocument,
    submitDriverLicense,
    submitMedicalSelfie,
    verifyPhone,
    submitVehicleVerification,
  };
}
