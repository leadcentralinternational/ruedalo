export type SegmentKey =
  | 'kyc'
  | 'clients'
  | 'vehicles'
  | 'bookings'
  | 'payments'
  | 'payouts'
  | 'disputes'
  | 'comms'
  | 'config'
  | 'storage';

export type EnvTarget = 'preview' | 'production';

export type LedgerScope = 'none' | 'payments' | 'payouts' | 'all';

export type SupabaseBucketId =
  | 'kyc-documents'
  | 'kyv-documents'
  | 'payment-receipts'
  | 'trip-inspections'
  | 'contracts';

export interface SegmentDefinition {
  code: number;
  key: SegmentKey;
  label: string;
  description: string;
  tables: readonly string[];
  supabaseBuckets: readonly SupabaseBucketId[];
  purgeR2: boolean;
  requires: readonly SegmentKey[];
  includedInAll: boolean;
}

export const ALL_SUPABASE_BUCKETS: readonly SupabaseBucketId[] = [
  'kyc-documents',
  'kyv-documents',
  'payment-receipts',
  'trip-inspections',
  'contracts',
] as const;

export const SEGMENTS: readonly SegmentDefinition[] = [
  {
    code: 1,
    key: 'kyc',
    label: 'Validaciones de usuarios (KYC)',
    description:
      'Elimina kyc_documents, purga bucket kyc-documents y resetea estado KYC/identidad/licencia en clients sin borrar cuentas.',
    tables: ['kyc_documents'],
    supabaseBuckets: ['kyc-documents'],
    purgeR2: false,
    requires: [],
    includedInAll: true,
  },
  {
    code: 2,
    key: 'clients',
    label: 'Todos los usuarios del portal (incluye validaciones, vehículos y contratos)',
    description:
      'Elimina clientes y anfitriones (public.clients y auth.users no-admin) junto con todas sus dependencias operativas. Preserva public.users (admins).',
    tables: ['clients'],
    supabaseBuckets: ALL_SUPABASE_BUCKETS,
    purgeR2: true,
    requires: ['kyc', 'vehicles', 'bookings', 'payments', 'payouts', 'disputes', 'comms'],
    includedInAll: true,
  },
  {
    code: 3,
    key: 'vehicles',
    label: 'Vehículos y flota (incluye fotos en R2 y documentos KYV)',
    description:
      'Elimina vehículos, fotos, documentos KYV, extras, bloqueos y purga imágenes en Cloudflare R2 + bucket kyv-documents.',
    tables: [
      'vehicle_photos',
      'vehicle_documents',
      'vehicle_extras',
      'vehicle_blocks',
      'vehicles',
    ],
    supabaseBuckets: ['kyv-documents'],
    purgeR2: true,
    requires: ['bookings'],
    includedInAll: true,
  },
  {
    code: 4,
    key: 'bookings',
    label: 'Historial de contratos y viajes',
    description:
      'Elimina reservas, inspecciones de entrega/devolución, mensajes de viaje y buckets trip-inspections/contracts (arrastra pagos, liquidaciones y disputas por FK).',
    tables: ['messages', 'booking_inspections', 'bookings'],
    supabaseBuckets: ['trip-inspections', 'contracts'],
    purgeR2: false,
    requires: ['payments', 'payouts', 'disputes'],
    includedInAll: true,
  },
  {
    code: 5,
    key: 'payments',
    label: 'Pagos y comprobantes',
    description:
      'Elimina registros de pagos, asientos de pago en ledger_entries y comprobantes en bucket payment-receipts.',
    tables: ['ledger_entries', 'payments'],
    supabaseBuckets: ['payment-receipts'],
    purgeR2: false,
    requires: [],
    includedInAll: true,
  },
  {
    code: 6,
    key: 'payouts',
    label: 'Liquidaciones a anfitriones',
    description:
      'Elimina órdenes de pago/liquidaciones a anfitriones (payouts) y sus asientos en ledger_entries.',
    tables: ['ledger_entries', 'payouts'],
    supabaseBuckets: [],
    purgeR2: false,
    requires: [],
    includedInAll: true,
  },
  {
    code: 7,
    key: 'disputes',
    label: 'Disputas y reseñas',
    description: 'Elimina disputas, mensajes de disputas y calificaciones/reseñas.',
    tables: ['dispute_messages', 'disputes', 'reviews'],
    supabaseBuckets: [],
    purgeR2: false,
    requires: [],
    includedInAll: true,
  },
  {
    code: 8,
    key: 'comms',
    label: 'Notificaciones y chat',
    description: 'Elimina notificaciones del portal y mensajes de chat.',
    tables: ['notifications', 'messages'],
    supabaseBuckets: [],
    purgeR2: false,
    requires: [],
    includedInAll: true,
  },
  {
    code: 9,
    key: 'config',
    label: 'Configuración base y métodos de pago',
    description:
      'Elimina payment_methods, system_settings y exchange_rates (protegido por defecto en modo 0 - All salvo --include-config).',
    tables: ['payment_methods', 'system_settings', 'exchange_rates'],
    supabaseBuckets: [],
    purgeR2: false,
    requires: [],
    includedInAll: false,
  },
  {
    code: 10,
    key: 'storage',
    label: 'Solo almacenamiento de imágenes y documentos (R2 + Supabase Storage)',
    description:
      'Purga todos los archivos de los 5 buckets privados de Supabase Storage y fotos de vehículos en Cloudflare R2 sin borrar tablas SQL.',
    tables: [],
    supabaseBuckets: ALL_SUPABASE_BUCKETS,
    purgeR2: true,
    requires: [],
    includedInAll: true,
  },
] as const;

/**
 * Orden topológico estricto de borrado (hijos -> padres) para respetar FKs sin violaciones.
 */
export const TABLE_DELETE_ORDER: readonly string[] = [
  'dispute_messages',
  'messages',
  'notifications',
  'reviews',
  'disputes',
  'booking_inspections',
  'ledger_entries',
  'payouts',
  'payments',
  'bookings',
  'vehicle_photos',
  'vehicle_documents',
  'vehicle_extras',
  'vehicle_blocks',
  'vehicles',
  'kyc_documents',
  'clients',
  'payment_methods',
  'system_settings',
  'exchange_rates',
  'users',
] as const;

export const ALL_PUBLIC_TABLES: readonly string[] = [
  'users',
  'clients',
  'kyc_documents',
  'vehicles',
  'vehicle_photos',
  'vehicle_documents',
  'vehicle_extras',
  'vehicle_blocks',
  'bookings',
  'booking_inspections',
  'payments',
  'ledger_entries',
  'payouts',
  'disputes',
  'dispute_messages',
  'messages',
  'notifications',
  'reviews',
  'payment_methods',
  'system_settings',
  'exchange_rates',
] as const;

export interface ParsedSelection {
  isAll: boolean;
  segments: SegmentKey[];
}

export interface PlanOptions {
  includeConfig?: boolean;
  includeAdmins?: boolean;
  skipStorage?: boolean;
  userFilter?: string;
}

export interface ExecutionPlan {
  isAll: boolean;
  requestedSegments: SegmentKey[];
  autoIncludedSegments: SegmentKey[];
  resolvedSegments: SegmentKey[];
  tablesToDelete: string[];
  ledgerScope: LedgerScope;
  resetClientKyc: boolean;
  deleteNonAdminAuthUsers: boolean;
  deleteAdmins: boolean;
  supabaseBuckets: SupabaseBucketId[];
  purgeR2: boolean;
  userFilter: string | null;
}

export interface CliArgs {
  env: EnvTarget;
  stats: boolean;
  dryRun: boolean;
  help: boolean;
  yes: boolean;
  allowProduction: boolean;
  includeConfig: boolean;
  includeAdmins: boolean;
  skipStorage: boolean;
  selectionRaw: string | null;
  userFilter: string | null;
}

const SEGMENT_BY_CODE = new Map<number, SegmentDefinition>(
  SEGMENTS.map((seg) => [seg.code, seg])
);

const SEGMENT_BY_KEY = new Map<string, SegmentDefinition>(
  SEGMENTS.map((seg) => [seg.key, seg])
);

const KEY_ALIASES: Record<string, SegmentKey> = {
  kyc: 'kyc',
  validaciones: 'kyc',
  'user-validation': 'kyc',
  clients: 'clients',
  usuarios: 'clients',
  users: 'clients',
  vehicles: 'vehicles',
  vehiculos: 'vehicles',
  flota: 'vehicles',
  bookings: 'bookings',
  contratos: 'bookings',
  viajes: 'bookings',
  payments: 'payments',
  pagos: 'payments',
  payouts: 'payouts',
  liquidaciones: 'payouts',
  disputes: 'disputes',
  disputas: 'disputes',
  resenas: 'disputes',
  comms: 'comms',
  notificaciones: 'comms',
  chat: 'comms',
  config: 'config',
  configuracion: 'config',
  storage: 'storage',
  imagenes: 'storage',
  archivos: 'storage',
};

export function getSegmentByKey(key: SegmentKey): SegmentDefinition {
  const found = SEGMENT_BY_KEY.get(key);
  if (!found) {
    throw new Error(`Segmento desconocido: ${key}`);
  }
  return found;
}

/**
 * Parsea la entrada separada por comas del usuario (ej: "0", "2,5,6", "kyc,pagos").
 */
export function parseSelectionInput(raw: string): ParsedSelection {
  const tokens = raw
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  if (tokens.length === 0) {
    throw new Error('Debes indicar al menos una opción (ej: 0 o 2,5,6).');
  }

  let isAll = false;
  const segments: SegmentKey[] = [];
  const seen = new Set<SegmentKey>();

  for (const token of tokens) {
    if (token === '0' || token === 'all' || token === 'todo' || token === 'integral') {
      isAll = true;
      continue;
    }

    if (/^\d+$/.test(token)) {
      const code = Number(token);
      const seg = SEGMENT_BY_CODE.get(code);
      if (!seg) {
        throw new Error(
          `Opción numérica inválida: "${token}". Opciones válidas: 0 al ${SEGMENTS.length}.`
        );
      }
      if (!seen.has(seg.key)) {
        seen.add(seg.key);
        segments.push(seg.key);
      }
      continue;
    }

    const aliasKey = KEY_ALIASES[token];
    if (!aliasKey) {
      throw new Error(
        `Segmento desconocido: "${token}". Usa números (0-${SEGMENTS.length}) o nombres válidos (${Object.keys(SEGMENT_BY_KEY).join(', ')}).`
      );
    }

    if (!seen.has(aliasKey)) {
      seen.add(aliasKey);
      segments.push(aliasKey);
    }
  }

  return { isAll, segments };
}

/**
 * Expande dependencias FK, determina orden de borrado y alcance de Storage/R2.
 */
export function buildExecutionPlan(
  parsed: ParsedSelection,
  options: PlanOptions = {}
): ExecutionPlan {
  const includeConfig = Boolean(options.includeConfig);
  const includeAdmins = Boolean(options.includeAdmins);
  const skipStorage = Boolean(options.skipStorage);
  const userFilter = options.userFilter?.trim() || null;

  const requestedSet = new Set<SegmentKey>();
  if (parsed.isAll) {
    for (const seg of SEGMENTS) {
      if (seg.includedInAll) {
        requestedSet.add(seg.key);
      }
    }
    if (includeConfig) {
      requestedSet.add('config');
    }
  }

  for (const key of parsed.segments) {
    requestedSet.add(key);
  }

  if (userFilter) {
    if (requestedSet.has('config') || includeAdmins) {
      throw new Error(
        'No se puede combinar --user con el segmento config ni con --include-admins.'
      );
    }
    if (requestedSet.has('storage') && requestedSet.size === 1) {
      throw new Error(
        'Para purgar archivos de un usuario específico combina --user con kyc, vehicles, bookings o clients.'
      );
    }
  }

  // Expansión transitiva de dependencias FK
  const resolvedSet = new Set<SegmentKey>(requestedSet);
  const queue: SegmentKey[] = Array.from(requestedSet);
  while (queue.length > 0) {
    const current = queue.shift()!;
    const def = getSegmentByKey(current);
    for (const dep of def.requires) {
      if (!resolvedSet.has(dep)) {
        resolvedSet.add(dep);
        queue.push(dep);
      }
    }
  }

  const autoIncludedSegments = Array.from(resolvedSet).filter((k) => !requestedSet.has(k));
  const resolvedSegments = SEGMENTS.map((s) => s.key).filter((k) => resolvedSet.has(k));

  // Tablas a borrar en orden topológico estricto
  const tableSet = new Set<string>();
  for (const key of resolvedSegments) {
    const def = getSegmentByKey(key);
    for (const t of def.tables) {
      tableSet.add(t);
    }
  }
  if (includeAdmins) {
    tableSet.add('users');
  }

  const tablesToDelete = TABLE_DELETE_ORDER.filter((t) => tableSet.has(t));

  // Alcance de ledger_entries
  let ledgerScope: LedgerScope = 'none';
  if (resolvedSet.has('bookings') || (resolvedSet.has('payments') && resolvedSet.has('payouts'))) {
    ledgerScope = 'all';
  } else if (resolvedSet.has('payments')) {
    ledgerScope = 'payments';
  } else if (resolvedSet.has('payouts')) {
    ledgerScope = 'payouts';
  }

  // Buckets de Supabase Storage y R2
  const bucketSet = new Set<SupabaseBucketId>();
  let purgeR2 = false;
  if (!skipStorage) {
    for (const key of resolvedSegments) {
      const def = getSegmentByKey(key);
      for (const b of def.supabaseBuckets) {
        bucketSet.add(b);
      }
      if (def.purgeR2) {
        purgeR2 = true;
      }
    }
  }

  const supabaseBuckets = ALL_SUPABASE_BUCKETS.filter((b) => bucketSet.has(b));

  return {
    isAll: parsed.isAll,
    requestedSegments: Array.from(requestedSet),
    autoIncludedSegments,
    resolvedSegments,
    tablesToDelete,
    ledgerScope,
    resetClientKyc: resolvedSet.has('kyc') && !resolvedSet.has('clients'),
    deleteNonAdminAuthUsers: resolvedSet.has('clients'),
    deleteAdmins: includeAdmins,
    supabaseBuckets,
    purgeR2,
    userFilter,
  };
}

export function parseCliArgs(argv: readonly string[]): CliArgs {
  const args: CliArgs = {
    env: 'preview',
    stats: false,
    dryRun: false,
    help: false,
    yes: false,
    allowProduction: false,
    includeConfig: false,
    includeAdmins: false,
    skipStorage: false,
    selectionRaw: null,
    userFilter: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    switch (token) {
      case '--help':
      case '-h':
        args.help = true;
        break;
      case '--stats':
      case '-s':
        args.stats = true;
        break;
      case '--dry-run':
        args.dryRun = true;
        break;
      case '--yes':
      case '--force':
      case '-f':
      case '-y':
        args.yes = true;
        break;
      case '--allow-production':
        args.allowProduction = true;
        break;
      case '--include-config':
        args.includeConfig = true;
        break;
      case '--include-admins':
        args.includeAdmins = true;
        break;
      case '--skip-storage':
        args.skipStorage = true;
        break;
      case '--all':
        args.selectionRaw = '0';
        break;
      case '--env': {
        const val = argv[++i];
        if (val !== 'preview' && val !== 'production') {
          throw new Error(`Entorno inválido para --env: "${val ?? ''}". Usa preview o production.`);
        }
        args.env = val;
        break;
      }
      case '--select':
      case '--segment':
      case '--segments': {
        const val = argv[++i];
        if (!val) {
          throw new Error(`Falta el valor para ${token} (ej: ${token} 2,5,6).`);
        }
        args.selectionRaw = val;
        break;
      }
      case '--user': {
        const val = argv[++i];
        if (!val) {
          throw new Error('Falta el correo o UUID para --user.');
        }
        args.userFilter = val;
        break;
      }
      default:
        throw new Error(`Argumento desconocido: "${token}". Usa --help para ver las opciones.`);
    }
  }

  return args;
}

export function extractSupabaseProjectRef(supabaseUrl: string): string {
  const match = supabaseUrl.match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co/i);
  if (!match?.[1]) {
    throw new Error(`No se pudo extraer el project_ref de NEXT_PUBLIC_SUPABASE_URL: ${supabaseUrl}`);
  }
  return match[1];
}
