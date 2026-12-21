import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Flame,
  Package,
  ShoppingBag,
  Snowflake,
  TrendingUp,
  Users,
} from 'lucide-react'
import { DbErrorBanner } from '@/components/DbErrorBanner'
import { DivisionBadge } from '@/components/DivisionBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { ShiftCode } from '@/db/schema'
import {
  CORE_SHIFT_CODES,
  SHIFT_META,
  formatIndonesianDate,
  getTodayDateString,
} from '@/lib/domain'
import { cn } from '@/lib/utils'
import { getDashboardSummary } from '@/server/dashboard'

export const Route = createFileRoute('/')({
  component: DashboardPage,
})

function DashboardPage() {
  const today = getTodayDateString()
  const [selectedDate, setSelectedDate] = useState(today)
  const [selectedItemId, setSelectedItemId] = useState<string | undefined>(
    undefined,
  )

  const query = useQuery({
    queryKey: ['dashboard', selectedDate, selectedItemId ?? 'default'],
    queryFn: () =>
      getDashboardSummary({
        data: {
          date: selectedDate,
          itemId: selectedItemId,
        },
      }),
  })

  if (query.isError) {
    return (
      <div className="space-y-4">
        <h1 className="text-lg font-bold tracking-tight">Dashboard Operasional</h1>
        <DbErrorBanner error={query.error} onRetry={() => query.refetch()} />
      </div>
    )
  }

  const data = query.data
  const unit = data?.selectedItem?.unit ?? 'pcs'

  const activeOnDutyCount = data
    ? new Set([
        ...data.shiftBoard.PAGI.map((m) => m.employeeId),
        ...data.shiftBoard.MIDDLE.map((m) => m.employeeId),
        ...data.shiftBoard.MALAM.map((m) => m.employeeId),
      ]).size
    : 0

  const absentMembers = data
    ? [...data.shiftBoard.SAKIT, ...data.shiftBoard.IZIN]
    : []

  const maxChartVal = Math.max(
    1,
    ...(data?.chartSeries.flatMap((d) => [d.cookedQty, d.soldQty]) ?? [1]),
  )

  return (
    <div className="space-y-5">
      {/* Header Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-foreground">
            Dashboard Operasional
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            {formatIndonesianDate(selectedDate)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <Input
              type="date"
              aria-label="Pilih tanggal operasional"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value)
              }}
              className="w-40 md:w-36 tabular-nums"
            />
          </div>
          {selectedDate !== today && (
            <Button
              variant="outline"
              onClick={() => setSelectedDate(today)}
            >
              Hari Ini
            </Button>
          )}
          <Button asChild variant="outline">
            <Link to="/roster">
              Kelola Roster
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>

      {/* Section 1: Today's Active Shift Board */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-slate-600" />
            <h2 className="text-sm font-semibold text-foreground">
              Papan Shift Harian
            </h2>
            {data && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary" className="tabular-nums">
                  {activeOnDutyCount} bertugas · {data.shiftBoard.OFF.length}{' '}
                  off
                </Badge>
                {data.shiftBoard.SAKIT.length > 0 && (
                  <Badge
                    variant="outline"
                    className={cn(
                      'tabular-nums font-medium',
                      SHIFT_META.SAKIT.badgeClass,
                    )}
                  >
                    {data.shiftBoard.SAKIT.length} sakit
                  </Badge>
                )}
                {data.shiftBoard.IZIN.length > 0 && (
                  <Badge
                    variant="outline"
                    className={cn(
                      'tabular-nums font-medium',
                      SHIFT_META.IZIN.badgeClass,
                    )}
                  >
                    {data.shiftBoard.IZIN.length} izin
                  </Badge>
                )}
              </div>
            )}
          </div>
          {data && data.unassignedEmployees.length > 0 && (
            <Link
              to="/roster"
              className="text-xs font-medium text-amber-700 hover:underline flex items-center gap-1"
            >
              <AlertCircle className="h-3.5 w-3.5" />
              {data.unassignedEmployees.length} kru belum dijadwalkan
            </Link>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {CORE_SHIFT_CODES.map((code: ShiftCode) => {
            const meta = SHIFT_META[code]
            const members = data?.shiftBoard[code] ?? []
            return (
              <Card key={code} className="flex flex-col">
                <CardHeader className="p-3.5 pb-2.5 border-b border-border/60">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          'h-2.5 w-2.5 rounded-full shrink-0',
                          meta.dotClass,
                        )}
                      />
                      <CardTitle className="text-xs font-semibold uppercase tracking-wide">
                        {meta.short} · {meta.label}
                      </CardTitle>
                    </div>
                    <Badge
                      variant="outline"
                      className={cn('tabular-nums font-semibold', meta.badgeClass)}
                    >
                      {query.isLoading ? '-' : members.length}
                    </Badge>
                  </div>
                  <CardDescription className="text-[11px] tabular-nums">
                    {meta.timeRange}
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-3 flex-1">
                  {query.isLoading ? (
                    <div role="status" className="space-y-1.5">
                      <span className="sr-only">Memuat jadwal shift...</span>
                      <div className="h-6 rounded bg-muted animate-pulse" />
                      <div className="h-6 rounded bg-muted animate-pulse w-3/4" />
                    </div>
                  ) : members.length === 0 ? (
                    <div className="py-5 text-center text-[11px] text-muted-foreground space-y-1">
                      <div>Belum ada kru terjadwal</div>
                      <Link
                        to="/roster"
                        className="inline-block font-medium text-foreground underline underline-offset-2 hover:text-slate-700"
                      >
                        Atur di Shift Roster
                      </Link>
                    </div>
                  ) : (
                    <ul className="space-y-1.5">
                      {members.map((m) => (
                        <li
                          key={m.employeeId}
                          className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-muted/25 px-2.5 py-1.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-medium text-foreground truncate">
                                {m.name}
                              </span>
                              {m.isDoubleShift && (
                                <span
                                  className="rounded bg-slate-900 px-1 py-0.5 text-[9px] font-bold leading-none text-amber-300 shrink-0"
                                  title={
                                    m.partnerShiftCode
                                      ? `Double Shift (+ ${SHIFT_META[m.partnerShiftCode].label})`
                                      : 'Double Shift'
                                  }
                                >
                                  2×
                                </span>
                              )}
                            </div>
                            {m.notes && (
                              <div className="text-[10px] text-muted-foreground truncate">
                                {m.notes}
                              </div>
                            )}
                          </div>
                          <DivisionBadge
                            division={m.primaryDivision}
                            assignedDivision={m.assignedDivision}
                            compact
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>

        {absentMembers.length > 0 && (
          <Card className="border-rose-200/80 bg-rose-50/30">
            <CardHeader className="p-3.5 pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-xs font-semibold text-foreground">
                  Kru Tidak Masuk: Sakit &amp; Izin ({absentMembers.length})
                </CardTitle>
                <span className="text-[11px] text-muted-foreground">
                  Tidak memotong jatah OFF 2 mingguan
                </span>
              </div>
            </CardHeader>
            <CardContent className="p-3.5 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {absentMembers.map((m) => {
                  const meta = SHIFT_META[m.shiftCode]
                  return (
                    <div
                      key={m.employeeId}
                      className="flex items-center justify-between gap-2 rounded-md border border-border/70 bg-card px-2.5 py-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <Badge
                            variant="outline"
                            className={cn(
                              'px-1.5 py-0 text-[10px] font-semibold inline-flex items-center',
                              meta.badgeClass,
                            )}
                          >
                            {meta.short}
                          </Badge>
                          <span className="text-xs font-medium text-foreground truncate">
                            {m.name}
                          </span>
                        </div>
                        {m.notes && (
                          <div className="text-[10px] text-muted-foreground truncate mt-0.5">
                            {m.notes}
                          </div>
                        )}
                      </div>
                      <DivisionBadge division={m.primaryDivision} compact />
                    </div>
                  )
                })}
              </div>
            </CardContent>
          </Card>
        )}
      </section>

      {/* Section 2: Stock Summary & 7-Day Mini Chart */}
      <section className="space-y-2.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-slate-600" />
            <h2 className="text-sm font-semibold text-foreground">
              Ringkasan Stok Harian
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {data && data.items.length > 0 && (
              <Select
                value={data.selectedItem?.id ?? ''}
                onValueChange={(val) => setSelectedItemId(val)}
              >
                <SelectTrigger
                  aria-label="Pilih item inventori"
                  className="w-44"
                >
                  <SelectValue placeholder="Pilih item..." />
                </SelectTrigger>
                <SelectContent>
                  {data.items.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name} ({item.unit})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button asChild variant="outline">
              <Link to="/stock">
                Buka Buku Stok
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>

        {data && !data.todayStockLog && data.latestRecordedDate && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/60 px-3 py-2 text-xs text-foreground">
            <span>
              Belum ada catatan stok{' '}
              <strong>{data.selectedItem?.name ?? 'item'}</strong> pada{' '}
              <span className="font-mono">{selectedDate}</span>. Catatan terakhir
              tersedia pada{' '}
              <span className="font-mono font-semibold">
                {data.latestRecordedDate}
              </span>
              .
            </span>
            <Button
              size="sm"
              variant="outline"
              className="md:h-7 bg-card"
              onClick={() => setSelectedDate(data.latestRecordedDate!)}
            >
              Lihat {data.latestRecordedDate}
            </Button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Stock KPI Cards */}
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3">
            <StockMetricCard
              title="Opening Freezer"
              value={data?.todayStockLog?.openingFreezerQty}
              unit={unit}
              sub={
                data?.todayStockLog
                  ? `Restock +${data.todayStockLog.restockQty}`
                  : 'Belum diinput'
              }
              icon={Snowflake}
              loading={query.isLoading}
            />
            <StockMetricCard
              title="Digoreng / Masak"
              value={data?.todayStockLog?.cookedQty}
              unit={unit}
              sub="Keluar dari freezer"
              icon={Flame}
              accent="amber"
              loading={query.isLoading}
            />
            <StockMetricCard
              title="Terjual"
              value={data?.todayStockLog?.soldQty}
              unit={unit}
              sub={
                data?.todayStockLog
                  ? `Waste: ${data.todayStockLog.wasteQty} ${unit}`
                  : '-'
              }
              icon={ShoppingBag}
              accent="emerald"
              loading={query.isLoading}
            />
            <StockMetricCard
              title="Closing Freezer"
              value={data?.todayMetrics?.closingFreezer}
              unit={unit}
              sub="Opening + Restock − Masak"
              icon={Package}
              loading={query.isLoading}
            />
            <StockMetricCard
              title="Sisa Teoritis"
              value={data?.todayMetrics?.theoreticalLeftover}
              unit={unit}
              sub={
                data?.todayStockLog?.actualLeftoverQty !== null &&
                data?.todayStockLog?.actualLeftoverQty !== undefined
                  ? `Aktual: ${data.todayStockLog.actualLeftoverQty} ${unit}`
                  : 'Aktual belum diisi'
              }
              icon={TrendingUp}
              loading={query.isLoading}
            />
            <StockMetricCard
              title="Selisih (Variance)"
              value={data?.todayMetrics?.variance}
              unit={unit}
              sub={
                data?.todayMetrics?.variance === null ||
                data?.todayMetrics?.variance === undefined
                  ? 'Isi sisa aktual'
                  : data.todayMetrics.variance === 0
                    ? 'Cocok (0 selisih)'
                    : data.todayMetrics.variance < 0
                      ? 'Kurang dari teoritis'
                      : 'Lebih dari teoritis'
              }
              icon={AlertCircle}
              accent={
                data?.todayMetrics?.variance !== null &&
                data?.todayMetrics?.variance !== undefined &&
                data.todayMetrics.variance !== 0
                  ? 'danger'
                  : 'default'
              }
              signed
              loading={query.isLoading}
            />
          </div>

          {/* 7-Day Sold vs Cooked Mini Chart */}
          <Card className="lg:col-span-5 flex flex-col">
            <CardHeader className="p-4 pb-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-xs font-semibold">
                    7 Hari Terakhir: Masak vs Terjual
                  </CardTitle>
                  <CardDescription className="text-[11px]">
                    {data?.selectedItem?.name ?? 'Ayam'} ({unit}) hingga{' '}
                    {selectedDate}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-xs bg-amber-400" />
                    Masak
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-xs bg-emerald-500" />
                    Terjual
                  </span>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-4 pt-2 flex-1 flex flex-col justify-end">
              {query.isLoading ? (
                <div role="status" className="h-36 rounded bg-muted animate-pulse">
                  <span className="sr-only">Memuat grafik stok 7 hari...</span>
                </div>
              ) : (
                <div className="h-40 flex items-end gap-2 pt-4">
                  {(data?.chartSeries ?? []).map((point) => {
                    const cookedPct = Math.round(
                      (point.cookedQty / maxChartVal) * 100,
                    )
                    const soldPct = Math.round(
                      (point.soldQty / maxChartVal) * 100,
                    )
                    const dayLabel = point.date.slice(8, 10)
                    const monthLabel = point.date.slice(5, 7)
                    const isSelected = point.date === selectedDate

                    return (
                      <div
                        key={point.date}
                        className="flex-1 flex flex-col items-center gap-1.5 h-full"
                        title={`${point.date} • Masak: ${point.cookedQty} ${unit}, Terjual: ${point.soldQty} ${unit}`}
                      >
                        <div className="text-[10px] tabular-nums text-muted-foreground leading-none">
                          {point.soldQty > 0 || point.cookedQty > 0
                            ? point.soldQty
                            : '·'}
                        </div>
                        <div className="flex-1 w-full flex items-end justify-center gap-1 px-0.5">
                          <div className="w-1/2 max-w-[14px] h-full flex items-end">
                            <div
                              className="w-full rounded-t-xs bg-amber-400/90 transition-all"
                              style={{
                                height: `${point.cookedQty > 0 ? Math.max(cookedPct, 6) : 2}%`,
                              }}
                            />
                          </div>
                          <div className="w-1/2 max-w-[14px] h-full flex items-end">
                            <div
                              className="w-full rounded-t-xs bg-emerald-500 transition-all"
                              style={{
                                height: `${point.soldQty > 0 ? Math.max(soldPct, 6) : 2}%`,
                              }}
                            />
                          </div>
                        </div>
                        <div
                          className={cn(
                            'text-[10px] tabular-nums leading-none px-1 py-0.5 rounded',
                            isSelected
                              ? 'bg-slate-900 text-white font-semibold'
                              : 'text-muted-foreground',
                          )}
                        >
                          {dayLabel}/{monthLabel}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  )
}

function StockMetricCard({
  title,
  value,
  unit,
  sub,
  icon: Icon,
  accent = 'default',
  signed = false,
  loading = false,
}: {
  title: string
  value: number | null | undefined
  unit: string
  sub: string
  icon: React.ComponentType<{ className?: string }>
  accent?: 'default' | 'amber' | 'emerald' | 'danger'
  signed?: boolean
  loading?: boolean
}) {
  const formatted =
    value === null || value === undefined
      ? '-'
      : signed && value > 0
        ? `+${value}`
        : String(value)

  return (
    <Card
      className={cn(
        accent === 'danger' && 'border-red-300 bg-red-50/60',
      )}
    >
      <CardContent className="p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">
            {title}
          </span>
          <Icon
            className={cn(
              'h-3.5 w-3.5',
              accent === 'amber' && 'text-amber-600',
              accent === 'emerald' && 'text-emerald-600',
              accent === 'danger' && 'text-red-600',
              accent === 'default' && 'text-slate-400',
            )}
          />
        </div>
        <div className="mt-1.5 flex items-baseline gap-1">
          {loading ? (
            <div role="status" className="h-6 w-14 rounded bg-muted animate-pulse">
              <span className="sr-only">Memuat metrik...</span>
            </div>
          ) : (
            <>
              <span
                className={cn(
                  'text-xl font-bold tracking-tight tabular-nums',
                  accent === 'danger' ? 'text-red-700' : 'text-foreground',
                )}
              >
                {formatted}
              </span>
              {value !== null && value !== undefined && (
                <span className="text-[11px] text-muted-foreground">{unit}</span>
              )}
            </>
          )}
        </div>
        <div
          className={cn(
            'mt-1 text-[10px] truncate',
            accent === 'danger' ? 'text-red-700/90 font-medium' : 'text-muted-foreground',
          )}
        >
          {sub}
        </div>
      </CardContent>
    </Card>
  )
}
