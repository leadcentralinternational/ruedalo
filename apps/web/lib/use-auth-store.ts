'use client';

import { useMemo, useSyncExternalStore, useCallback, useEffect } from 'react';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import { readFirstTouchUtm } from '@/lib/utm';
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

  // Sincronizar sesión real de Supabase Auth -> UserAccount + public.clients
  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | null = null;

    try {
      const supabase = createBrowserSupabaseClient();

      const syncSession = async () => {
        const { data } = await supabase.auth.getUser();
        if (!active) return;
        const authUser = data.user;
        if (!authUser) {
          setUser(null);
          return;
        }

        let { data: clientRow } = await supabase
          .from('clients')
          .select('full_name, phone_whatsapp, city, user_mode, attribution_first_touch')
          .eq('id', authUser.id)
          .maybeSingle();

        if (!clientRow) {
          const derivedName =
            (authUser.user_metadata?.full_name as string | undefined) ||
            (authUser.user_metadata?.name as string | undefined) ||
            authUser.email?.split('@')[0] ||
            'Usuario RUEDALO';

          const { data: inserted } = await supabase
            .from('clients')
            .upsert(
              {
                id: authUser.id,
                full_name: derivedName,
                avatar_url: (authUser.user_metadata?.avatar_url as string | undefined) ?? null,
                phone_whatsapp:
                  (authUser.user_metadata?.phone_whatsapp as string | undefined) ?? null,
                user_mode:
                  (authUser.user_metadata?.user_mode as string | undefined) ?? 'ambos',
              },
              { onConflict: 'id' }
            )
            .select('full_name, phone_whatsapp, city, user_mode, attribution_first_touch')
            .maybeSingle();
          clientRow = inserted;
        }

        if (!active) return;

        // Guardar UTM first-touch si existe localmente y aún no está en DB
        const localUtm = readFirstTouchUtm();
        if (localUtm && !clientRow?.attribution_first_touch) {
          void supabase
            .from('clients')
            .update({ attribution_first_touch: localUtm })
            .eq('id', authUser.id);
        }

        const providerRaw = authUser.app_metadata?.provider;
        const provider: AuthProvider =
          providerRaw === 'google' || providerRaw === 'apple' ? providerRaw : 'email';

        setUser({
          id: authUser.id,
          fullName:
            clientRow?.full_name ||
            (authUser.user_metadata?.full_name as string | undefined) ||
            (authUser.user_metadata?.name as string | undefined) ||
            authUser.email?.split('@')[0] ||
            'Usuario RUEDALO',
          email: authUser.email ?? '',
          phone:
            clientRow?.phone_whatsapp ||
            (authUser.user_metadata?.phone_whatsapp as string | undefined) ||
            '',
          city: clientRow?.city || 'Caracas',
          role: (clientRow?.user_mode as UserRole | undefined) || 'ambos',
          provider,
          createdAt: authUser.created_at,
        });
      };

      void syncSession();

      const { data: listener } = supabase.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') {
          setUser(null);
        } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          void syncSession();
        }
      });
      subscription = listener.subscription;
    } catch {
      // Si faltan variables en build/test, mantiene modo local
    }

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [setUser]);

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
    async (
      patch: Partial<Pick<UserAccount, 'fullName' | 'phone' | 'city' | 'role'>> & {
        firstName?: string;
        lastName?: string;
        birthDate?: string;
        nationalIdType?: 'V' | 'E' | 'P';
        nationalIdNumber?: string;
      }
    ) => {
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

      try {
        const supabase = createBrowserSupabaseClient();
        const { data } = await supabase.auth.getUser();
        if (data.user) {
          await supabase
            .from('clients')
            .update({
              ...(patch.firstName !== undefined ? { first_name: patch.firstName } : {}),
              ...(patch.lastName !== undefined ? { last_name: patch.lastName } : {}),
              ...(patch.fullName !== undefined ? { full_name: patch.fullName } : {}),
              ...(patch.phone !== undefined ? { phone_whatsapp: patch.phone } : {}),
              ...(patch.city !== undefined ? { city: patch.city } : {}),
              ...(patch.role !== undefined ? { user_mode: patch.role } : {}),
              ...(patch.birthDate !== undefined ? { birth_date: patch.birthDate || null } : {}),
              ...(patch.nationalIdType !== undefined
                ? { national_id_type: patch.nationalIdType }
                : {}),
              ...(patch.nationalIdNumber !== undefined
                ? { national_id_number: patch.nationalIdNumber || null }
                : {}),
              updated_at: new Date().toISOString(),
            })
            .eq('id', data.user.id);
        }
      } catch {
        // Ignore if not connected
      }
    },
    [setUser, setIdentity]
  );

  const signOut = useCallback(async () => {
    try {
      const supabase = createBrowserSupabaseClient();
      await supabase.auth.signOut();
    } catch {
      // Ignore if client unavailable
    }
    setUser(null);
    setIdentity(createInitialIdentityState(''));
    setVehicleVerifications([]);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('ruedalo_bookings_v1');
        window.localStorage.removeItem('ruedalo_custom_vehicles_v1');
      } catch {
        // Ignore storage errors
      }
    }
  }, [setUser, setIdentity, setVehicleVerifications]);

  const signInWithEmail = useCallback(
    async (params: { email: string; password: string }) => {
      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: params.email.trim().toLowerCase(),
        password: params.password,
      });
      if (error) throw error;
      return data;
    },
    []
  );

  const signUpWithEmail = useCallback(
    async (params: {
      fullName: string;
      email: string;
      phone: string;
      password: string;
      role: UserRole;
    }) => {
      const supabase = createBrowserSupabaseClient();
      const redirectTo =
        typeof window !== 'undefined'
          ? `${window.location.origin}/auth/callback`
          : undefined;

      const { data, error } = await supabase.auth.signUp({
        email: params.email.trim().toLowerCase(),
        password: params.password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            full_name: params.fullName.trim(),
            phone_whatsapp: params.phone.trim(),
            user_mode: params.role,
          },
        },
      });
      if (error) throw error;
      return data;
    },
    []
  );

  const signInWithGoogle = useCallback(async (nextPath = '/perfil') => {
    const supabase = createBrowserSupabaseClient();
    const redirectTo =
      typeof window !== 'undefined'
        ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`
        : undefined;

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    });
    if (error) throw error;
    return data;
  }, []);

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
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    updateProfile,
    signOut,
    submitIdentityDocument,
    submitDriverLicense,
    submitMedicalSelfie,
    verifyPhone,
    submitVehicleVerification,
  };
}
