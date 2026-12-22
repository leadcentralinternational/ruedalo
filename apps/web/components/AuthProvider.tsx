'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import { readFirstTouchUtm } from '@/lib/utm';
import {
  createInitialIdentityState,
  normalizeIdentityState,
  type AuthProvider as AuthProviderKind,
  type DriverLicenseStep,
  type IdentityDocumentStep,
  type IdentitySelfieStep,
  type IdentityVerificationState,
  type MedicalCertStep,
  type UserAccount,
  type UserRole,
} from '@/lib/auth-verification';

const IDENTITY_STORAGE_KEY = 'ruedalo_identity_verification_v1';
const DEFAULT_IDENTITY_SERIALIZED = JSON.stringify(createInitialIdentityState());
const identityListeners = new Set<() => void>();

function subscribeIdentity(cb: () => void) {
  identityListeners.add(cb);
  const onStorage = (event: StorageEvent) => {
    if (event.key === IDENTITY_STORAGE_KEY) cb();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    identityListeners.delete(cb);
    window.removeEventListener('storage', onStorage);
  };
}

function readIdentityRaw(): string {
  try {
    return window.localStorage.getItem(IDENTITY_STORAGE_KEY) ?? DEFAULT_IDENTITY_SERIALIZED;
  } catch {
    return DEFAULT_IDENTITY_SERIALIZED;
  }
}

function writeIdentityRaw(value: string) {
  try {
    window.localStorage.setItem(IDENTITY_STORAGE_KEY, value);
  } catch {
    // Ignore quota errors
  }
  identityListeners.forEach((cb) => cb());
}

export interface AuthContextValue {
  user: UserAccount | null;
  authLoading: boolean;
  identity: IdentityVerificationState;
  signInWithEmail: (params: { email: string; password: string }) => Promise<unknown>;
  signUpWithEmail: (params: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    role: UserRole;
  }) => Promise<{ session: unknown | null }>;
  signInWithGoogle: (nextPath?: string) => Promise<unknown>;
  updateProfile: (
    patch: Partial<Pick<UserAccount, 'fullName' | 'phone' | 'city' | 'role'>> & {
      firstName?: string;
      lastName?: string;
      birthDate?: string;
      nationalIdType?: 'V' | 'E' | 'P';
      nationalIdNumber?: string;
    }
  ) => Promise<void>;
  signOut: () => Promise<void>;
  submitIdentityDocument: (
    payload: Omit<IdentityDocumentStep, 'status' | 'updatedAt'>
  ) => void;
  submitIdentitySelfie: (
    payload: Omit<IdentitySelfieStep, 'status' | 'updatedAt'>
  ) => void;
  submitDriverLicense: (
    payload: Omit<DriverLicenseStep, 'status' | 'updatedAt'>
  ) => void;
  submitMedicalCert: (
    payload: Omit<MedicalCertStep, 'status' | 'updatedAt'>
  ) => void;
  verifyPhone: (phone: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  initialUser,
  children,
}: {
  initialUser?: UserAccount | null;
  children: React.ReactNode;
}) {
  const hasServerSnapshot = initialUser !== undefined;
  const [user, setUser] = useState<UserAccount | null>(initialUser ?? null);
  const [authLoading, setAuthLoading] = useState<boolean>(!hasServerSnapshot);
  const defaultIdentity = useMemo(() => createInitialIdentityState(), []);
  const syncInFlightRef = useRef(false);

  const rawIdentity = useSyncExternalStore(
    subscribeIdentity,
    readIdentityRaw,
    () => DEFAULT_IDENTITY_SERIALIZED
  );

  const identity = useMemo<IdentityVerificationState>(() => {
    try {
      return normalizeIdentityState(JSON.parse(rawIdentity));
    } catch {
      return defaultIdentity;
    }
  }, [rawIdentity, defaultIdentity]);

  const setIdentity = useCallback(
    (
      next:
        | IdentityVerificationState
        | ((prev: IdentityVerificationState) => IdentityVerificationState)
    ) => {
      let current = defaultIdentity;
      try {
        current = normalizeIdentityState(JSON.parse(readIdentityRaw()));
      } catch {
        current = defaultIdentity;
      }
      const resolved = typeof next === 'function' ? next(current) : next;
      writeIdentityRaw(JSON.stringify(resolved));
    },
    [defaultIdentity]
  );

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | null = null;

    try {
      const supabase = createBrowserSupabaseClient();

      const syncSession = async () => {
        if (syncInFlightRef.current) return;
        syncInFlightRef.current = true;
        try {
          const { data } = await supabase.auth.getUser();
          if (!active) return;
          const authUser = data.user;
          if (!authUser) {
            setUser(null);
            return;
          }

          // Bloquear cuentas administrativas en el portal público
          const { data: isAdmin } = await supabase.rpc('is_admin');
          if (!active) return;
          if (isAdmin === true) {
            await supabase.auth.signOut();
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
                  avatar_url:
                    (authUser.user_metadata?.avatar_url as string | undefined) ?? null,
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

          const localUtm = readFirstTouchUtm();
          if (localUtm && !clientRow?.attribution_first_touch) {
            void supabase
              .from('clients')
              .update({ attribution_first_touch: localUtm })
              .eq('id', authUser.id);
          }

          const providerRaw = authUser.app_metadata?.provider;
          const provider: AuthProviderKind =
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
        } finally {
          syncInFlightRef.current = false;
          if (active) setAuthLoading(false);
        }
      };

      // Si el servidor ya hidrató el usuario inicial, solo sincronizamos en segundo plano
      // (ej. para guardar UTM o verificar cambios sin mostrar loading/flash).
      void syncSession();

      const { data: listener } = supabase.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') {
          setUser(null);
          setAuthLoading(false);
        } else if (
          event === 'SIGNED_IN' ||
          event === 'TOKEN_REFRESHED' ||
          event === 'USER_UPDATED'
        ) {
          void syncSession();
        }
      });
      subscription = listener.subscription;
    } catch {
      if (active) setAuthLoading(false);
    }

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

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
              ...(patch.birthDate !== undefined
                ? { birth_date: patch.birthDate || null }
                : {}),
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
        // Ignore if offline
      }
    },
    [setIdentity]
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
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('ruedalo_auth_user_v1');
        window.localStorage.removeItem('ruedalo_vehicle_verifications_v1');
        window.localStorage.removeItem('ruedalo_bookings_v1');
        window.localStorage.removeItem('ruedalo_custom_vehicles_v1');
      } catch {
        // Ignore storage errors
      }
    }
  }, [setIdentity]);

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

  const submitIdentitySelfie = useCallback(
    (payload: Omit<IdentitySelfieStep, 'status' | 'updatedAt'>) => {
      setIdentity((prev) => ({
        ...prev,
        selfie: {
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

  const submitMedicalCert = useCallback(
    (payload: Omit<MedicalCertStep, 'status' | 'updatedAt'>) => {
      setIdentity((prev) => ({
        ...prev,
        medicalCert: {
          ...payload,
          status: 'en_revision',
          updatedAt: new Date().toISOString(),
        },
      }));
    },
    [setIdentity]
  );

  const verifyPhone = useCallback(
    async (phone: string) => {
      const cleanPhone = phone.trim();
      setIdentity((prev) => ({
        ...prev,
        phone: {
          phone: cleanPhone,
          status: 'verificado',
          verifiedAt: new Date().toISOString(),
        },
      }));
      setUser((prev) => (prev ? { ...prev, phone: cleanPhone } : prev));

      const supabase = createBrowserSupabaseClient();
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        throw new Error('Debes iniciar sesión para guardar tu teléfono.');
      }
      const { error } = await supabase
        .from('clients')
        .update({
          phone_whatsapp: cleanPhone,
          updated_at: new Date().toISOString(),
        })
        .eq('id', data.user.id);
      if (error) {
        throw new Error(error.message);
      }
    },
    [setIdentity]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authLoading,
      identity,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      updateProfile,
      signOut,
      submitIdentityDocument,
      submitIdentitySelfie,
      submitDriverLicense,
      submitMedicalCert,
      verifyPhone,
    }),
    [
      user,
      authLoading,
      identity,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      updateProfile,
      signOut,
      submitIdentityDocument,
      submitIdentitySelfie,
      submitDriverLicense,
      submitMedicalCert,
      verifyPhone,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuthContext(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuthStore debe usarse dentro de <AuthProvider>.');
  }
  return ctx;
}
