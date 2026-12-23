#!/usr/bin/env tsx
/**
 * Script interactivo y modular de reinicio/limpieza de Base de Datos y Storage para RUEDALO.
 *
 * Uso interactivo:
 *   npm run db:clean
 *
 * Uso directo por CLI:
 *   npm run db:clean:stats
 *   npm run db:clean:dry -- --all
 *   npm run db:clean -- --select 2,5,6
 *   npm run db:clean -- --select 1 --user cliente@ejemplo.com
 *   npm run db:clean -- --all --env production --allow-production
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  ALL_PUBLIC_TABLES,
  ALL_SUPABASE_BUCKETS,
  SEGMENTS,
  buildExecutionPlan,
  extractSupabaseProjectRef,
  getSegmentByKey,
  parseCliArgs,
  parseSelectionInput,
  type CliArgs,
  type EnvTarget,
  type ExecutionPlan,
  type SupabaseBucketId,
} from './segments';

const PROJECT_ROOT = path.resolve(__dirname, '../..');
const DEFAULT_R2_BUCKETS = ['rentalo-vehicle-photos'] as const;

interface RuntimeContext {
  envTarget: EnvTarget;
  envFilePath: string;
  supabaseUrl: string;
  projectRef: string;
  supabaseSecretKey: string;
  supabaseAccessToken: string;
  r2Client: S3Client | null;
  r2Buckets: string[];
}

interface SystemSnapshot {
  tableCounts: Record<string, number>;
  authTotal: number;
  authAdmins: number;
  authNonAdmins: number;
  supabaseBucketCounts: Record<SupabaseBucketId, number>;
  r2BucketCounts: Record<string, number>;
}

interface ResolvedUserTarget {
  id: string;
  email: string;
  fullName: string;
}

// -----------------------------------------------------------------------------
// 1. Carga de variables de entorno (sin secretos hardcodeados)
// -----------------------------------------------------------------------------
function loadEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) {
    return {};
  }
  const parsed: Record<string, string> = {};
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    parsed[key] = val;
  }
  return parsed;
}

function buildRuntimeContext(envTarget: EnvTarget): RuntimeContext {
  const envFileName = envTarget === 'production' ? '.env.production' : '.env.preview';
  const envFilePath = path.join(PROJECT_ROOT, envFileName);
  const fileVars = loadEnvFile(envFilePath);

  // Respeta variables explícitas en process.env y completa con .env.<entorno>
  const getVar = (key: string): string => (process.env[key] ?? fileVars[key] ?? '').trim();

  const supabaseUrl = getVar('NEXT_PUBLIC_SUPABASE_URL');
  const supabaseSecretKey = getVar('SUPABASE_SECRET_KEY');
  const supabaseAccessToken = getVar('SUPABASE_ACCESS_TOKEN');

  const missing: string[] = [];
  if (!supabaseUrl) missing.push('NEXT_PUBLIC_SUPABASE_URL');
  if (!supabaseSecretKey) missing.push('SUPABASE_SECRET_KEY');
  if (!supabaseAccessToken) missing.push('SUPABASE_ACCESS_TOKEN');

  if (missing.length > 0) {
    throw new Error(
      `Faltan variables requeridas (${missing.join(', ')}) en ${envFileName} o en el entorno actual.`
    );
  }

  const projectRef = extractSupabaseProjectRef(supabaseUrl);

  const r2AccountId = getVar('R2_ACCOUNT_ID');
  const r2AccessKeyId = getVar('R2_ACCESS_KEY_ID');
  const r2SecretAccessKey = getVar('R2_SECRET_ACCESS_KEY');
  const configuredR2Bucket = getVar('R2_BUCKET_NAME');

  const r2BucketSet = new Set<string>();
  if (configuredR2Bucket) r2BucketSet.add(configuredR2Bucket);
  for (const fallbackBucket of DEFAULT_R2_BUCKETS) {
    r2BucketSet.add(fallbackBucket);
  }

  let r2Client: S3Client | null = null;
  if (r2AccountId && r2AccessKeyId && r2SecretAccessKey) {
    r2Client = new S3Client({
      region: 'auto',
      endpoint: `https://${r2AccountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: r2AccessKeyId,
        secretAccessKey: r2SecretAccessKey,
      },
    });
  }

  return {
    envTarget,
    envFilePath,
    supabaseUrl,
    projectRef,
    supabaseSecretKey,
    supabaseAccessToken,
    r2Client,
    r2Buckets: Array.from(r2BucketSet),
  };
}

// -----------------------------------------------------------------------------
// 2. Conectores: Supabase Management API SQL, Storage y Cloudflare R2
// -----------------------------------------------------------------------------
async function fetchWithRetry(
  url: string,
  init: RequestInit,
  attempts = 3
): Promise<Response> {
  let lastError: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fetch(url, init);
    } catch (err) {
      lastError = err;
      if (i < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 400 * i));
      }
    }
  }
  throw lastError;
}

async function runSql<T = Record<string, unknown>>(
  ctx: RuntimeContext,
  query: string
): Promise<T[]> {
  const response = await fetchWithRetry(
    `https://api.supabase.com/v1/projects/${ctx.projectRef}/database/query`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ctx.supabaseAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query }),
    }
  );

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Error SQL en Supabase (${response.status}): ${text}`);
  }

  if (!text.trim()) return [];
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? (parsed as T[]) : [];
}

function supabaseAdminHeaders(ctx: RuntimeContext): Record<string, string> {
  return {
    apikey: ctx.supabaseSecretKey,
    Authorization: `Bearer ${ctx.supabaseSecretKey}`,
    'Content-Type': 'application/json',
  };
}

async function listBucketObjectPaths(
  ctx: RuntimeContext,
  bucket: SupabaseBucketId,
  prefix = ''
): Promise<string[]> {
  const paths: string[] = [];
  let offset = 0;
  const limit = 100;
  const baseUrl = ctx.supabaseUrl.replace(/\/+$/, '');

  while (true) {
    const response = await fetchWithRetry(`${baseUrl}/storage/v1/object/list/${bucket}`, {
      method: 'POST',
      headers: supabaseAdminHeaders(ctx),
      body: JSON.stringify({
        prefix,
        limit,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      }),
    });

    if (response.status === 404) return paths;
    const text = await response.text();
    if (!response.ok) {
      if (/not found/i.test(text)) return paths;
      throw new Error(`Error listando bucket "${bucket}/${prefix}" (${response.status}): ${text}`);
    }

    const data = JSON.parse(text) as Array<{ id: string | null; name: string }>;
    if (!Array.isArray(data) || data.length === 0) break;

    for (const item of data) {
      const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
      // En Supabase Storage, las carpetas virtuales tienen id === null
      if (item.id === null) {
        const nested = await listBucketObjectPaths(ctx, bucket, fullPath);
        paths.push(...nested);
      } else {
        paths.push(fullPath);
      }
    }

    if (data.length < limit) break;
    offset += limit;
  }

  return paths;
}

async function purgeSupabaseBucket(
  ctx: RuntimeContext,
  bucket: SupabaseBucketId,
  prefix = ''
): Promise<number> {
  const paths = await listBucketObjectPaths(ctx, bucket, prefix);
  if (paths.length === 0) return 0;

  const baseUrl = ctx.supabaseUrl.replace(/\/+$/, '');
  let removed = 0;
  const chunkSize = 100;
  for (let i = 0; i < paths.length; i += chunkSize) {
    const batch = paths.slice(i, i + chunkSize);
    const response = await fetchWithRetry(`${baseUrl}/storage/v1/object/${bucket}`, {
      method: 'DELETE',
      headers: supabaseAdminHeaders(ctx),
      body: JSON.stringify({ prefixes: batch }),
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Error eliminando archivos en "${bucket}" (${response.status}): ${text}`);
    }
    removed += batch.length;
  }
  return removed;
}

async function listR2ObjectKeys(
  r2Client: S3Client,
  bucket: string,
  prefix?: string
): Promise<string[]> {
  const keys: string[] = [];
  let continuationToken: string | undefined;

  while (true) {
    try {
      const resp = await r2Client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
          MaxKeys: 1000,
        })
      );

      for (const obj of resp.Contents ?? []) {
        if (obj.Key) keys.push(obj.Key);
      }

      if (!resp.IsTruncated || !resp.NextContinuationToken) break;
      continuationToken = resp.NextContinuationToken;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/NoSuchBucket|NotFound|404/i.test(msg)) {
        return [];
      }
      throw new Error(`Error listando bucket R2 "${bucket}": ${msg}`);
    }
  }

  return keys;
}

async function deleteR2Keys(
  r2Client: S3Client,
  bucket: string,
  keys: string[]
): Promise<number> {
  if (keys.length === 0) return 0;

  let deleted = 0;
  const batchSize = 1000;
  for (let i = 0; i < keys.length; i += batchSize) {
    const batch = keys.slice(i, i + batchSize);
    await r2Client.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: {
          Objects: batch.map((Key) => ({ Key })),
          Quiet: true,
        },
      })
    );
    deleted += batch.length;
  }
  return deleted;
}

function extractR2KeyFromUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.pathname.replace(/^\/+/, '') || null;
  } catch {
    return url.replace(/^\/+/, '') || null;
  }
}

// -----------------------------------------------------------------------------
// 3. Diagnóstico del sistema (conteos actuales)
// -----------------------------------------------------------------------------
async function collectSnapshot(ctx: RuntimeContext): Promise<SystemSnapshot> {
  const unionSql = ALL_PUBLIC_TABLES.map(
    (table) => `SELECT '${table}'::text AS table_name, COUNT(*)::int AS row_count FROM public.${table}`
  ).join('\nUNION ALL\n');

  const [tableRows, authRows] = await Promise.all([
    runSql<{ table_name: string; row_count: number }>(ctx, unionSql),
    runSql<{ total: number; admins: number; non_admins: number }>(
      ctx,
      `SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE id IN (SELECT id FROM public.users))::int AS admins,
        COUNT(*) FILTER (WHERE id NOT IN (SELECT id FROM public.users))::int AS non_admins
      FROM auth.users;`
    ),
  ]);

  const tableCounts: Record<string, number> = {};
  for (const row of tableRows) {
    tableCounts[row.table_name] = Number(row.row_count);
  }

  const supabaseBucketCounts = {} as Record<SupabaseBucketId, number>;
  await Promise.all(
    ALL_SUPABASE_BUCKETS.map(async (bucket) => {
      const files = await listBucketObjectPaths(ctx, bucket);
      supabaseBucketCounts[bucket] = files.length;
    })
  );

  const r2BucketCounts: Record<string, number> = {};
  if (ctx.r2Client) {
    await Promise.all(
      ctx.r2Buckets.map(async (bucket) => {
        const keys = await listR2ObjectKeys(ctx.r2Client!, bucket);
        r2BucketCounts[bucket] = keys.length;
      })
    );
  }

  const authSummary = authRows[0] ?? { total: 0, admins: 0, non_admins: 0 };

  return {
    tableCounts,
    authTotal: Number(authSummary.total),
    authAdmins: Number(authSummary.admins),
    authNonAdmins: Number(authSummary.non_admins),
    supabaseBucketCounts,
    r2BucketCounts,
  };
}

function sqlLiteral(val: string): string {
  return `'${val.replace(/'/g, "''")}'`;
}

async function resolveUserTarget(
  ctx: RuntimeContext,
  userFilter: string
): Promise<ResolvedUserTarget> {
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userFilter);

  const whereClause = isUuid
    ? `u.id = ${sqlLiteral(userFilter)}::uuid`
    : `LOWER(u.email) = LOWER(${sqlLiteral(userFilter)})`;

  const rows = await runSql<{
    id: string;
    email: string;
    full_name: string | null;
    is_admin: boolean;
  }>(
    ctx,
    `SELECT
      u.id::text AS id,
      COALESCE(u.email, '') AS email,
      c.full_name,
      EXISTS (SELECT 1 FROM public.users adm WHERE adm.id = u.id) AS is_admin
    FROM auth.users u
    LEFT JOIN public.clients c ON c.id = u.id
    WHERE ${whereClause}
    LIMIT 1;`
  );

  const match = rows[0];
  if (!match) {
    throw new Error(`No se encontró ningún usuario con "${userFilter}".`);
  }
  if (match.is_admin) {
    throw new Error(
      `El usuario "${match.email}" pertenece a public.users (administrador). No puede limpiarse con --user.`
    );
  }

  return {
    id: match.id,
    email: match.email,
    fullName: match.full_name || '(sin nombre)',
  };
}

// -----------------------------------------------------------------------------
// 4. Construcción y ejecución del SQL transaccional
// -----------------------------------------------------------------------------
function buildLedgerWhereClause(scope: ExecutionPlan['ledgerScope']): string | null {
  if (scope === 'all') return '';
  if (scope === 'payments') {
    return `entry_type IN ('rental_charge', 'deposit_hold', 'deposit_release', 'deposit_retention', 'platform_fee', 'refund', 'dispute_adjustment')`;
  }
  if (scope === 'payouts') {
    return `entry_type IN ('host_earning', 'host_payout')`;
  }
  return null;
}

function buildGlobalCleanupSql(plan: ExecutionPlan): string | null {
  const statements: string[] = [];

  for (const table of plan.tablesToDelete) {
    if (table === 'ledger_entries') {
      const ledgerWhere = buildLedgerWhereClause(plan.ledgerScope);
      if (ledgerWhere === null) continue;
      statements.push(
        `ALTER TABLE public.ledger_entries DISABLE TRIGGER trg_prevent_ledger_mutation;`
      );
      statements.push(
        ledgerWhere
          ? `DELETE FROM public.ledger_entries WHERE ${ledgerWhere};`
          : `DELETE FROM public.ledger_entries;`
      );
      statements.push(
        `ALTER TABLE public.ledger_entries ENABLE TRIGGER trg_prevent_ledger_mutation;`
      );
      continue;
    }

    statements.push(`DELETE FROM public.${table};`);
  }

  if (plan.resetClientKyc) {
    statements.push(
      `ALTER TABLE public.clients DISABLE TRIGGER trg_guard_client_sensitive_columns;`
    );
    statements.push(`
      UPDATE public.clients
      SET
        kyc_status = 'not_submitted',
        kyc_rejection_reason = NULL,
        identity_status = 'not_submitted',
        identity_rejection_reason = NULL,
        driving_status = 'not_submitted',
        driving_rejection_reason = NULL,
        national_id_type = NULL,
        national_id_number = NULL,
        national_id_expires_at = NULL,
        driver_license_number = NULL,
        driver_license_grade = NULL,
        driver_license_expires_at = NULL,
        medical_cert_number = NULL,
        medical_cert_expires_at = NULL,
        updated_at = now();
    `);
    statements.push(
      `ALTER TABLE public.clients ENABLE TRIGGER trg_guard_client_sensitive_columns;`
    );
  }

  if (statements.length === 0) return null;
  return `BEGIN;\n${statements.join('\n')}\nCOMMIT;`;
}

function buildTargetedUserCleanupSql(plan: ExecutionPlan, userId: string): string | null {
  const uid = `${sqlLiteral(userId)}::uuid`;
  const userBookingsSubquery = `SELECT id FROM public.bookings WHERE guest_id = ${uid} OR host_id = ${uid} OR vehicle_id IN (SELECT id FROM public.vehicles WHERE host_id = ${uid})`;
  const userVehiclesSubquery = `SELECT id FROM public.vehicles WHERE host_id = ${uid}`;
  const statements: string[] = [];

  for (const table of plan.tablesToDelete) {
    switch (table) {
      case 'dispute_messages':
        statements.push(
          `DELETE FROM public.dispute_messages WHERE sender_id = ${uid} OR dispute_id IN (SELECT id FROM public.disputes WHERE opened_by = ${uid} OR against_user_id = ${uid} OR booking_id IN (${userBookingsSubquery}));`
        );
        break;
      case 'messages':
        statements.push(
          `DELETE FROM public.messages WHERE sender_id = ${uid} OR booking_id IN (${userBookingsSubquery});`
        );
        break;
      case 'notifications':
        statements.push(`DELETE FROM public.notifications WHERE user_id = ${uid};`);
        break;
      case 'reviews':
        statements.push(
          `DELETE FROM public.reviews WHERE reviewer_id = ${uid} OR reviewee_id = ${uid} OR booking_id IN (${userBookingsSubquery}) OR vehicle_id IN (${userVehiclesSubquery});`
        );
        break;
      case 'disputes':
        statements.push(
          `DELETE FROM public.disputes WHERE opened_by = ${uid} OR against_user_id = ${uid} OR booking_id IN (${userBookingsSubquery});`
        );
        break;
      case 'booking_inspections':
        statements.push(
          `DELETE FROM public.booking_inspections WHERE booking_id IN (${userBookingsSubquery});`
        );
        break;
      case 'ledger_entries': {
        const scopeWhere = buildLedgerWhereClause(plan.ledgerScope);
        if (scopeWhere === null) break;
        const userCond = `(user_id = ${uid} OR booking_id IN (${userBookingsSubquery}))`;
        const fullCond = scopeWhere ? `(${scopeWhere}) AND ${userCond}` : userCond;
        statements.push(
          `ALTER TABLE public.ledger_entries DISABLE TRIGGER trg_prevent_ledger_mutation;`
        );
        statements.push(`DELETE FROM public.ledger_entries WHERE ${fullCond};`);
        statements.push(
          `ALTER TABLE public.ledger_entries ENABLE TRIGGER trg_prevent_ledger_mutation;`
        );
        break;
      }
      case 'payouts':
        statements.push(
          `DELETE FROM public.payouts WHERE recipient_id = ${uid} OR booking_id IN (${userBookingsSubquery});`
        );
        break;
      case 'payments':
        statements.push(
          `DELETE FROM public.payments WHERE user_id = ${uid} OR booking_id IN (${userBookingsSubquery});`
        );
        break;
      case 'bookings':
        statements.push(`DELETE FROM public.bookings WHERE id IN (${userBookingsSubquery});`);
        break;
      case 'vehicle_photos':
        statements.push(
          `DELETE FROM public.vehicle_photos WHERE vehicle_id IN (${userVehiclesSubquery});`
        );
        break;
      case 'vehicle_documents':
        statements.push(
          `DELETE FROM public.vehicle_documents WHERE vehicle_id IN (${userVehiclesSubquery});`
        );
        break;
      case 'vehicle_extras':
        statements.push(
          `DELETE FROM public.vehicle_extras WHERE vehicle_id IN (${userVehiclesSubquery});`
        );
        break;
      case 'vehicle_blocks':
        statements.push(
          `DELETE FROM public.vehicle_blocks WHERE vehicle_id IN (${userVehiclesSubquery});`
        );
        break;
      case 'vehicles':
        statements.push(`DELETE FROM public.vehicles WHERE host_id = ${uid};`);
        break;
      case 'kyc_documents':
        statements.push(`DELETE FROM public.kyc_documents WHERE user_id = ${uid};`);
        break;
      case 'clients':
        statements.push(`DELETE FROM public.clients WHERE id = ${uid};`);
        break;
      default:
        break;
    }
  }

  if (plan.resetClientKyc) {
    statements.push(
      `ALTER TABLE public.clients DISABLE TRIGGER trg_guard_client_sensitive_columns;`
    );
    statements.push(`
      UPDATE public.clients
      SET
        kyc_status = 'not_submitted',
        kyc_rejection_reason = NULL,
        identity_status = 'not_submitted',
        identity_rejection_reason = NULL,
        driving_status = 'not_submitted',
        driving_rejection_reason = NULL,
        national_id_type = NULL,
        national_id_number = NULL,
        national_id_expires_at = NULL,
        driver_license_number = NULL,
        driver_license_grade = NULL,
        driver_license_expires_at = NULL,
        medical_cert_number = NULL,
        medical_cert_expires_at = NULL,
        updated_at = now()
      WHERE id = ${uid};
    `);
    statements.push(
      `ALTER TABLE public.clients ENABLE TRIGGER trg_guard_client_sensitive_columns;`
    );
  }

  if (statements.length === 0) return null;
  return `BEGIN;\n${statements.join('\n')}\nCOMMIT;`;
}

async function deleteAuthUserById(ctx: RuntimeContext, userId: string): Promise<void> {
  const baseUrl = ctx.supabaseUrl.replace(/\/+$/, '');
  const response = await fetchWithRetry(`${baseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: supabaseAdminHeaders(ctx),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Error eliminando auth.users(${userId}) (${response.status}): ${text}`);
  }
}

async function deleteAuthUsers(
  ctx: RuntimeContext,
  options: { includeAdmins: boolean; onlyUserId?: string }
): Promise<number> {
  if (options.onlyUserId) {
    await deleteAuthUserById(ctx, options.onlyUserId);
    return 1;
  }

  const adminRows = await runSql<{ id: string }>(ctx, `SELECT id::text AS id FROM public.users;`);
  const adminIds = new Set(adminRows.map((r) => r.id));

  const baseUrl = ctx.supabaseUrl.replace(/\/+$/, '');
  let deleted = 0;
  let page = 1;
  const perPage = 200;

  while (true) {
    const response = await fetchWithRetry(
      `${baseUrl}/auth/v1/admin/users?page=${page}&per_page=${perPage}`,
      {
        method: 'GET',
        headers: supabaseAdminHeaders(ctx),
      }
    );
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`Error listando auth.users (${response.status}): ${text}`);
    }

    const payload = JSON.parse(text) as { users?: Array<{ id: string; email?: string }> };
    const users = payload.users ?? [];
    if (users.length === 0) break;

    const toDelete = users.filter((u) => options.includeAdmins || !adminIds.has(u.id));
    for (const user of toDelete) {
      await deleteAuthUserById(ctx, user.id);
      deleted += 1;
    }

    // Si borramos usuarios en esta página, la siguiente página se desplaza hacia atrás
    if (toDelete.length === 0) {
      if (users.length < perPage) break;
      page += 1;
    }
  }

  return deleted;
}

// -----------------------------------------------------------------------------
// 5. Interfaz visual, menú numerado y confirmaciones
// -----------------------------------------------------------------------------
function printBanner(ctx: RuntimeContext): void {
  console.log('\n======================================================================');
  console.log('🧹 RUEDALO — Script de Reinicio / Limpieza de Base de Datos y Storage');
  console.log('======================================================================');
  console.log(`  Entorno       : ${ctx.envTarget.toUpperCase()}`);
  console.log(`  Archivo env   : ${path.relative(PROJECT_ROOT, ctx.envFilePath)}`);
  console.log(`  Supabase ref  : ${ctx.projectRef} (${ctx.supabaseUrl})`);
  console.log(
    `  Buckets R2    : ${ctx.r2Client ? ctx.r2Buckets.join(', ') : '⚠️  Sin credenciales R2 configuradas'}`
  );
  console.log('======================================================================\n');
}

function printStats(snapshot: SystemSnapshot): void {
  console.log('📊 Estado actual de PostgreSQL (public.*):');
  for (const table of ALL_PUBLIC_TABLES) {
    const count = snapshot.tableCounts[table] ?? 0;
    const marker = table === 'users' ? ' (admins backoffice)' : '';
    console.log(`  • ${table.padEnd(22)} ${String(count).padStart(6)} registros${marker}`);
  }

  console.log('\n👤 Cuentas en auth.users:');
  console.log(`  • Total                : ${snapshot.authTotal}`);
  console.log(`  • Admins (protegidos)  : ${snapshot.authAdmins}`);
  console.log(`  • Usuarios portal      : ${snapshot.authNonAdmins}`);

  console.log('\n🗂️  Supabase Storage (buckets privados):');
  for (const bucket of ALL_SUPABASE_BUCKETS) {
    console.log(
      `  • ${bucket.padEnd(22)} ${String(snapshot.supabaseBucketCounts[bucket] ?? 0).padStart(6)} archivos`
    );
  }

  console.log('\n🖼️  Cloudflare R2 (imágenes públicas de vehículos):');
  const r2Entries = Object.entries(snapshot.r2BucketCounts);
  if (r2Entries.length === 0) {
    console.log('  • Sin conexión R2 o sin buckets configurados');
  } else {
    for (const [bucket, count] of r2Entries) {
      console.log(`  • ${bucket.padEnd(22)} ${String(count).padStart(6)} objetos`);
    }
  }
  console.log('');
}

function printInteractiveMenu(): void {
  console.log('Escriba separados por coma los datos a vaciar (ej: 2,5,6 o 0 para todo):\n');
  console.log(
    '  0  - All (Reinicio completo de BD + imágenes de vehículos en R2 y documentos en Storage)'
  );
  for (const seg of SEGMENTS) {
    console.log(`  ${String(seg.code).padEnd(2)} - ${seg.label}`);
  }
  console.log('');
}

function printExecutionPlan(
  plan: ExecutionPlan,
  snapshot: SystemSnapshot,
  targetUser: ResolvedUserTarget | null
): void {
  console.log('\n📋 Plan de limpieza a ejecutar:');
  if (targetUser) {
    console.log(`  🎯 Usuario focalizado : ${targetUser.fullName} <${targetUser.email}> (${targetUser.id})`);
  }
  console.log(
    `  ✅ Seleccionados      : ${
      plan.isAll
        ? '0 - All (Reinicio completo operativo)'
        : plan.requestedSegments
            .map((k) => {
              const seg = getSegmentByKey(k);
              return `${seg.code} (${seg.key})`;
            })
            .join(', ')
    }`
  );

  if (plan.autoIncludedSegments.length > 0) {
    console.log(
      `  🔗 Cascadas FK auto   : ${plan.autoIncludedSegments
        .map((k) => {
          const seg = getSegmentByKey(k);
          return `${seg.code} (${seg.key})`;
        })
        .join(', ')}`
    );
  }

  if (plan.tablesToDelete.length > 0) {
    console.log('\n  🗄️  Tablas SQL (orden de borrado):');
    for (const table of plan.tablesToDelete) {
      const current = snapshot.tableCounts[table] ?? 0;
      const scopeHint =
        table === 'ledger_entries' && plan.ledgerScope !== 'all'
          ? ` [solo ${plan.ledgerScope}]`
          : '';
      console.log(`     - public.${table.padEnd(20)} (actual global: ${current})${scopeHint}`);
    }
  }

  if (plan.resetClientKyc) {
    console.log(
      `  🔄 Reseteo KYC        : Se reiniciarán columnas KYC/identidad/licencia en public.clients sin borrar cuentas.`
    );
  }

  if (plan.deleteNonAdminAuthUsers) {
    console.log(
      `  👥 auth.users         : Se eliminarán ${
        targetUser ? '1 cuenta portal' : `${snapshot.authNonAdmins} cuentas portal (no-admin)`
      }.`
    );
  }

  if (plan.supabaseBuckets.length > 0) {
    console.log('\n  🗂️  Buckets Supabase Storage:');
    for (const bucket of plan.supabaseBuckets) {
      console.log(
        `     - ${bucket.padEnd(22)} (actual global: ${snapshot.supabaseBucketCounts[bucket] ?? 0} archivos)`
      );
    }
  }

  if (plan.purgeR2) {
    console.log('\n  🖼️  Cloudflare R2 (imágenes de vehículos):');
    for (const [bucket, count] of Object.entries(snapshot.r2BucketCounts)) {
      console.log(`     - ${bucket.padEnd(22)} (actual global: ${count} objetos)`);
    }
  }

  console.log('\n  🛡️  Elementos preservados:');
  console.log(
    `     - Admins (public.users / auth.users): ${
      plan.deleteAdmins ? '❌ SE ELIMINARÁN (--include-admins)' : `✅ Preservados (${snapshot.authAdmins})`
    }`
  );
  console.log(
    `     - Configuración base (config)       : ${
      plan.resolvedSegments.includes('config')
        ? '❌ SE ELIMINARÁ'
        : '✅ Preservada (payment_methods, system_settings, exchange_rates)'
    }`
  );
  console.log('');
}

function printAuditReport(before: SystemSnapshot, after: SystemSnapshot, plan: ExecutionPlan): void {
  console.log('\n======================================================================');
  console.log('📊 Auditoría post-limpieza (Antes -> Después)');
  console.log('======================================================================');

  if (plan.tablesToDelete.length > 0) {
    console.log('\n  Tablas afectadas:');
    for (const table of plan.tablesToDelete) {
      console.log(
        `    • ${table.padEnd(22)} ${String(before.tableCounts[table] ?? 0).padStart(5)} -> ${after.tableCounts[table] ?? 0}`
      );
    }
  }

  if (plan.deleteNonAdminAuthUsers || plan.deleteAdmins) {
    console.log(
      `\n  auth.users: ${before.authTotal} -> ${after.authTotal} (admins preservados: ${after.authAdmins})`
    );
  }

  if (plan.supabaseBuckets.length > 0) {
    console.log('\n  Supabase Storage:');
    for (const bucket of plan.supabaseBuckets) {
      console.log(
        `    • ${bucket.padEnd(22)} ${String(before.supabaseBucketCounts[bucket] ?? 0).padStart(5)} -> ${after.supabaseBucketCounts[bucket] ?? 0}`
      );
    }
  }

  if (plan.purgeR2) {
    console.log('\n  Cloudflare R2:');
    for (const bucket of Object.keys(before.r2BucketCounts)) {
      console.log(
        `    • ${bucket.padEnd(22)} ${String(before.r2BucketCounts[bucket] ?? 0).padStart(5)} -> ${after.r2BucketCounts[bucket] ?? 0}`
      );
    }
  }

  console.log('\n✅ Limpieza completada correctamente.\n');
}

function printHelp(): void {
  console.log(`
🧹 RUEDALO — Script de Reinicio / Limpieza de Base de Datos y Storage

Uso:
  npm run db:clean                               # Modo interactivo (menú numerado 0-10)
  npm run db:clean:stats                         # Ver conteos actuales sin borrar nada
  npm run db:clean:dry -- --select 2,5,6         # Simular limpieza sin ejecutar cambios
  npm run db:clean -- --select 2,5,6             # Limpieza modular directa (con confirmación)
  npm run db:clean -- --all                      # Reinicio integral (BD + R2 + Storage)

Opciones:
  --select, --segment <lista>   Opciones separadas por coma (ej: 0 | 2,5,6 | kyc,pagos)
  --all                         Equivalente a --select 0 (reinicio completo operativo)
  --user <email|uuid>           Focaliza la limpieza en un único cliente de prueba
  --env <preview|production>    Entorno objetivo (por defecto: preview)
  --stats, -s                   Muestra estadísticas de BD, auth, Storage y R2
  --dry-run                     Muestra el plan y conteos sin eliminar nada
  --include-config              Incluye payment_methods, system_settings y exchange_rates en --all
  --include-admins              ⚠️  Incluye public.users (admins) en el borrado
  --skip-storage                Omite la purga de Supabase Storage y Cloudflare R2
  --yes, --force, -y, -f        Omite confirmación interactiva (bloqueado en production sin --allow-production)
  --allow-production            Autoriza explícitamente ejecución sobre --env production
  --help, -h                    Muestra esta ayuda
`);
}

// -----------------------------------------------------------------------------
// 6. Orquestación principal
// -----------------------------------------------------------------------------
export async function executeCleanup(
  ctx: RuntimeContext,
  plan: ExecutionPlan,
  targetUser: ResolvedUserTarget | null
): Promise<void> {
  // 1. Si es limpieza focalizada de R2 para un usuario, capturar URLs antes de borrar vehicle_photos
  let targetedR2Keys: string[] = [];
  if (plan.purgeR2 && targetUser && ctx.r2Client) {
    const photoRows = await runSql<{ url: string }>(
      ctx,
      `SELECT vp.url
       FROM public.vehicle_photos vp
       JOIN public.vehicles v ON v.id = vp.vehicle_id
       WHERE v.host_id = ${sqlLiteral(targetUser.id)}::uuid;`
    );
    targetedR2Keys = photoRows
      .map((r) => extractR2KeyFromUrl(r.url))
      .filter((k): k is string => Boolean(k));
  }

  // 2. Ejecutar borrado SQL atómico
  const sql = targetUser
    ? buildTargetedUserCleanupSql(plan, targetUser.id)
    : buildGlobalCleanupSql(plan);

  if (sql) {
    console.log('🗄️  Ejecutando limpieza SQL transaccional...');
    await runSql(ctx, sql);
    console.log('   ✅ Tablas PostgreSQL limpiadas.');
  }

  // 3. Eliminar cuentas en auth.users si aplica
  if (plan.deleteNonAdminAuthUsers || plan.deleteAdmins) {
    console.log('👥 Eliminando cuentas en auth.users...');
    const removedUsers = await deleteAuthUsers(ctx, {
      includeAdmins: plan.deleteAdmins,
      onlyUserId: targetUser?.id,
    });
    console.log(`   ✅ ${removedUsers} cuenta(s) eliminada(s) en auth.users.`);
  }

  // 4. Purgar buckets privados en Supabase Storage
  if (plan.supabaseBuckets.length > 0) {
    console.log('🗂️  Purgando buckets privados en Supabase Storage...');
    for (const bucket of plan.supabaseBuckets) {
      const prefix = targetUser ? targetUser.id : '';
      const removed = await purgeSupabaseBucket(ctx, bucket, prefix);
      console.log(`   ✅ ${bucket}: ${removed} archivo(s) eliminado(s).`);
    }
  }

  // 5. Purgar imágenes de vehículos en Cloudflare R2
  if (plan.purgeR2) {
    if (!ctx.r2Client) {
      console.log('⚠️  Se omitió la purga de R2 porque faltan credenciales R2 en el entorno.');
    } else {
      console.log('🖼️  Purgando imágenes en Cloudflare R2...');
      for (const bucket of ctx.r2Buckets) {
        const keys = targetUser
          ? targetedR2Keys
          : await listR2ObjectKeys(ctx.r2Client, bucket);
        const removed = await deleteR2Keys(ctx.r2Client, bucket, keys);
        console.log(`   ✅ R2/${bucket}: ${removed} objeto(s) eliminado(s).`);
      }
    }
  }
}

async function promptForSelection(): Promise<string | null> {
  printInteractiveMenu();
  const rl = readline.createInterface({ input, output });
  try {
    const answer = (await rl.question('Selección (separada por comas, o "salir"): ')).trim();
    if (!answer || /^(salir|exit|q|cancel|cancelar)$/i.test(answer)) {
      return null;
    }
    return answer;
  } finally {
    rl.close();
  }
}

async function confirmExecution(args: CliArgs, plan: ExecutionPlan): Promise<boolean> {
  if (args.env === 'production' && !args.allowProduction) {
    throw new Error(
      'Seguridad: para ejecutar limpieza en --env production debes pasar explícitamente --allow-production.'
    );
  }

  if (args.yes) {
    if (args.env === 'production' || plan.deleteAdmins) {
      throw new Error(
        'Seguridad: --yes/--force no está permitido en production ni con --include-admins; requiere confirmación interactiva.'
      );
    }
    return true;
  }

  const rl = readline.createInterface({ input, output });
  try {
    const highRisk = args.env === 'production' || plan.isAll || plan.deleteAdmins;
    if (highRisk) {
      const phrase = args.env === 'production' ? 'VACIAR PRODUCCION' : 'VACIAR RUEDALO';
      console.log('⚠️  ADVERTENCIA CRÍTICA: Esta acción es destructiva e irreversible.');
      const typed = (await rl.question(`Escribe exactamente "${phrase}" para confirmar: `)).trim();
      return typed === phrase;
    }

    const answer = (await rl.question('¿Confirmas ejecutar esta limpieza? (s/N): ')).trim().toLowerCase();
    return ['s', 'si', 'sí', 'y', 'yes'].includes(answer);
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));

  if (args.help) {
    printHelp();
    return;
  }

  const ctx = buildRuntimeContext(args.env);
  printBanner(ctx);

  console.log('🔍 Consultando estado actual de BD, Storage y R2...');
  const beforeSnapshot = await collectSnapshot(ctx);

  if (args.stats) {
    printStats(beforeSnapshot);
    return;
  }

  let selectionRaw = args.selectionRaw;
  if (!selectionRaw) {
    selectionRaw = await promptForSelection();
    if (!selectionRaw) {
      console.log('❌ Operación cancelada por el usuario.');
      return;
    }
  }

  const parsed = parseSelectionInput(selectionRaw);
  const plan = buildExecutionPlan(parsed, {
    includeConfig: args.includeConfig,
    includeAdmins: args.includeAdmins,
    skipStorage: args.skipStorage,
    userFilter: args.userFilter ?? undefined,
  });

  const targetUser = plan.userFilter ? await resolveUserTarget(ctx, plan.userFilter) : null;

  printExecutionPlan(plan, beforeSnapshot, targetUser);

  if (args.dryRun) {
    console.log('🧪 DRY-RUN completado: no se realizó ningún cambio en BD ni Storage.');
    return;
  }

  const confirmed = await confirmExecution(args, plan);
  if (!confirmed) {
    console.log('❌ Limpieza cancelada por el usuario.');
    return;
  }

  await executeCleanup(ctx, plan, targetUser);

  const afterSnapshot = await collectSnapshot(ctx);
  printAuditReport(beforeSnapshot, afterSnapshot, plan);
}

if (require.main === module) {
  main().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`\n❌ Error: ${message}\n`);
    process.exit(1);
  });
}
