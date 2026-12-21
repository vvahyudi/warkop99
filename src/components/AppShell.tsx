import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useRouter, useRouterState } from '@tanstack/react-router'
import {
  CalendarDays,
  ChefHat,
  FileBarChart2,
  LayoutDashboard,
  LogOut,
  Package,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { formatIndonesianDate, getTodayDateString } from '@/lib/domain'
import { cn } from '@/lib/utils'
import { logoutPin } from '@/server/auth'

const NAV_ITEMS = [
  {
    to: '/',
    label: 'Dashboard',
    shortLabel: 'Home',
    icon: LayoutDashboard,
    description: 'Ringkasan shift & stok hari ini',
  },
  {
    to: '/roster',
    label: 'Shift Roster',
    shortLabel: 'Roster',
    icon: CalendarDays,
    description: 'Jadwal bulanan & template mingguan',
  },
  {
    to: '/stock',
    label: 'Stok Harian',
    shortLabel: 'Stok',
    icon: Package,
    description: 'Buku stok freezer, goreng & selisih',
  },
  {
    to: '/reports',
    label: 'Laporan',
    shortLabel: 'Laporan',
    icon: FileBarChart2,
    description: 'Rekap bulanan shift & stok (CSV / PDF)',
  },
  {
    to: '/employees',
    label: 'Master Data',
    shortLabel: 'Master',
    icon: Users,
    description: 'Daftar kru & item inventori',
  },
] as const

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [loggingOut, setLoggingOut] = useState(false)
  const pathname = useRouterState({
    select: (s) => s.location.pathname,
  })
  const todayLabel = formatIndonesianDate(getTodayDateString())

  const handleLock = async () => {
    if (loggingOut) return
    setLoggingOut(true)
    try {
      await logoutPin()
      queryClient.clear()
      toast.info('Aplikasi dikunci.')
      await router.invalidate()
      await router.navigate({ to: '/login' })
    } catch {
      toast.error('Gagal mengunci sesi.')
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-56 md:flex-col md:fixed md:inset-y-0 border-r border-border bg-card z-30">
        <div className="h-14 flex items-center gap-2.5 px-4 border-b border-border">
          <div className="h-8 w-8 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center shadow-xs shrink-0">
            <ChefHat className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight leading-none text-foreground truncate">
              Warkop99
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
              Outlet Operations
            </div>
          </div>
        </div>

        <nav className="flex-1 p-2.5 space-y-1" aria-label="Navigasi utama">
          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Operasional
          </div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active =
              item.to === '/'
                ? pathname === '/'
                : pathname.startsWith(item.to)
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                )}
              >
                <Icon
                  aria-hidden="true"
                  className={cn(
                    'h-4 w-4 shrink-0',
                    active ? 'text-amber-400' : 'text-slate-500',
                  )}
                />
                <span>{item.label}</span>
              </Link>
            )
          })}
        </nav>

        <div className="p-3 border-t border-border space-y-2">
          <div className="rounded-md bg-muted/60 px-2.5 py-2 text-[11px]">
            <div className="font-medium text-foreground">Legenda Shift</div>
            <div className="mt-1.5 grid grid-cols-2 gap-1 text-[10px] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
                PGI 08–17
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-sky-700" aria-hidden="true" />
                MDL 14–22
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-indigo-700" aria-hidden="true" />
                MLM 17–01
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-slate-400" aria-hidden="true" />
                OFF Libur
              </span>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleLock}
            disabled={loggingOut}
            className="w-full justify-center text-xs text-slate-600 hover:text-rose-700 hover:border-rose-200 hover:bg-rose-50/60"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            {loggingOut ? 'Mengunci...' : 'Kunci / Keluar'}
          </Button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 md:pl-56 flex flex-col min-w-0">
        {/* Compact Topbar */}
        <header className="sticky top-0 z-20 border-b border-border bg-card">
          <div className="h-14 px-4 md:px-6 flex items-center justify-between gap-3">
            {/* Mobile Brand + Nav */}
            <div className="flex items-center gap-2 md:hidden min-w-0">
              <div className="h-7 w-7 rounded-md bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
                <ChefHat className="h-4 w-4" aria-hidden="true" />
              </div>
              <span className="text-sm font-bold tracking-tight truncate">
                Warkop99
              </span>
            </div>

            {/* Desktop breadcrumb / active section title */}
            <div className="hidden md:flex items-center gap-2 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">
                {NAV_ITEMS.find((n) =>
                  n.to === '/' ? pathname === '/' : pathname.startsWith(n.to),
                )?.label ?? 'Dashboard'}
              </span>
              <span className="text-border" aria-hidden="true">/</span>
              <span>
                {NAV_ITEMS.find((n) =>
                  n.to === '/' ? pathname === '/' : pathname.startsWith(n.to),
                )?.description ?? ''}
              </span>
            </div>

            {/* Right status */}
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                <CalendarDays className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                {todayLabel}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleLock}
                disabled={loggingOut}
                className="md:hidden px-2.5 text-xs text-slate-600 hover:text-rose-700"
                aria-label="Kunci / Keluar"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kunci</span>
              </Button>
            </div>
          </div>

          {/* Mobile Horizontal Nav Strip */}
          <nav
            aria-label="Navigasi mobile"
            className="md:hidden border-t border-border bg-card px-2 py-1 flex items-center gap-1 overflow-x-auto"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon
              const active =
                item.to === '/'
                  ? pathname === '/'
                  : pathname.startsWith(item.to)
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'min-h-[44px] flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100',
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {item.shortLabel}
                </Link>
              )
            })}
          </nav>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 md:p-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  )
}
