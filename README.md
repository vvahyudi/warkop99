# Warkop99 — F&B Outlet Operations MVP

Full-stack operational dashboard for **Shift Roster Scheduling** and **Daily Stock Tracking**, built with TanStack Start, Tailwind CSS v4, shadcn/ui, Drizzle ORM, Zod, and Neon PostgreSQL.

## Tech Stack
- **Framework:** TanStack Start (React 19 + TypeScript + TanStack Router + TanStack Query)
- **Styling:** Tailwind CSS v4 + shadcn/ui (Radix UI primitives)
- **Database:** Neon PostgreSQL (`@neondatabase/serverless`)
- **ORM:** Drizzle ORM + `drizzle-kit`
- **Validation:** Zod

## Setup & Local Development

1. **Install dependencies:**
   ```bash
   bun install
   ```

2. **Configure Neon PostgreSQL:**
   Copy `.env.example` to `.env` and fill in your Neon connection string:
   ```bash
   cp .env.example .env
   ```

3. **Push schema & run seed:**
   ```bash
   bun run db:push
   bun run db:seed
   ```

4. **Start development server:**
   ```bash
   bun run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Deploy to Cloudflare Workers

Konfigurasi deployment menggunakan `@cloudflare/vite-plugin` dan `wrangler.jsonc` pada subdomain custom domain **`https://warkop99.aqeelnaseeha.id`** (region placement `aws:ap-southeast-1` dekat dengan Neon, `nodejs_compat`, Workers Logs & Traces aktif, `workers_dev` & `preview_urls` dimatikan).

1. **Set secret `DATABASE_URL` dan `APP_PIN` (6 angka) di Cloudflare Workers** (cukup sekali):
   ```bash
   bunx wrangler secret put DATABASE_URL
   bunx wrangler secret put APP_PIN
   ```
2. **Deploy ke Cloudflare Workers:**
   ```bash
   bun run deploy
   ```
   Atau uji paket build tanpa upload dengan `bun run deploy:dry-run`.

## Routes
- `/` — Dashboard Operasional (Papan shift harian + ringkasan stok + grafik 7 hari masak vs terjual)
- `/roster` — Shift Roster Scheduling (Kalender Bulanan click-to-cycle + popover cover/catatan + Template Mingguan khusus shift kerja + generator bulanan anti-timpa OFF + aturan libur 1× per 2 minggu: P1 tgl 1–14 & P2 tgl 15–akhir)
- `/stock` — Stok Harian (Buku stok bulanan + auto-carryover Opening Freezer + Closing Freezer, Sisa Teoritis, Selisih + KPI bulanan)
- `/reports` — Laporan Operasional (Rekap shift & kehadiran per kru, rincian Sakit/Izin/Cover, laporan stok harian, export CSV & PDF)
- `/employees` — Master Data (Kelola kru aktif/non-aktif, pola kerja Reguler/Kuliah/Part-time & item inventori)
