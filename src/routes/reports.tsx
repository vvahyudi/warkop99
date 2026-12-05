import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import {
  AlertTriangle,
  Banknote,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HeartPulse,
  Info,
  Package,
  ShieldCheck,
} from 'lucide-react'
import { toast } from 'sonner'
import { DbErrorBanner } from '@/components/DbErrorBanner'
import { DivisionBadge } from '@/components/DivisionBadge'
import { ShiftIcon } from '@/components/ShiftIcon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  DIVISION_META,
  EMPLOYMENT_TYPE_META,
  MONTH_NAMES_ID,
  PAY_TYPE_META,
  SHIFT_META,
  formatRupiah,
} from '@/lib/domain'
import {
  exportShiftMatrixCsv,
  exportShiftPdf,
  exportShiftSummaryCsv,
  exportStockCsv,
  exportStockPdf,
} from '@/lib/export-report'
import { cn } from '@/lib/utils'
import { getMonthlyReport, type ReportScope } from '@/server/reports'

export const Route = createFileRoute('/reports')({
  component: ReportsPage,
})

function ReportsPage() {
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [scope, setScope] = useState<ReportScope>('realized')
  const [selectedItemId, setSelectedItemId] = useState<string | undefined>(
    undefined,
  )
  const [activeTab, setActiveTab] = useState<'shift' | 'stock'>('shift')
  const [exportingPdf, setExportingPdf] = useState(false)

  const reportQuery = useQuery({
    queryKey: ['reports', year, month, scope, selectedItemId ?? 'default'],
    queryFn: () =>
      getMonthlyReport({
        data: { year, month, scope, itemId: selectedItemId },
      }),
  })

  const handlePrevMonth = () => {
    if (month === 1) {
      setMonth(12)
      setYear((y) => y - 1)
    } else {
      setMonth((m) => m - 1)
    }
  }

  const handleNextMonth = () => {
    if (month === 12) {
      setMonth(1)
      setYear((y) => y + 1)
    } else {
      setMonth((m) => m + 1)
    }
  }

  const yearOptions = Array.from(
    { length: 6 },
    (_, i) => now.getFullYear() - 2 + i,
  )

  const data = reportQuery.data
  const monthLabel = `${MONTH_NAMES_ID[month - 1]} ${year}`
  const periodLabel =
    data?.effectiveScope === 'realized' && data.isCurrentMonth
      ? data.effectiveDaysCount > 0
        ? `${monthLabel} (Selesai Tgl 1–${data.effectiveDaysCount})`
        : `${monthLabel} (Belum ada hari selesai)`
      : monthLabel
  const unit = data?.selectedItem?.unit ?? 'pcs'

  const handleExportShiftPdf = async () => {
    if (!data) return
    setExportingPdf(true)
    try {
      await exportShiftPdf(data)
      toast.success(`Laporan Gaji & Kehadiran PDF (${periodLabel}) diunduh.`)
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal membuat PDF laporan shift.',
      )
    } finally {
      setExportingPdf(false)
    }
  }

  const handleExportStockPdf = async () => {
    if (!data) return
    setExportingPdf(true)
    try {
      await exportStockPdf(data)
      toast.success(`Laporan Stok PDF (${periodLabel}) berhasil diunduh.`)
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal membuat PDF laporan stok.',
      )
    } finally {
      setExportingPdf(false)
    }
  }

  if (reportQuery.isError) {
    return (
      <div className="space-y-4">
        <h1 className="text-lg font-bold tracking-tight">Laporan &amp; Export</h1>
        <DbErrorBanner
          error={reportQuery.error}
          onRetry={() => reportQuery.refetch()}
        />
      </div>
    )
  }

  const totalAbsence = data ? data.shiftTotals.sakit + data.shiftTotals.izin : 0
  const hasAnyRate = (data?.shiftTotals.crewWithRateCount ?? 0) > 0
  const missingRateCrew =
    data ? data.employeeRows.length - data.shiftTotals.crewWithRateCount : 0
  const minDayText =
    data?.coverage.minOnDuty !== null && data?.coverage.minOnDutyDate
      ? `Min ${data.coverage.minOnDuty} kru (tgl ${Number(data.coverage.minOnDutyDate.slice(8, 10))})`
      : 'Belum ada jadwal'

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-foreground">
            Laporan Penggajian, Kehadiran &amp; Stok
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Rekap gaji (Bulanan Tetap &amp; Per Shift), kehadiran, double shift,
            jatah libur P1/P2, &amp; stok harian — siap export ke{' '}
            <strong>CSV</strong> dan <strong>PDF</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          {/* Scope Toggle (for current month: Completed up to yesterday vs Full Month) */}
          {data?.isCurrentMonth && (
            <div className="inline-flex items-center rounded-md border border-border bg-card p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setScope('realized')}
                className={cn(
                  'rounded px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                  scope === 'realized'
                    ? 'bg-slate-900 text-white'
                    : 'text-muted-foreground hover:text-foreground',
                )}
                title="Hanya menghitung hari yang sudah selesai & terkunci (s/d kemarin, karena shift Malam selesai pukul 01:00)"
              >
                Selesai (s/d Kemarin)
              </button>
              <button
                type="button"
                onClick={() => setScope('full')}
                className={cn(
                  'rounded px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                  scope === 'full'
                    ? 'bg-slate-900 text-white'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Bulan Penuh
              </button>
            </div>
          )}

          {/* Month / Year Selector */}
          <div className="flex items-center gap-1 rounded-md border border-border bg-card p-0.5">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={handlePrevMonth}
              aria-label="Bulan sebelumnya"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <Select
              value={String(month)}
              onValueChange={(val) => setMonth(Number(val))}
            >
              <SelectTrigger className="h-7 w-32 border-0 shadow-none text-xs font-medium">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTH_NAMES_ID.map((name, i) => (
                  <SelectItem key={name} value={String(i + 1)}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={String(year)}
              onValueChange={(val) => setYear(Number(val))}
            >
              <SelectTrigger className="h-7 w-20 border-0 shadow-none text-xs font-medium tabular-nums">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {yearOptions.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={handleNextMonth}
              aria-label="Bulan berikutnya"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'shift' | 'stock')}
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <TabsList>
            <TabsTrigger value="shift" className="gap-1.5">
              <CalendarDays className="h-3.5 w-3.5" />
              Rekap Gaji &amp; Kehadiran
            </TabsTrigger>
            <TabsTrigger value="stock" className="gap-1.5">
              <Package className="h-3.5 w-3.5" />
              Laporan Stok Harian
            </TabsTrigger>
          </TabsList>

          {activeTab === 'shift' ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={!data || reportQuery.isLoading}
                onClick={() => {
                  if (!data) return
                  exportShiftSummaryCsv(data)
                  toast.success(`CSV Rekap Gaji (${periodLabel}) diunduh.`)
                }}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                CSV Rekap
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={
                  !data ||
                  reportQuery.isLoading ||
                  data.effectiveDaysCount === 0
                }
                onClick={() => {
                  if (!data) return
                  exportShiftMatrixCsv(data)
                  toast.success(`CSV Matriks Harian (${periodLabel}) diunduh.`)
                }}
              >
                <Download className="h-3.5 w-3.5 text-slate-600" />
                CSV Matriks 1–{data?.effectiveDaysCount ?? 31}
              </Button>
              <Button
                size="sm"
                disabled={!data || reportQuery.isLoading || exportingPdf}
                onClick={handleExportShiftPdf}
              >
                <FileText className="h-3.5 w-3.5" />
                {exportingPdf ? 'Membuat PDF...' : 'Export PDF'}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {data && data.items.length > 0 && (
                <Select
                  value={data.selectedItem?.id ?? ''}
                  onValueChange={(val) => setSelectedItemId(val)}
                >
                  <SelectTrigger className="h-8 w-40 text-xs">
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
              <Button
                size="sm"
                variant="outline"
                disabled={!data || reportQuery.isLoading}
                onClick={() => {
                  if (!data) return
                  exportStockCsv(data)
                  toast.success(`CSV Laporan Stok (${periodLabel}) diunduh.`)
                }}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Export CSV
              </Button>
              <Button
                size="sm"
                disabled={!data || reportQuery.isLoading || exportingPdf}
                onClick={handleExportStockPdf}
              >
                <FileText className="h-3.5 w-3.5" />
                {exportingPdf ? 'Membuat PDF...' : 'Export PDF'}
              </Button>
            </div>
          )}
        </div>

        {/* TAB 1: Payroll, Attendance & Coverage Report */}
        <TabsContent value="shift" className="space-y-4">
          {/* Cutoff info strip for realized mode */}
          {data?.isCurrentMonth && data.effectiveScope === 'realized' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-blue-200/80 bg-blue-50/60 px-3 py-2 text-xs text-blue-950">
              <div className="flex items-center gap-2">
                <Info className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                <span>
                  {data.effectiveDaysCount > 0 ? (
                    <>
                      Menampilkan shift yang sudah tuntas &amp; terkunci (
                      <strong>
                        Tgl 1–{data.effectiveDaysCount}{' '}
                        {MONTH_NAMES_ID[month - 1]}
                      </strong>
                      ). Shift hari ini otomatis masuk besok setelah Shift Malam
                      (17:00–01:00) selesai.
                    </>
                  ) : (
                    <>
                      Hari ini tanggal 1 — belum ada hari selesai di bulan ini.
                      Beralih ke <strong>Bulan Penuh</strong> untuk melihat
                      estimasi jadwal sebulan.
                    </>
                  )}
                </span>
              </div>
              {missingRateCrew > 0 && (
                <Link
                  to="/employees"
                  className="text-[11px] font-semibold text-blue-700 hover:underline whitespace-nowrap"
                >
                  Atur tarif {missingRateCrew} kru di Master Data →
                </Link>
              )}
            </div>
          )}

          {/* Missing tariff nudge when in full month mode */}
          {data &&
            !(data.isCurrentMonth && data.effectiveScope === 'realized') &&
            missingRateCrew > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
                <span>
                  <strong>{missingRateCrew} kru</strong> belum memiliki{' '}
                  <strong>Tarif / Shift</strong>. Isi tarif per kru agar
                  estimasi total gaji terhitung otomatis.
                </span>
                <Link
                  to="/employees"
                  className="text-[11px] font-semibold text-amber-800 hover:underline whitespace-nowrap"
                >
                  Buka Master Data →
                </Link>
              </div>
            )}

          {/* 4 Actionable KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* 1. Payroll Estimate & Attendance */}
            <ReportKpiCard
              label={
                hasAnyRate
                  ? 'Estimasi Total Gaji'
                  : 'Kehadiran & Total Shift'
              }
              displayValue={
                !data
                  ? '—'
                  : hasAnyRate
                    ? formatRupiah(data.shiftTotals.totalPayroll)
                    : data.shiftTotals.attendanceRate !== null
                      ? `${data.shiftTotals.attendanceRate}%`
                      : '—'
              }
              sub={
                data
                  ? `${data.shiftTotals.totalShifts} shift${data.shiftTotals.doubleShiftDays > 0 ? ` (${data.shiftTotals.doubleShiftDays} double)` : ''} · ${data.shiftTotals.workHours} jam · Hadir ${data.shiftTotals.attendanceRate ?? 0}%`
                  : '—'
              }
              icon={Banknote}
              accent={hasAnyRate ? 'emerald' : 'default'}
              loading={reportQuery.isLoading}
            />

            {/* 2. Sick & Excused Absence */}
            <ReportKpiCard
              label="Ketidakhadiran (Sakit & Izin)"
              displayValue={data ? String(totalAbsence) : '—'}
              unit={totalAbsence > 0 ? 'hari' : undefined}
              sub={
                data
                  ? `${data.shiftTotals.sakit} Sakit · ${data.shiftTotals.izin} Izin · ${data.shiftTotals.affectedAbsenceCrew} kru (tidak dibayar)`
                  : '—'
              }
              icon={HeartPulse}
              accent={totalAbsence > 0 ? 'rose' : 'default'}
              loading={reportQuery.isLoading}
            />

            {/* 3. Biweekly OFF Compliance (Regular + College crew only) */}
            <ReportKpiCard
              label="Jatah Libur Wajib (Reguler & Kuliah)"
              displayValue={
                !data
                  ? '—'
                  : data.offCompliance.incompleteCrewCount > 0
                    ? `${data.offCompliance.incompleteCrewCount} kru`
                    : 'Lengkap'
              }
              sub={
                data
                  ? data.offCompliance.incompleteCrewCount > 0
                    ? `Belum OFF — P1: ${data.offCompliance.p1MissingCount} · P2: ${data.offCompliance.p2MissingCount}`
                    : `${data.offCompliance.compliantCrewCount}/${data.offCompliance.eligibleCrewCount} kru sudah dapat P1 & P2`
                  : '—'
              }
              icon={CalendarCheck2}
              accent={
                !data
                  ? 'default'
                  : data.offCompliance.incompleteCrewCount > 0
                    ? 'amber'
                    : 'emerald'
              }
              loading={reportQuery.isLoading}
            />

            {/* 4. Outlet Coverage Health (Mon-Thu vs Fri-Sun + empty shift gaps) */}
            <ReportKpiCard
              label="Kesiapan Outlet (Sen–Kam / Jum–Min)"
              displayValue={
                !data
                  ? '—'
                  : data.coverage.emptyShiftSlots > 0
                    ? `${data.coverage.emptyShiftSlots} kosong`
                    : data.coverage.scheduledDaysCount > 0
                      ? `${data.coverage.avgWeekdayOnDuty} / ${data.coverage.avgWeekendOnDuty}`
                      : '—'
              }
              unit={
                data &&
                data.coverage.emptyShiftSlots === 0 &&
                data.coverage.scheduledDaysCount > 0
                  ? 'kru/hr'
                  : undefined
              }
              sub={
                data
                  ? data.coverage.emptyShiftSlots > 0
                    ? `Ada shift tanpa kru · ${minDayText}`
                    : `0 shift kosong · ${minDayText}`
                  : '—'
              }
              icon={
                data && data.coverage.emptyShiftSlots > 0
                  ? AlertTriangle
                  : ShieldCheck
              }
              accent={
                !data
                  ? 'default'
                  : data.coverage.emptyShiftSlots > 0
                    ? 'rose'
                    : 'emerald'
              }
              loading={reportQuery.isLoading}
            />
          </div>

          {/* Urgent Coverage Gap Alert */}
          {data && data.coverage.emptyShiftGaps.length > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50/80 px-3 py-2 text-xs text-rose-900">
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">
                  Perhatian Shift Kosong ({data.coverage.emptyShiftGaps.length}{' '}
                  tanggal):
                </span>{' '}
                {data.coverage.emptyShiftGaps
                  .slice(0, 6)
                  .map(
                    (g) =>
                      `${g.workDate.slice(8, 10)}/${g.workDate.slice(5, 7)} (${g.missingShifts.map((s) => SHIFT_META[s].label).join(', ')})`,
                  )
                  .join(' · ')}
                {data.coverage.emptyShiftGaps.length > 6 &&
                  ` · +${data.coverage.emptyShiftGaps.length - 6} tanggal lainnya`}
              </div>
            </div>
          )}

          {/* Employee Payroll & Attendance Summary Table */}
          <Card className="overflow-hidden">
            <CardHeader className="p-4 pb-2.5 border-b border-border/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm font-semibold">
                    Rekap Kehadiran, Shift &amp; Gaji Per Kru — {periodLabel}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Pagi 08–17 (9j) · Middle 14–22 (8j) · Malam 17–01 (8j).
                    Gaji Bulanan: utuh bila full masuk (dipotong proporsional
                    saat Sakit/Izin, ditambah saat Double Shift); Per Shift:
                    Total Shift × Tarif.
                  </CardDescription>
                </div>
                {data && (
                  <Badge variant="outline" className="text-[11px] font-medium">
                    {data.effectiveScope === 'realized' && data.isCurrentMonth
                      ? data.effectiveDaysCount > 0
                        ? `Selesai Tgl 1–${data.effectiveDaysCount} ${MONTH_NAMES_ID[month - 1]}`
                        : '0 Hari Selesai'
                      : data.isFutureMonth
                        ? 'Jadwal Rencana'
                        : 'Rekap Bulan Penuh'}
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {reportQuery.isLoading ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Memuat laporan kehadiran {periodLabel}...
                </div>
              ) : (data?.employeeRows.length ?? 0) === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Belum ada kru aktif untuk periode ini.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 text-[11px] text-muted-foreground">
                        <th className="px-2.5 py-2 text-center font-semibold w-8">
                          #
                        </th>
                        <th className="px-2.5 py-2 text-left font-semibold min-w-[110px]">
                          Nama Kru
                        </th>
                        <th className="px-2 py-2 text-left font-semibold">
                          Divisi
                        </th>
                        <th className="px-2 py-2 text-left font-semibold">
                          Pola
                        </th>
                        <th className="px-1.5 py-2 text-center font-semibold">
                          <span className="inline-flex items-center gap-0.5">
                            <ShiftIcon code="PAGI" colored />P
                          </span>
                        </th>
                        <th className="px-1.5 py-2 text-center font-semibold">
                          <span className="inline-flex items-center gap-0.5">
                            <ShiftIcon code="MIDDLE" colored />M
                          </span>
                        </th>
                        <th className="px-1.5 py-2 text-center font-semibold">
                          <span className="inline-flex items-center gap-0.5">
                            <ShiftIcon code="MALAM" colored />ML
                          </span>
                        </th>
                        <th
                          className="px-1.5 py-2 text-center font-semibold"
                          title="Jumlah hari Double Shift (2× shift dalam sehari)"
                        >
                          2×
                        </th>
                        <th className="px-2 py-2 text-center font-semibold text-foreground">
                          Total Shift
                        </th>
                        <th className="px-2 py-2 text-center font-semibold">
                          Jam
                        </th>
                        <th className="px-2 py-2 text-center font-semibold">
                          Hadir
                        </th>
                        <th className="px-2 py-2 text-center font-semibold">
                          Skt/Izn
                        </th>
                        <th className="px-2.5 py-2 text-right font-semibold">
                          Gaji Pokok / Tarif
                        </th>
                        <th className="px-2.5 py-2 text-right font-semibold text-foreground">
                          Total Gaji
                        </th>
                        <th className="px-2.5 py-2 text-left font-semibold min-w-[155px]">
                          Jatah OFF (1 Bln)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data!.employeeRows.map((row, idx) => {
                        const empMeta = EMPLOYMENT_TYPE_META[row.employmentType]
                        const lowAttendance =
                          row.attendanceRate !== null && row.attendanceRate < 90
                        const hasAbsence = row.sakit + row.izin > 0

                        return (
                          <tr
                            key={row.employeeId}
                            className={cn(
                              'border-b border-border/70 transition-colors hover:bg-muted/25',
                              row.hasOffWarning && 'bg-amber-50/30',
                            )}
                          >
                            <td className="px-2.5 py-2 text-center text-muted-foreground tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="px-2.5 py-2 font-medium text-foreground">
                              {row.name}
                            </td>
                            <td className="px-2 py-2">
                              <DivisionBadge
                                division={row.primaryDivision}
                                compact
                              />
                            </td>
                            <td className="px-2 py-2">
                              <Badge
                                variant="outline"
                                className={cn(
                                  'gap-1 text-[10px] font-medium',
                                  empMeta.badgeClass,
                                )}
                              >
                                {row.employmentType !== 'FULL_TIME' && (
                                  <GraduationCap className="h-2.5 w-2.5" />
                                )}
                                {empMeta.shortLabel}
                              </Badge>
                            </td>
                            <td className="px-1.5 py-2 text-center tabular-nums text-muted-foreground">
                              {row.pagi}
                            </td>
                            <td className="px-1.5 py-2 text-center tabular-nums text-muted-foreground">
                              {row.middle}
                            </td>
                            <td className="px-1.5 py-2 text-center tabular-nums text-muted-foreground">
                              {row.malam}
                            </td>
                            <td
                              className={cn(
                                'px-1.5 py-2 text-center tabular-nums',
                                row.doubleShiftDays > 0
                                  ? 'font-bold text-amber-700'
                                  : 'text-muted-foreground/40',
                              )}
                            >
                              {row.doubleShiftDays}
                            </td>
                            <td className="px-2 py-2 text-center font-bold tabular-nums text-foreground">
                              {row.totalShifts}
                            </td>
                            <td className="px-2 py-2 text-center tabular-nums text-slate-700">
                              {row.workHours}j
                            </td>
                            <td className="px-2 py-2 text-center tabular-nums">
                              {row.attendanceRate === null ? (
                                <span className="text-muted-foreground">—</span>
                              ) : (
                                <span
                                  className={cn(
                                    'inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                    lowAttendance
                                      ? 'bg-rose-100 text-rose-800'
                                      : row.attendanceRate === 100
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : 'bg-amber-50 text-amber-800',
                                  )}
                                >
                                  {row.attendanceRate === 100 && (
                                    <CheckCircle2 className="h-2.5 w-2.5" />
                                  )}
                                  {row.attendanceRate}%
                                </span>
                              )}
                            </td>
                            <td
                              className={cn(
                                'px-2 py-2 text-center tabular-nums',
                                hasAbsence
                                  ? 'font-semibold text-rose-700'
                                  : 'text-muted-foreground/50',
                              )}
                            >
                              {row.sakit}/{row.izin}
                            </td>
                            <td className="px-2.5 py-2 text-right tabular-nums text-muted-foreground whitespace-nowrap">
                              {row.shiftRate > 0 ? (
                                <div>
                                  <div className="text-foreground font-medium">
                                    {formatRupiah(row.shiftRate)}
                                    <span className="text-[10px] font-normal text-muted-foreground">
                                      {PAY_TYPE_META[row.payType].unitSuffix}
                                    </span>
                                  </div>
                                  {row.payType === 'MONTHLY' && (
                                    <div className="text-[10px] text-muted-foreground">
                                      ±{formatRupiah(row.dailyUnitRate)}/hr (
                                      {row.expectedWorkDays} hr)
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[11px]">
                                  {PAY_TYPE_META[row.payType].shortLabel} · —
                                </span>
                              )}
                            </td>
                            <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">
                              {row.shiftRate > 0 ? (
                                <div>
                                  <div className="font-bold text-foreground">
                                    {formatRupiah(row.estimatedPay)}
                                  </div>
                                  {row.payType === 'MONTHLY' &&
                                    (row.absenceDeduction > 0 ||
                                      row.doubleShiftBonus > 0) && (
                                      <div className="text-[10px] leading-tight">
                                        {row.absenceDeduction > 0 && (
                                          <span className="text-rose-700 mr-1">
                                            −{formatRupiah(row.absenceDeduction)}
                                          </span>
                                        )}
                                        {row.doubleShiftBonus > 0 && (
                                          <span className="text-emerald-700">
                                            +{formatRupiah(row.doubleShiftBonus)}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                </div>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="px-2.5 py-2 text-[11px] tabular-nums whitespace-nowrap">
                              <span
                                className={cn(
                                  row.hasOffWarning
                                    ? 'text-amber-800 font-medium'
                                    : 'text-muted-foreground',
                                )}
                              >
                                {row.offSummaryText}
                              </span>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                    <tfoot className="border-t-2 border-border bg-muted/60 font-semibold text-xs">
                      <tr>
                        <td className="px-2.5 py-2" colSpan={4}>
                          TOTAL ({data!.employeeRows.length} Kru)
                        </td>
                        <td className="px-1.5 py-2 text-center tabular-nums">
                          {data!.shiftTotals.pagi}
                        </td>
                        <td className="px-1.5 py-2 text-center tabular-nums">
                          {data!.shiftTotals.middle}
                        </td>
                        <td className="px-1.5 py-2 text-center tabular-nums">
                          {data!.shiftTotals.malam}
                        </td>
                        <td className="px-1.5 py-2 text-center tabular-nums text-amber-700">
                          {data!.shiftTotals.doubleShiftDays}
                        </td>
                        <td className="px-2 py-2 text-center tabular-nums">
                          {data!.shiftTotals.totalShifts}
                        </td>
                        <td className="px-2 py-2 text-center tabular-nums">
                          {data!.shiftTotals.workHours}j
                        </td>
                        <td className="px-2 py-2 text-center tabular-nums">
                          {data!.shiftTotals.attendanceRate !== null
                            ? `${data!.shiftTotals.attendanceRate}%`
                            : '—'}
                        </td>
                        <td className="px-2 py-2 text-center tabular-nums text-rose-700">
                          {data!.shiftTotals.sakit}/{data!.shiftTotals.izin}
                        </td>
                        <td className="px-2.5 py-2 text-right text-muted-foreground">
                          —
                        </td>
                        <td className="px-2.5 py-2 text-right tabular-nums text-emerald-800 whitespace-nowrap">
                          {hasAnyRate
                            ? formatRupiah(data!.shiftTotals.totalPayroll)
                            : '—'}
                        </td>
                        <td className="px-2.5 py-2 text-[11px] font-normal text-muted-foreground">
                          {data!.offCompliance.compliantCrewCount}/
                          {data!.offCompliance.eligibleCrewCount} lengkap
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Exception / Double Shift / Notes Log */}
          {data && data.exceptionLogs.length > 0 && (
            <Card className="overflow-hidden">
              <CardHeader className="p-4 pb-2.5 border-b border-border/60">
                <CardTitle className="text-sm font-semibold">
                  Rincian Double Shift, Sakit, Izin, Cover &amp; Catatan (
                  {data.exceptionLogs.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                        <th className="px-3 py-2 text-left font-semibold w-28">
                          Tanggal
                        </th>
                        <th className="px-3 py-2 text-left font-semibold">
                          Nama Kru
                        </th>
                        <th className="px-3 py-2 text-left font-semibold">
                          Status
                        </th>
                        <th className="px-3 py-2 text-left font-semibold">
                          Cover Divisi
                        </th>
                        <th className="px-3 py-2 text-left font-semibold">
                          Catatan
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.exceptionLogs.map((log, i) => {
                        const meta = SHIFT_META[log.shiftCode]
                        return (
                          <tr
                            key={`${log.employeeId}-${log.workDate}-${i}`}
                            className="border-b border-border/70 hover:bg-muted/20"
                          >
                            <td className="px-3 py-2 font-mono text-[11px] tabular-nums">
                              {log.workDate}
                            </td>
                            <td className="px-3 py-2 font-medium">
                              {log.employeeName}
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex flex-wrap items-center gap-1">
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    'gap-1 text-[10px] font-semibold',
                                    meta.badgeClass,
                                  )}
                                >
                                  <ShiftIcon
                                    code={log.shiftCode}
                                    className="h-2.5 w-2.5"
                                  />
                                  {meta.label}
                                </Badge>
                                {log.secondShiftCode && (
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      'gap-1 text-[10px] font-semibold',
                                      SHIFT_META[log.secondShiftCode]
                                        .badgeClass,
                                    )}
                                  >
                                    <span>+2×</span>
                                    {SHIFT_META[log.secondShiftCode].label}
                                  </Badge>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">
                              {log.assignedDivision
                                ? `Cover ${DIVISION_META[log.assignedDivision].label}`
                                : '—'}
                            </td>
                            <td className="px-3 py-2 text-foreground">
                              {log.notes ?? '—'}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* TAB 2: Monthly Stock Report */}
        <TabsContent value="stock" className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <ReportKpiCard
              label="Total Restock"
              displayValue={
                data ? String(data.stockTotals.totalRestock) : '—'
              }
              unit={unit}
              sub={`${data?.stockTotals.daysLogged ?? 0} hari tercatat`}
              loading={reportQuery.isLoading}
            />
            <ReportKpiCard
              label="Total Digoreng / Masak"
              displayValue={
                data ? String(data.stockTotals.totalCooked) : '—'
              }
              unit={unit}
              sub="Keluar dari freezer"
              loading={reportQuery.isLoading}
            />
            <ReportKpiCard
              label="Total Terjual"
              displayValue={data ? String(data.stockTotals.totalSold) : '—'}
              unit={unit}
              sub={`Waste: ${data?.stockTotals.totalWaste ?? 0} ${unit}`}
              loading={reportQuery.isLoading}
            />
            <ReportKpiCard
              label="Akumulasi Selisih"
              displayValue={
                data && data.stockTotals.varianceCount > 0
                  ? `${data.stockTotals.totalVariance > 0 ? '+' : ''}${data.stockTotals.totalVariance}`
                  : '—'
              }
              unit={
                data && data.stockTotals.varianceCount > 0 ? unit : undefined
              }
              sub={
                data && data.stockTotals.varianceCount > 0
                  ? `Dari ${data.stockTotals.varianceCount} hari input aktual`
                  : 'Belum ada input sisa aktual'
              }
              accent={
                data &&
                data.stockTotals.varianceCount > 0 &&
                data.stockTotals.totalVariance !== 0
                  ? 'rose'
                  : 'default'
              }
              loading={reportQuery.isLoading}
            />
          </div>

          <Card className="overflow-hidden">
            <CardHeader className="p-4 pb-2.5 border-b border-border/60">
              <CardTitle className="text-sm font-semibold">
                Laporan Stok {data?.selectedItem?.name ?? 'Item'} ({unit}) —{' '}
                {periodLabel}
              </CardTitle>
              <CardDescription className="text-xs">
                Riwayat pencatatan harian freezer, goreng/masak, terjual, waste,
                dan selisih aktual.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {reportQuery.isLoading ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Memuat laporan stok {periodLabel}...
                </div>
              ) : (data?.stockRows.length ?? 0) === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Belum ada catatan stok{' '}
                  <strong>{data?.selectedItem?.name ?? 'item'}</strong> pada{' '}
                  {periodLabel}.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 text-[11px] text-muted-foreground">
                        <th className="px-3 py-2 text-left font-semibold">
                          Tanggal
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          Opening
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          Restock
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          Masak
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          Closing
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          Terjual
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          Waste
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          Sisa Teoritis
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          Aktual
                        </th>
                        <th className="px-2 py-2 text-right font-semibold">
                          Selisih
                        </th>
                        <th className="px-3 py-2 text-left font-semibold">
                          Catatan
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data!.stockRows.map((row) => (
                        <tr
                          key={row.logDate}
                          className="border-b border-border/70 hover:bg-muted/20"
                        >
                          <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">
                            {row.logDate}{' '}
                            <span className="text-muted-foreground font-sans">
                              ({row.shortDay})
                            </span>
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {row.openingFreezerQty}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums text-emerald-700 font-medium">
                            {row.restockQty > 0 ? `+${row.restockQty}` : '0'}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {row.cookedQty}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums font-medium">
                            {row.closingFreezer}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums font-semibold">
                            {row.soldQty}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {row.wasteQty}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {row.theoreticalLeftover}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {row.actualLeftoverQty ?? '—'}
                          </td>
                          <td
                            className={cn(
                              'px-2 py-2 text-right tabular-nums font-semibold',
                              row.variance !== null && row.variance !== 0
                                ? 'text-red-700'
                                : 'text-muted-foreground',
                            )}
                          >
                            {row.variance === null
                              ? '—'
                              : row.variance > 0
                                ? `+${row.variance}`
                                : row.variance}
                          </td>
                          <td className="px-3 py-2 text-muted-foreground max-w-[200px] truncate">
                            {row.notes ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t-2 border-border bg-muted/60 font-semibold text-xs">
                      <tr>
                        <td className="px-3 py-2">
                          TOTAL ({data!.stockTotals.daysLogged} hari)
                        </td>
                        <td className="px-2 py-2 text-right text-muted-foreground">
                          —
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums text-emerald-700">
                          +{data!.stockTotals.totalRestock}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {data!.stockTotals.totalCooked}
                        </td>
                        <td className="px-2 py-2 text-right text-muted-foreground">
                          —
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {data!.stockTotals.totalSold}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {data!.stockTotals.totalWaste}
                        </td>
                        <td className="px-2 py-2 text-right text-muted-foreground">
                          —
                        </td>
                        <td className="px-2 py-2 text-right text-muted-foreground">
                          —
                        </td>
                        <td
                          className={cn(
                            'px-2 py-2 text-right tabular-nums',
                            data!.stockTotals.varianceCount > 0 &&
                              data!.stockTotals.totalVariance !== 0 &&
                              'text-red-700',
                          )}
                        >
                          {data!.stockTotals.varianceCount > 0
                            ? `${data!.stockTotals.totalVariance > 0 ? '+' : ''}${data!.stockTotals.totalVariance}`
                            : '—'}
                        </td>
                        <td className="px-3 py-2" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

function ReportKpiCard({
  label,
  displayValue,
  unit,
  sub,
  icon: Icon,
  accent = 'default',
  loading = false,
}: {
  label: string
  displayValue: string
  unit?: string
  sub: string
  icon?: React.ComponentType<{ className?: string }>
  accent?: 'default' | 'emerald' | 'amber' | 'rose'
  loading?: boolean
}) {
  return (
    <Card
      className={cn(
        accent === 'rose' && 'border-rose-200 bg-rose-50/40',
        accent === 'amber' && 'border-amber-200 bg-amber-50/40',
        accent === 'emerald' && 'border-emerald-200 bg-emerald-50/35',
      )}
    >
      <CardContent className="p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-muted-foreground truncate">
            {label}
          </span>
          {Icon && (
            <Icon
              className={cn(
                'h-3.5 w-3.5 shrink-0',
                accent === 'rose' && 'text-rose-600',
                accent === 'amber' && 'text-amber-600',
                accent === 'emerald' && 'text-emerald-600',
                accent === 'default' && 'text-slate-400',
              )}
            />
          )}
        </div>
        <div className="mt-1 flex items-baseline gap-1">
          {loading ? (
            <div className="h-6 w-20 rounded bg-muted animate-pulse" />
          ) : (
            <>
              <span
                className={cn(
                  'text-xl font-bold tracking-tight tabular-nums',
                  accent === 'rose' && 'text-rose-700',
                  accent === 'amber' && 'text-amber-800',
                  accent === 'emerald' && 'text-emerald-800',
                  accent === 'default' && 'text-foreground',
                )}
              >
                {displayValue}
              </span>
              {unit && (
                <span className="text-[11px] text-muted-foreground">
                  {unit}
                </span>
              )}
            </>
          )}
        </div>
        <div className="mt-1 text-[10px] text-muted-foreground truncate">
          {sub}
        </div>
      </CardContent>
    </Card>
  )
}
