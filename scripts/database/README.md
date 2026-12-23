# 🗄️ Scripts de Base de Datos — RUEDALO

Herramienta modular e interactiva para diagnosticar, limpiar por segmentos específicos o reiniciar integralmente la base de datos PostgreSQL (Supabase), cuentas `auth.users`, buckets privados de Supabase Storage e imágenes públicas de vehículos en Cloudflare R2.

## 🚀 Uso Rápido (Modo Interactivo)

```bash
npm run db:clean
```

El script mostrará el entorno activo y te pedirá los números separados por coma de lo que deseas vaciar (por ejemplo `2,5,6` o `0` para todo):

```text
Escriba separados por coma los datos a vaciar (ej: 2,5,6 o 0 para todo):

  0  - All (Reinicio completo de BD + imágenes de vehículos en R2 y documentos en Storage)
  1  - Validaciones de usuarios (KYC: documentos + reseteo de estado, conserva cuentas)
  2  - Todos los usuarios del portal (incluye validaciones, vehículos y contratos)
  3  - Vehículos y flota (incluye fotos en R2 y documentos KYV)
  4  - Historial de contratos y viajes
  5  - Pagos y comprobantes
  6  - Liquidaciones a anfitriones
  7  - Disputas y reseñas
  8  - Notificaciones y chat
  9  - Configuración base y métodos de pago
  10 - Solo almacenamiento de imágenes y documentos (R2 + Supabase Storage)
```

## 📋 Comandos Disponibles

```bash
# Ver conteos actuales de tablas, auth.users, Supabase Storage y Cloudflare R2 (solo lectura)
npm run db:clean:stats

# Simular limpieza sin borrar nada (--dry-run)
npm run db:clean:dry -- --all
npm run db:clean:dry -- --select 2,5,6

# Limpieza modular directa por números o nombres
npm run db:clean -- --select 1,5,6
npm run db:clean -- --segment kyc,pagos

# Reinicio integral operativo (BD + Storage + imágenes de vehículos en R2)
npm run db:clean -- --all

# Reinicio integral incluyendo configuración base (métodos de pago y settings)
npm run db:clean -- --all --include-config

# Limpiar o resetear solo un usuario de prueba puntual
npm run db:clean -- --select 1 --user cliente@ejemplo.com
npm run db:clean -- --select 2 --user cliente@ejemplo.com

# Ejecutar contra entorno de producción (requiere flag explícito y frase de confirmación)
npm run db:clean -- --env production --allow-production --select 4
```

## 🧩 Matriz de Segmentos y Dependencias

| Código | Clave | Tablas PostgreSQL | Storage / R2 | Cascadas automáticas / Notas |
|---|---|---|---|---|
| `0` | `all` | Todas las operativas (`1`–`8`) | 5 buckets privados + R2 | Preserva `public.users` (admins) y `config` salvo `--include-admins` / `--include-config`. |
| `1` | `kyc` | `kyc_documents` + reset KYC en `clients` | `kyc-documents` | Conserva las cuentas de clientes y los regresa a Nivel 0 (`not_submitted`). |
| `2` | `clients` | `clients` + `auth.users` (no-admin) | Todos los buckets + R2 | Arrastra `kyc`, `vehicles`, `bookings`, `payments`, `payouts`, `disputes`, `comms`. |
| `3` | `vehicles` | `vehicle_photos`, `vehicle_documents`, `vehicle_extras`, `vehicle_blocks`, `vehicles` | `kyv-documents` + R2 (`rentalo-vehicle-photos`, `R2_BUCKET_NAME`) | Arrastra `bookings` (y sus hijos financieros) por FK `NO ACTION`. |
| `4` | `bookings` | `messages`, `booking_inspections`, `bookings` | `trip-inspections`, `contracts` | Arrastra `payments`, `payouts` y `disputes` por FK `NO ACTION`. |
| `5` | `payments` | `payments` + asientos de pago en `ledger_entries` | `payment-receipts` | Maneja `trg_prevent_ledger_mutation` en transacción atómica. |
| `6` | `payouts` | `payouts` + asientos de liquidación en `ledger_entries` | — | Maneja `trg_prevent_ledger_mutation` en transacción atómica. |
| `7` | `disputes` | `dispute_messages`, `disputes`, `reviews` | — | Independiente. |
| `8` | `comms` | `notifications`, `messages` | — | Independiente. |
| `9` | `config` | `payment_methods`, `system_settings`, `exchange_rates` | — | Protegido por defecto en `0 - All`. |
| `10` | `storage` | — | 5 buckets privados + R2 | Purga únicamente archivos/imágenes sin borrar tablas SQL. |

## 🔧 Opciones CLI

| Flag | Descripción |
|---|---|
| `--select`, `--segment <lista>` | Lista separada por coma de códigos (`0`–`10`) o nombres (`kyc,pagos,liquidaciones`). |
| `--all` | Equivalente a `--select 0`. |
| `--user <email\|uuid>` | Restringe el borrado/reseteo a un único usuario portal (bloqueado para admins). |
| `--env <preview\|production>` | Archivo de entorno a cargar (`.env.preview` por defecto o `.env.production`). |
| `--stats`, `-s` | Muestra conteo actual de todas las tablas y buckets sin modificar datos. |
| `--dry-run` | Calcula y muestra el plan completo sin ejecutar cambios. |
| `--include-config` | Incluye `payment_methods`, `system_settings` y `exchange_rates` en `--all`. |
| `--include-admins` | ⚠️ Incluye cuentas administradoras (`public.users` y su `auth.users`). |
| `--skip-storage` | Omite la purga de Supabase Storage y Cloudflare R2. |
| `--yes`, `-y` | Omite la confirmación interactiva (prohibido en `production` y con `--include-admins`). |
| `--allow-production` | Autorización explícita requerida para escribir en `--env production`. |

## 🔒 Requisitos de Variables de Entorno

El script lee automáticamente `.env.preview` (o `.env.production` con `--env production`) desde la raíz del repositorio:

- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `SUPABASE_ACCESS_TOKEN`
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` (requeridas para purgar imágenes en Cloudflare R2)
