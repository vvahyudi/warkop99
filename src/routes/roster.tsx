import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import {
  AlertTriangle,
  CalendarCheck2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileBarChart2,
  GraduationCap,
  Info,
  Lock,
  LockOpen,
  MoreHorizontal,
  Repeat,
  Share2,
  Sparkles,
} from 'lucide-react'
import { toast } from 'sonner'
import { DbErrorBanner } from '@/components/DbErrorBanner'
import { DivisionBadge } from '@/components/DivisionBadge'
import { ScheduleCellPopover } from '@/components/roster/ScheduleCellPopover'
import { WeeklyWaExportDialog } from '@/components/roster/WeeklyWaExportDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import type {
  Division,
  ShiftCode,
  ShiftSchedule,
  WeeklyShiftTemplate,
} from '@/db/schema'
import {
  CORE_SHIFT_CODES,
  DAY_OF_WEEK_LIST,
  DIVISION_META,
  MONTH_NAMES_ID,
  SHIFT_CODES,
  SHIFT_META,
  evaluateEmployeeBiweeklyOff,
  formatIndonesianDate,
  getMonthDates,
  getNextMonthlyShiftCode,
  getNextWorkShiftCode,
  getTodayDateString,
  isAbsenceShiftCode,
  isNonWorkShiftCode,
  isStudentEveningNightOnlyDay,
  isWeekendPartTimeOffDay,
  isWorkShiftCode,
  sortEmployeesByDivision,
  type EmployeeMonthlyOffSummary,
  type WorkShiftCode,
} from '@/lib/domain'
import { cn } from '@/lib/utils'
import {
  generateMonthFromTemplate,
  getRosterMonth,
  upsertShiftSchedule,
  upsertWeeklyTemplate,
} from '@/server/roster'

export const Route = createFileRoute('/roster')({
  component: RosterPage,
})

type RosterMonthData = Awaited<ReturnType<typeof getRosterMonth>>

function RosterPage() {
  const todayStr = getTodayDateString()
  const [todayYear, todayMonth] = todayStr.split('-').map(Number)
  const [year, setYear] = useState(todayYear)
  const [month, setMonth] = useState(todayMonth)
  const [activeTab, setActiveTab] = useState<'monthly' | 'template'>('monthly')
  const [generateDialogOpen, setGenerateDialogOpen] = useState(false)
  const [weeklyExportOpen, setWeeklyExportOpen] = useState(false)
  const [overwriteExisting, setOverwriteExisting] = useState(false)
  const [allowPastEdit, setAllowPastEdit] = useState(false)
  const [unlockPastDialogOpen, setUnlockPastDialogOpen] = useState(false)
  const [openPopoverKey, setOpenPopoverKey] = useState<string | null>(null)

  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  const stickyHeaderRef = useRef<HTMLTableCellElement | null>(null)
  const todayHeaderRef = useRef<HTMLTableCellElement | null>(null)
  const lastAutoScrolledKeyRef = useRef<string | null>(null)

  const queryClient = useQueryClient()
  const queryKey = ['roster', year, month] as const

  const rosterQuery = useQuery({
    queryKey,
    queryFn: () => getRosterMonth({ data: { year, month } }),
  })

  const dates = useMemo(() => getMonthDates(year, month), [year, month])
  const hasTodayInMonth = useMemo(() => dates.some((d) => d.isToday), [dates])
  const isEntireMonthPast = useMemo(
    () => dates.length > 0 && dates.every((d) => d.isPast),
    [dates],
  )
  const hasPastDaysInMonth = useMemo(
    () => dates.some((d) => d.isPast),
    [dates],
  )

  const scrollToTodayColumn = useCallback((smooth = false) => {
    const container = scrollContainerRef.current
    const todayEl = todayHeaderRef.current
    if (!container || !todayEl) return
    const stickyWidth = stickyHeaderRef.current?.offsetWidth ?? 210
    const targetLeft = Math.max(0, todayEl.offsetLeft - stickyWidth)
    container.scrollTo({
      left: targetLeft,
      behavior: smooth ? 'smooth' : 'auto',
    })
  }, [])

  // Auto-focus horizontal scroll on today's column whenever opening the current month
  useEffect(() => {
    if (activeTab !== 'monthly') {
      lastAutoScrolledKeyRef.current = null
      return
    }
    if (!hasTodayInMonth || rosterQuery.isLoading || !rosterQuery.data) return
    const scopeKey = `${year}-${month}`
    if (lastAutoScrolledKeyRef.current === scopeKey) return
    const raf = window.requestAnimationFrame(() => {
      if (!scrollContainerRef.current || !todayHeaderRef.current) return
      scrollToTodayColumn(false)
      lastAutoScrolledKeyRef.current = scopeKey
    })
    return () => window.cancelAnimationFrame(raf)
  }, [
    activeTab,
    hasTodayInMonth,
    rosterQuery.isLoading,
    rosterQuery.data,
    year,
    month,
    scrollToTodayColumn,
  ])

  const handleJumpToToday = () => {
    setActiveTab('monthly')
    if (year !== todayYear || month !== todayMonth) {
      lastAutoScrolledKeyRef.current = null
      setYear(todayYear)
      setMonth(todayMonth)
    } else {
      scrollToTodayColumn(true)
    }
  }

  // Optimistic mutation for monthly schedule cell
  const scheduleMutation = useMutation({
    mutationFn: (payload: {
      employeeId: string
      workDate: string
      shiftCode: ShiftCode
      secondShiftCode?: WorkShiftCode | null
      assignedDivision?: Division | null
      notes?: string | null
    }) => upsertShiftSchedule({ data: { ...payload, allowPastEdit } }),
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueryData<RosterMonthData>(queryKey)

      if (previous) {
        const nextSchedules: ShiftSchedule[] = [...previous.schedules]
        const existingIdx = nextSchedules.findIndex(
          (s) =>
            s.employeeId === variables.employeeId &&
            s.workDate === variables.workDate,
        )
        const nonWorkShift = isNonWorkShiftCode(variables.shiftCode)
        if (existingIdx >= 0) {
          const current = nextSchedules[existingIdx]
          const nextSecond = nonWorkShift
            ? null
            : variables.secondShiftCode !== undefined
              ? variables.secondShiftCode
              : current.secondShiftCode === variables.shiftCode
                ? null
                : current.secondShiftCode
          nextSchedules[existingIdx] = {
            ...current,
            shiftCode: variables.shiftCode,
            secondShiftCode: nextSecond,
            assignedDivision: nonWorkShift
              ? null
              : variables.assignedDivision !== undefined
                ? variables.assignedDivision
                : current.assignedDivision,
            notes:
              variables.notes !== undefined ? variables.notes : current.notes,
          }
        } else {
          nextSchedules.push({
            id: `optimistic-${variables.employeeId}-${variables.workDate}`,
            employeeId: variables.employeeId,
            workDate: variables.workDate,
            shiftCode: variables.shiftCode,
            secondShiftCode: nonWorkShift
              ? null
              : (variables.secondShiftCode ?? null),
            assignedDivision: nonWorkShift
              ? null
              : (variables.assignedDivision ?? null),
            notes: variables.notes ?? null,
          })
        }

        queryClient.setQueryData<RosterMonthData>(queryKey, {
          ...previous,
          schedules: nextSchedules,
        })
      }

      return { previous }
    },
    onSuccess: (res) => {
      if (res.autoCover) {
        const ac = res.autoCover
        if (ac.action === 'assigned') {
          toast.info(
            `${ac.coverEmployeeName} otomatis dijadwalkan ${SHIFT_META[ac.shiftCode].label} untuk cover ${ac.forEmployeeName} (${ac.reasonLabel ?? 'OFF'}).`,
          )
        } else if (ac.action === 'updated') {
          toast.info(
            `Cover ${ac.coverEmployeeName} diperbarui untuk ${ac.forEmployeeName} (${ac.reasonLabel ?? 'OFF'}).`,
          )
        } else if (ac.action === 'reverted') {
          toast.info(
            `Jadwal ${ac.coverEmployeeName} dikembalikan ke ${SHIFT_META[ac.shiftCode].label} karena ${ac.forEmployeeName} kembali masuk.`,
          )
        }
      }
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(queryKey, ctx.previous)
      }
      toast.error(
        err instanceof Error ? err.message : 'Gagal menyimpan jadwal shift.',
      )
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey })
      queryClient.invalidateQueries({ queryKey: ['roster-week'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['reports'] })
    },
  })

  // Optimistic mutation for weekly template cell (work shifts only: PAGI/MIDDLE/MALAM)
  const templateMutation = useMutation({
    mutationFn: (payload: {
      employeeId: string
      dayOfWeek: number
      shiftCode: WorkShiftCode
    }) => upsertWeeklyTemplate({ data: payload }),
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueryData<RosterMonthData>(queryKey)

      if (previous) {
        const nextTemplates: WeeklyShiftTemplate[] = [...previous.templates]
        const existingIdx = nextTemplates.findIndex(
          (t) =>
            t.employeeId === variables.employeeId &&
            t.dayOfWeek === variables.dayOfWeek,
        )
        if (existingIdx >= 0) {
          nextTemplates[existingIdx] = {
            ...nextTemplates[existingIdx],
            shiftCode: variables.shiftCode,
          }
        } else {
          nextTemplates.push({
            id: `optimistic-tpl-${variables.employeeId}-${variables.dayOfWeek}`,
            employeeId: variables.employeeId,
            dayOfWeek: variables.dayOfWeek,
            shiftCode: variables.shiftCode,
          })
        }

        queryClient.setQueryData<RosterMonthData>(queryKey, {
          ...previous,
          templates: nextTemplates,
        })
      }

      return { previous }
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(queryKey, ctx.previous)
      }
      toast.error(
        err instanceof Error ? err.message : 'Gagal menyimpan template shift.',
      )
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey })
    },
  })

  // Generate month from weekly template
  const generateMutation = useMutation({
    mutationFn: () =>
      generateMonthFromTemplate({
        data: { year, month, overwriteExisting, allowPastEdit },
      }),
    onSuccess: (res) => {
      const notes: string[] = []
      if (res.preservedProtected > 0) {
        notes.push(`${res.preservedProtected} jadwal OFF/Sakit/Izin dipertahankan`)
      }
      if (res.skippedPastDays > 0) {
        notes.push(`${res.skippedPastDays} hari lampau dilewati`)
      }
      const suffix = notes.length > 0 ? ` (${notes.join('; ')})` : ''
      toast.success(
        `Berhasil mengisi ${res.affected} sel shift kerja untuk ${MONTH_NAMES_ID[month - 1]} ${year}${suffix}.`,
      )
      setGenerateDialogOpen(false)
      queryClient.invalidateQueries({ queryKey })
      queryClient.invalidateQueries({ queryKey: ['roster-week'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['reports'] })
    },
    onError: (err) => {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Gagal generate jadwal dari template.',
      )
    },
  })

  // Lookup maps
  const scheduleMap = useMemo(() => {
    const map = new Map<string, ShiftSchedule>()
    for (const s of rosterQuery.data?.schedules ?? []) {
      map.set(`${s.employeeId}:${s.workDate}`, s)
    }
    return map
  }, [rosterQuery.data?.schedules])

  const templateMap = useMemo(() => {
    const map = new Map<string, WeeklyShiftTemplate>()
    for (const t of rosterQuery.data?.templates ?? []) {
      map.set(`${t.employeeId}:${t.dayOfWeek}`, t)
    }
    return map
  }, [rosterQuery.data?.templates])

  // Biweekly OFF quota summary per FULL_TIME employee (P1: 1-14, P2: 15-end, max 1 OFF each).
  // PART_TIME_WEEKEND (student) crew have routine Mon-Thu OFF and are exempt from biweekly warnings.
  const rowOffSummaries = useMemo(() => {
    const summaries = new Map<string, EmployeeMonthlyOffSummary>()
    for (const emp of rosterQuery.data?.employees ?? []) {
      if (emp.employmentType === 'PART_TIME_WEEKEND') continue
      summaries.set(
        emp.id,
        evaluateEmployeeBiweeklyOff(
          year,
          month,
          (d) => scheduleMap.get(`${emp.id}:${d}`)?.shiftCode,
        ),
      )
    }
    return summaries
  }, [rosterQuery.data?.employees, year, month, scheduleMap])

  const warningCount = useMemo(() => {
    let count = 0
    for (const summary of rowOffSummaries.values()) {
      if (summary.hasWarning) count++
    }
    return count
  }, [rowOffSummaries])

  // Daily headcount footer counts
  const dailyCounts = useMemo(() => {
    const employeesList = rosterQuery.data?.employees ?? []
    return dates.map((d) => {
      const counts: Record<ShiftCode, number> = {
        PAGI: 0,
        MIDDLE: 0,
        MALAM: 0,
        OFF: 0,
        SAKIT: 0,
        IZIN: 0,
      }
      for (const emp of employeesList) {
        const sched = scheduleMap.get(`${emp.id}:${d.dateStr}`)
        if (sched?.shiftCode) counts[sched.shiftCode]++
        if (
          sched?.secondShiftCode &&
          sched.secondShiftCode !== sched.shiftCode
        ) {
          counts[sched.secondShiftCode]++
        }
      }
      return counts
    })
  }, [dates, rosterQuery.data?.employees, scheduleMap])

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

  const yearOptions = Array.from({ length: 6 }, (_, i) => todayYear - 2 + i)

  const employeesList = useMemo(
    () => sortEmployeesByDivision(rosterQuery.data?.employees ?? []),
    [rosterQuery.data?.employees],
  )

  const divisionGroups = useMemo(() => {
    const groups: Array<{
      division: Division
      employees: typeof employeesList
    }> = []
    for (const emp of employeesList) {
      const last = groups[groups.length - 1]
      if (last && last.division === emp.primaryDivision) {
        last.employees.push(emp)
      } else {
        groups.push({ division: emp.primaryDivision, employees: [emp] })
      }
    }
    return groups
  }, [employeesList])

  if (rosterQuery.isError) {
    return (
      <div className="space-y-4">
        <h1 className="text-lg font-bold tracking-tight">Shift Roster</h1>
        <DbErrorBanner
          error={rosterQuery.error}
          onRetry={() => rosterQuery.refetch()}
        />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-foreground">
            Shift Roster Scheduling
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Klik sel untuk rotasi cepat (Pagi → Middle → Malam → Off). Tanggal
            yang sudah lewat terkunci (hanya lihat). Klik kanan atau ikon titik
            tiga untuk set <strong>Sakit / Izin</strong>, divisi cover &amp;
            catatan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

          <Button
            size="sm"
            variant="outline"
            onClick={handleJumpToToday}
            title="Fokus & sorot kolom hari ini"
          >
            <CalendarCheck2 className="h-3.5 w-3.5" />
            Hari Ini
          </Button>

          {(hasPastDaysInMonth || allowPastEdit) && (
            allowPastEdit ? (
              <Button
                size="sm"
                onClick={() => {
                  setAllowPastEdit(false)
                  toast.success('Edit tanggal lampau dikunci kembali.')
                }}
                className="bg-amber-600 text-white hover:bg-amber-700"
              >
                <LockOpen className="h-3.5 w-3.5" />
                Kunci Tgl Lampau
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setUnlockPastDialogOpen(true)}
                title="Buka kunci sementara untuk mengoreksi kesalahan input di tanggal lampau"
              >
                <Lock className="h-3.5 w-3.5" />
                Buka Kunci Tgl Lampau
              </Button>
            )
          )}

          <Button
            size="sm"
            variant="outline"
            onClick={() => setWeeklyExportOpen(true)}
            className="border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 hover:text-emerald-950"
            title="Export jadwal mingguan (Gambar PNG & Teks) siap kirim ke grup WhatsApp"
          >
            <Share2 className="h-3.5 w-3.5 text-emerald-700" />
            Export Mingguan (WA)
          </Button>

          <Button asChild size="sm" variant="outline">
            <Link to="/reports">
              <FileBarChart2 className="h-3.5 w-3.5" />
              Laporan / Export
            </Link>
          </Button>

          <Button
            size="sm"
            onClick={() => setGenerateDialogOpen(true)}
            disabled={
              rosterQuery.isLoading || (isEntireMonthPast && !allowPastEdit)
            }
            title={
              isEntireMonthPast && !allowPastEdit
                ? 'Bulan yang sudah lewat terkunci. Klik "Buka Kunci Tgl Lampau" untuk koreksi.'
                : undefined
            }
          >
            <Sparkles className="h-3.5 w-3.5" />
            Generate dari Template Mingguan
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'monthly' | 'template')}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="monthly" className="gap-1.5">
              <CalendarDays className="h-3.5 w-3.5" />
              Kalender Bulanan
            </TabsTrigger>
            <TabsTrigger value="template" className="gap-1.5">
              <Repeat className="h-3.5 w-3.5" />
              Template Mingguan
            </TabsTrigger>
          </TabsList>

          {/* Shift Legend + Warning Summary */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {activeTab === 'monthly' && warningCount > 0 && (
              <Badge
                variant="destructive"
                className="gap-1 bg-red-100 text-red-800 border-red-200 font-medium"
              >
                <AlertTriangle className="h-3 w-3" />
                {warningCount} kru belum/melebihi jatah OFF (1× per 2 minggu)
              </Badge>
            )}
            <div className="hidden sm:flex items-center gap-1.5">
              {SHIFT_CODES.map((code) => (
                <span
                  key={code}
                  className={cn(
                    'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium',
                    SHIFT_META[code].badgeClass,
                  )}
                >
                  <span className="font-bold">{SHIFT_META[code].short}</span>
                  <span className="opacity-90">{SHIFT_META[code].label}</span>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* TAB 1: Monthly Calendar Matrix */}
        <TabsContent value="monthly" className="space-y-3">
          {allowPastEdit && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50/90 px-3 py-2 text-xs text-amber-950">
              <div className="flex items-center gap-2">
                <LockOpen className="h-4 w-4 text-amber-600 shrink-0" />
                <span>
                  <strong>Mode Koreksi Tanggal Lampau Aktif</strong> — tanggal
                  sebelum hari ini dapat diedit sementara untuk memperbaiki
                  kesalahan input. Jangan lupa kunci kembali setelah selesai.
                </span>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-7 bg-white border-amber-300 text-amber-900 hover:bg-amber-100"
                onClick={() => {
                  setAllowPastEdit(false)
                  toast.success('Edit tanggal lampau dikunci kembali.')
                }}
              >
                <Lock className="h-3 w-3" />
                Kunci Kembali
              </Button>
            </div>
          )}

          <Card className="overflow-hidden">
            <CardContent className="p-0">
              {rosterQuery.isLoading ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Memuat matriks shift {MONTH_NAMES_ID[month - 1]} {year}...
                </div>
              ) : employeesList.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Belum ada kru aktif. Tambahkan kru di menu Master Data.
                </div>
              ) : (
                <div ref={scrollContainerRef} className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs select-none">
                    <thead>
                      <tr className="border-b border-border/70 bg-muted/60 text-[10px] uppercase tracking-wide text-muted-foreground">
                        <th
                          ref={stickyHeaderRef}
                          rowSpan={2}
                          className="sticky left-0 z-20 min-w-[205px] max-w-[225px] bg-card border-r border-border px-3 py-2 text-left text-[11px] font-semibold normal-case tracking-normal text-foreground shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)] align-bottom"
                        >
                          <div>Kru & Divisi</div>
                          <div className="text-[10px] font-normal text-muted-foreground mt-0.5">
                            Jatah libur: 1× P1 · 1× P2
                          </div>
                        </th>
                        <th
                          colSpan={Math.min(14, dates.length)}
                          className="border-r border-border/60 px-2 py-1 text-center font-semibold text-slate-700"
                        >
                          Periode 1 (Tgl 1–14) · Maks 1× OFF
                        </th>
                        {dates.length > 14 && (
                          <th
                            colSpan={dates.length - 14}
                            className="border-l-2 border-l-slate-300 px-2 py-1 text-center font-semibold text-slate-700"
                          >
                            Periode 2 (Tgl 15–{dates.length}) · Maks 1× OFF
                          </th>
                        )}
                      </tr>
                      <tr className="border-b border-border bg-muted/40">
                        {dates.map((d) => {
                          const isDateLocked = d.isPast && !allowPastEdit
                          return (
                            <th
                              key={d.dateStr}
                              ref={d.isToday ? todayHeaderRef : undefined}
                              className={cn(
                                'min-w-[60px] border-r border-border/60 px-1 py-1.5 text-center font-medium',
                                d.day === 15 &&
                                  !d.isToday &&
                                  'border-l-2 border-l-slate-300',
                                isDateLocked && 'bg-slate-100/70 opacity-80',
                                d.isPast &&
                                  allowPastEdit &&
                                  'bg-amber-50/50',
                                d.isToday &&
                                  'bg-slate-900 text-white border-x-2 border-x-slate-900 border-t-2 border-t-amber-400',
                              )}
                              title={
                                d.isToday
                                  ? `${d.dateStr} — Hari Ini`
                                  : isDateLocked
                                    ? `${d.dateStr} — Tanggal sudah lewat (terkunci)`
                                    : d.isPast && allowPastEdit
                                      ? `${d.dateStr} — Tanggal lampau (terbuka untuk koreksi)`
                                      : d.dateStr
                              }
                            >
                              <div className="inline-flex items-center justify-center gap-0.5 text-[11px] font-bold tabular-nums leading-tight">
                                <span>{d.day}</span>
                                {isDateLocked && (
                                  <Lock className="h-2.5 w-2.5 text-slate-400" />
                                )}
                                {d.isPast && allowPastEdit && (
                                  <LockOpen className="h-2.5 w-2.5 text-amber-600" />
                                )}
                              </div>
                              <div
                                className={cn(
                                  'text-[10px] leading-tight',
                                  d.isToday
                                    ? 'text-amber-300 font-bold'
                                    : d.isWeekend
                                      ? 'text-amber-700 font-semibold'
                                      : 'text-muted-foreground',
                                )}
                              >
                                {d.isToday ? `${d.shortDay} · Ini` : d.shortDay}
                              </div>
                            </th>
                          )
                        })}
                      </tr>
                    </thead>

                    <tbody>
                      {divisionGroups.map((group) => (
                        <Fragment key={group.division}>
                          <tr className="border-y border-border bg-muted/60">
                            <td className="sticky left-0 z-10 bg-muted/95 backdrop-blur border-r border-border px-3 py-1 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                              <div className="flex items-center justify-between gap-2">
                                <DivisionBadge division={group.division} />
                                <span className="text-[10px] font-medium text-muted-foreground tabular-nums">
                                  {group.employees.length} kru
                                </span>
                              </div>
                            </td>
                            {dates.map((d) => (
                              <td
                                key={d.dateStr}
                                className={cn(
                                  'bg-muted/40 py-1',
                                  d.day === 15 &&
                                    !d.isToday &&
                                    'border-l-2 border-l-slate-300',
                                  d.isToday &&
                                    'bg-amber-100/60 border-x-2 border-x-slate-900/80',
                                )}
                              />
                            ))}
                          </tr>
                          {group.employees.map((emp) => {
                            const isPartTimeWeekend =
                              emp.employmentType === 'PART_TIME_WEEKEND'
                            const isStudentEvening =
                              emp.employmentType === 'STUDENT_EVENING'
                            const summary = isPartTimeWeekend
                              ? undefined
                              : rowOffSummaries.get(emp.id)
                        const hasWarning = Boolean(summary?.hasWarning)

                        const formatPeriodChip = (
                          label: string,
                          status?: EmployeeMonthlyOffSummary['period1'],
                        ) => {
                          if (!status) {
                            return {
                              text: `${label}: —`,
                              cls: 'bg-muted text-muted-foreground border-border/70',
                            }
                          }
                          if (status.exceededOff) {
                            return {
                              text: `${label}: ${status.offDates.length}×!`,
                              cls: 'bg-red-100 text-red-800 border-red-200 font-semibold',
                            }
                          }
                          if (status.offDates.length === 1) {
                            const offDay = Number(status.offDates[0].slice(8, 10))
                            return {
                              text: `${label}: tgl ${offDay}`,
                              cls: 'bg-emerald-50 text-emerald-800 border-emerald-200/90 font-medium',
                            }
                          }
                          if (status.missingOff) {
                            return {
                              text: `${label}: 0 OFF`,
                              cls: 'bg-red-100 text-red-800 border-red-200 font-semibold',
                            }
                          }
                          return {
                            text: `${label}: Belum`,
                            cls: 'bg-muted/70 text-muted-foreground border-border/70',
                          }
                        }

                        const p1Chip = formatPeriodChip('P1', summary?.period1)
                        const p2Chip = formatPeriodChip('P2', summary?.period2)

                        return (
                          <tr
                            key={emp.id}
                            className={cn(
                              'border-b border-border/70 transition-colors',
                              hasWarning
                                ? 'bg-red-50/40 hover:bg-red-50/70'
                                : 'hover:bg-muted/20',
                            )}
                          >
                            {/* Sticky Crew Column */}
                            <td
                              className={cn(
                                'sticky left-0 z-10 border-r border-border px-3 py-1.5 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]',
                                hasWarning ? 'bg-red-50' : 'bg-card',
                              )}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <div className="min-w-0 flex items-center gap-1.5">
                                  {hasWarning && (
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span className="inline-flex text-red-600 shrink-0 cursor-help">
                                          <AlertTriangle className="h-3.5 w-3.5" />
                                        </span>
                                      </TooltipTrigger>
                                      <TooltipContent side="right">
                                        <div className="space-y-0.5">
                                          {summary?.warningMessages.map(
                                            (msg) => (
                                              <div key={msg}>{msg}</div>
                                            ),
                                          )}
                                        </div>
                                      </TooltipContent>
                                    </Tooltip>
                                  )}
                                  <span className="font-medium text-foreground truncate">
                                    {emp.name}
                                  </span>
                                  {isStudentEvening && (
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span className="inline-flex items-center gap-0.5 rounded border border-indigo-200 bg-indigo-50 px-1 py-0.5 text-[9px] font-medium text-indigo-800 shrink-0 cursor-help">
                                          <GraduationCap className="h-2.5 w-2.5" />
                                          Kuliah
                                        </span>
                                      </TooltipTrigger>
                                      <TooltipContent side="right">
                                        Kru kuliah: Senin–Kamis khusus shift
                                        Malam, Jumat–Minggu bebas shift.
                                      </TooltipContent>
                                    </Tooltip>
                                  )}
                                </div>
                                <DivisionBadge
                                  division={emp.primaryDivision}
                                  compact
                                />
                              </div>
                              <div className="mt-1 flex items-center gap-1 text-[9px] tabular-nums">
                                {isPartTimeWeekend ? (
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <span className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 leading-none font-medium text-violet-800 cursor-help">
                                        <GraduationCap className="h-2.5 w-2.5 shrink-0" />
                                        Jum–Min · Cover Divisi
                                      </span>
                                    </TooltipTrigger>
                                    <TooltipContent side="right">
                                      Kru sekolah / part-time: masuk rutin
                                      Jumat–Minggu, dan otomatis masuk
                                      Senin–Kamis saat ada kru satu divisi yang
                                      OFF / Sakit / Izin.
                                    </TooltipContent>
                                  </Tooltip>
                                ) : (
                                  <>
                                    <span
                                      className={cn(
                                        'rounded border px-1 py-0.5 leading-none',
                                        p1Chip.cls,
                                      )}
                                    >
                                      {p1Chip.text}
                                    </span>
                                    <span
                                      className={cn(
                                        'rounded border px-1 py-0.5 leading-none',
                                        p2Chip.cls,
                                      )}
                                    >
                                      {p2Chip.text}
                                    </span>
                                  </>
                                )}
                              </div>
                            </td>

                            {/* Day Cells 1..31 */}
                            {dates.map((d) => {
                              const cellKey = `${emp.id}:${d.dateStr}`
                              const sched = scheduleMap.get(cellKey)
                              const meta = sched
                                ? SHIFT_META[sched.shiftCode]
                                : null
                              const hasDouble = Boolean(
                                sched?.secondShiftCode &&
                                  isWorkShiftCode(sched.secondShiftCode) &&
                                  sched.secondShiftCode !== sched.shiftCode,
                              )
                              const hasExtra = Boolean(
                                hasDouble ||
                                  sched?.assignedDivision ||
                                  sched?.notes,
                              )

                              const periodStatus = isPartTimeWeekend
                                ? undefined
                                : d.day <= 14
                                  ? summary?.period1
                                  : summary?.period2
                              const otherOffDate = isPartTimeWeekend
                                ? null
                                : (periodStatus?.offDates.find(
                                    (offDate) => offDate !== d.dateStr,
                                  ) ?? null)
                              const canSetOff = isPartTimeWeekend || !otherOffDate
                              const offLockedReason =
                                !isPartTimeWeekend &&
                                otherOffDate &&
                                periodStatus
                                  ? `Jatah libur ${periodStatus.label} sudah dipakai pada ${formatIndonesianDate(otherOffDate)}.`
                                  : null

                              const isNightOnlyCell =
                                isStudentEvening &&
                                isStudentEveningNightOnlyDay(d.dayOfWeek)
                              const nightOnlyReason = isNightOnlyCell
                                ? 'Senin–Kamis khusus shift Malam (kuliah). Jumat–Minggu bebas shift.'
                                : null

                              const isCellLocked = d.isPast && !allowPastEdit

                              const handleQuickCycle = () => {
                                // Locked past dates open read-only detail popover
                                if (isCellLocked) {
                                  setOpenPopoverKey(cellKey)
                                  return
                                }
                                // Clicking a SAKIT/IZIN or Double Shift cell opens the popover so details aren't accidentally overwritten
                                if (
                                  isAbsenceShiftCode(sched?.shiftCode) ||
                                  hasDouble
                                ) {
                                  setOpenPopoverKey(cellKey)
                                  return
                                }
                                const nextShift = getNextMonthlyShiftCode(
                                  sched?.shiftCode,
                                  canSetOff,
                                  isNightOnlyCell,
                                )
                                if (
                                  isNightOnlyCell &&
                                  sched?.shiftCode === 'MALAM' &&
                                  !canSetOff &&
                                  otherOffDate &&
                                  periodStatus
                                ) {
                                  const otherDay = Number(
                                    otherOffDate.slice(8, 10),
                                  )
                                  toast.info(
                                    `Senin–Kamis khusus shift Malam untuk ${emp.name} (kuliah). Jatah OFF ${periodStatus.shortLabel} sudah dipakai tgl ${otherDay}.`,
                                  )
                                  return
                                }
                                if (
                                  !isNightOnlyCell &&
                                  sched?.shiftCode === 'MALAM' &&
                                  !canSetOff &&
                                  otherOffDate &&
                                  periodStatus
                                ) {
                                  const otherDay = Number(
                                    otherOffDate.slice(8, 10),
                                  )
                                  toast.info(
                                    `Jatah OFF ${periodStatus.shortLabel} untuk ${emp.name} sudah dipakai tgl ${otherDay}. Ubah tgl ${otherDay} dulu jika ingin memindahkan.`,
                                  )
                                }
                                scheduleMutation.mutate({
                                  employeeId: emp.id,
                                  workDate: d.dateStr,
                                  shiftCode: nextShift,
                                })
                              }

                              return (
                                <td
                                  key={d.dateStr}
                                  className={cn(
                                    'border-r border-border/50 p-1 text-center align-middle',
                                    d.day === 15 &&
                                      !d.isToday &&
                                      'border-l-2 border-l-slate-300',
                                    isCellLocked && 'bg-slate-100/50',
                                    d.isPast &&
                                      allowPastEdit &&
                                      'bg-amber-50/35',
                                    d.isToday &&
                                      'bg-amber-100/60 border-x-2 border-x-slate-900/80',
                                  )}
                                >
                                  <ScheduleCellPopover
                                    open={openPopoverKey === cellKey}
                                    onOpenChange={(isOpen) =>
                                      setOpenPopoverKey(isOpen ? cellKey : null)
                                    }
                                    employee={emp}
                                    workDate={d.dateStr}
                                    schedule={sched}
                                    readOnly={isCellLocked}
                                    onRequestUnlockPast={
                                      isCellLocked
                                        ? () => setUnlockPastDialogOpen(true)
                                        : undefined
                                    }
                                    offLockedReason={offLockedReason}
                                    nightOnlyReason={nightOnlyReason}
                                    onSave={(payload) =>
                                      scheduleMutation.mutate(payload)
                                    }
                                    trigger={
                                      <div
                                        role="button"
                                        tabIndex={0}
                                        onClick={handleQuickCycle}
                                        onKeyDown={(e) => {
                                          if (
                                            e.key === 'Enter' ||
                                            e.key === ' '
                                          ) {
                                            e.preventDefault()
                                            handleQuickCycle()
                                          }
                                        }}
                                        onContextMenu={(e) => {
                                          e.preventDefault()
                                          setOpenPopoverKey(cellKey)
                                        }}
                                        className={cn(
                                          'group relative h-9 w-full rounded border flex flex-col items-center justify-center transition-all',
                                          isCellLocked
                                            ? 'opacity-80 cursor-default'
                                            : 'cursor-pointer',
                                          meta
                                            ? meta.cellClass
                                            : 'border-dashed border-border/80 bg-transparent text-muted-foreground/50',
                                          !isCellLocked &&
                                            !meta &&
                                            'hover:border-slate-400 hover:bg-muted/40',
                                        )}
                                        title={
                                          isCellLocked
                                            ? `${emp.name} (${d.dateStr}): ${meta?.label ?? 'Kosong'}${hasDouble && sched?.secondShiftCode ? ` + ${SHIFT_META[sched.secondShiftCode].label} (Double Shift)` : ''} · Tanggal sudah lewat (terkunci, klik untuk detail / buka kunci)`
                                            : sched
                                              ? `${emp.name} (${d.dateStr}): ${meta?.label}${hasDouble && sched.secondShiftCode ? ` + ${SHIFT_META[sched.secondShiftCode].label} (Double Shift)` : ''}${sched.assignedDivision ? ` · Cover ${sched.assignedDivision}` : ''}${sched.notes ? ` · ${sched.notes}` : ''}`
                                              : `Klik untuk set shift ${emp.name} (${d.dateStr})`
                                        }
                                      >
                                        <span
                                          className={cn(
                                            'inline-flex items-center justify-center font-bold leading-none tracking-tight',
                                            hasDouble
                                              ? 'text-[9px]'
                                              : 'text-[11px]',
                                          )}
                                        >
                                          {sched ? (
                                            hasDouble &&
                                            sched.secondShiftCode ? (
                                              <span>
                                                {meta?.short}+
                                                {
                                                  SHIFT_META[
                                                    sched.secondShiftCode
                                                  ].short
                                                }
                                              </span>
                                            ) : (
                                              <span>{meta?.short}</span>
                                            )
                                          ) : (
                                            '·'
                                          )}
                                        </span>

                                        {hasDouble && (
                                          <span className="mt-0.5 rounded bg-slate-900/95 ring-1 ring-white/25 px-1 py-0 text-[7.5px] font-bold leading-tight text-amber-300">
                                            2×
                                          </span>
                                        )}

                                        {!hasDouble &&
                                          sched?.assignedDivision && (
                                            <span className="mt-0.5 text-[8px] font-semibold uppercase leading-none opacity-90">
                                              {
                                                DIVISION_META[
                                                  sched.assignedDivision
                                                ].short
                                              }
                                            </span>
                                          )}

                                        {/* Note indicator dot */}
                                        {sched?.notes && (
                                          <span
                                            className={cn(
                                              'absolute top-0.5 left-0.5 h-1.5 w-1.5 rounded-full',
                                              meta?.isDark
                                                ? 'bg-amber-300 ring-1 ring-black/30'
                                                : 'bg-slate-900',
                                            )}
                                          />
                                        )}

                                        {/* Small icon to open popover without right-click */}
                                        {!isCellLocked && (
                                          <button
                                            type="button"
                                            aria-label={`Detail shift ${emp.name} ${d.dateStr}`}
                                            onClick={(e) => {
                                              e.stopPropagation()
                                              setOpenPopoverKey(cellKey)
                                            }}
                                            className={cn(
                                              'absolute top-0.5 right-0.5 h-3.5 w-3.5 rounded flex items-center justify-center transition-opacity cursor-pointer',
                                              meta?.isDark
                                                ? 'hover:bg-white/20'
                                                : 'hover:bg-black/15',
                                              hasExtra
                                                ? 'opacity-85'
                                                : 'opacity-0 group-hover:opacity-80 focus:opacity-100',
                                            )}
                                          >
                                            <MoreHorizontal className="h-2.5 w-2.5" />
                                          </button>
                                        )}
                                      </div>
                                    }
                                  />
                                </td>
                              )
                            })}
                          </tr>
                        )
                      })}
                        </Fragment>
                      ))}
                    </tbody>

                    {/* Coverage Summary Footer */}
                    <tfoot className="border-t-2 border-border bg-muted/50 text-[11px]">
                      {CORE_SHIFT_CODES.map((code) => {
                        const meta = SHIFT_META[code]
                        return (
                          <tr
                            key={code}
                            className="border-b border-border/60"
                          >
                            <td className="sticky left-0 z-10 bg-muted/95 backdrop-blur border-r border-border px-3 py-1 font-semibold shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className={cn(
                                    'h-2 w-2 rounded-full shrink-0',
                                    meta.dotClass,
                                  )}
                                />
                                <span>
                                  Total {meta.label} ({meta.short})
                                </span>
                              </span>
                            </td>
                            {dates.map((d, idx) => {
                              const count = dailyCounts[idx]?.[code] ?? 0
                              const isLowCoverage =
                                code !== 'OFF' &&
                                count === 0 &&
                                (dailyCounts[idx]?.PAGI ?? 0) +
                                  (dailyCounts[idx]?.MIDDLE ?? 0) +
                                  (dailyCounts[idx]?.MALAM ?? 0) >
                                  0
                              return (
                                <td
                                  key={d.dateStr}
                                  className={cn(
                                    'border-r border-border/50 px-1 py-1 text-center font-semibold tabular-nums',
                                    d.day === 15 &&
                                      !d.isToday &&
                                      'border-l-2 border-l-slate-300',
                                    d.isToday &&
                                      'bg-amber-100/65 border-x-2 border-x-slate-900/80',
                                    isLowCoverage
                                      ? 'text-red-600 bg-red-50/60'
                                      : count === 0
                                        ? 'text-muted-foreground/40 font-normal'
                                        : 'text-foreground',
                                  )}
                                >
                                  {count}
                                </td>
                              )
                            })}
                          </tr>
                        )
                      })}
                      {/* Combined Sakit / Izin footer row */}
                      <tr>
                        <td className="sticky left-0 z-10 bg-muted/95 backdrop-blur border-r border-border px-3 py-1 font-semibold shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full bg-rose-600 shrink-0" />
                            <span>Total Sakit / Izin</span>
                          </span>
                        </td>
                        {dates.map((d, idx) => {
                          const sakitCount = dailyCounts[idx]?.SAKIT ?? 0
                          const izinCount = dailyCounts[idx]?.IZIN ?? 0
                          const totalAbsent = sakitCount + izinCount
                          return (
                            <td
                              key={d.dateStr}
                              title={
                                totalAbsent > 0
                                  ? `${sakitCount} Sakit, ${izinCount} Izin`
                                  : undefined
                              }
                              className={cn(
                                'border-r border-border/50 px-1 py-1 text-center font-semibold tabular-nums',
                                d.day === 15 &&
                                  !d.isToday &&
                                  'border-l-2 border-l-slate-300',
                                d.isToday &&
                                  'bg-amber-100/65 border-x-2 border-x-slate-900/80 border-b-2 border-b-slate-900/80',
                                totalAbsent > 0
                                  ? 'text-rose-700 bg-rose-50/70'
                                  : 'text-muted-foreground/40 font-normal',
                              )}
                            >
                              {totalAbsent}
                            </td>
                          )
                        })}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: Weekly Shift Template Matrix */}
        <TabsContent value="template" className="space-y-3">
          <div className="flex items-start gap-2 rounded-md border border-blue-200/90 bg-blue-50/70 px-3 py-2 text-xs text-blue-950">
            <Info className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Template Mingguan mengatur pola <strong>shift kerja</strong>{' '}
              (Pagi, Middle, Malam). Kru <strong>Full-time</strong> &amp;{' '}
              <strong>Kuliah</strong> memilih hari libur (<strong>OFF</strong>)
              bebas di Kalender Bulanan (1× tgl 1–14 &amp; 1× tgl 15–akhir); kru{' '}
              <strong>Kuliah</strong> wajib shift <strong>Malam</strong>{' '}
              Senin–Kamis &amp; bebas Jumat–Minggu. Kru{' '}
              <strong>Part-time (Sekolah)</strong> default <strong>OFF</strong>{' '}
              Senin–Kamis, masuk rutin Jumat–Minggu, dan otomatis mencover kru
              satu divisi yang <strong>OFF / Sakit / Izin</strong>.
            </p>
          </div>

          <Card className="overflow-hidden">
            <CardContent className="p-0">
              {rosterQuery.isLoading ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Memuat template mingguan...
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs select-none">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th className="sticky left-0 z-10 min-w-[200px] bg-card border-r border-border px-3 py-2 text-left text-[11px] font-semibold">
                          Kru & Divisi
                        </th>
                        {DAY_OF_WEEK_LIST.map((day) => (
                          <th
                            key={day.dayOfWeek}
                            className={cn(
                              'min-w-[96px] border-r border-border/60 px-2 py-2 text-center font-semibold text-[11px]',
                              day.dayOfWeek >= 6 &&
                                'bg-amber-50/70 text-amber-900',
                            )}
                          >
                            {day.label}
                          </th>
                        ))}
                        <th className="min-w-[100px] px-2 py-2 text-center font-semibold text-[11px] text-muted-foreground">
                          Shift Kerja
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {divisionGroups.map((group) => (
                        <Fragment key={group.division}>
                          <tr className="border-y border-border bg-muted/60">
                            <td className="sticky left-0 z-10 bg-muted/95 backdrop-blur border-r border-border px-3 py-1 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                              <div className="flex items-center justify-between gap-2">
                                <DivisionBadge division={group.division} />
                                <span className="text-[10px] font-medium text-muted-foreground tabular-nums">
                                  {group.employees.length} kru
                                </span>
                              </div>
                            </td>
                            <td
                              colSpan={DAY_OF_WEEK_LIST.length + 1}
                              className="bg-muted/40 px-2 py-1"
                            />
                          </tr>
                          {group.employees.map((emp) => {
                            const isPartTimeWeekend =
                              emp.employmentType === 'PART_TIME_WEEKEND'
                            const isStudentEvening =
                              emp.employmentType === 'STUDENT_EVENING'
                            const targetWorkDays = isPartTimeWeekend ? 3 : 7
                        let workDays = 0
                        let legacyNonWorkDays = 0
                        for (const day of DAY_OF_WEEK_LIST) {
                          if (
                            isPartTimeWeekend &&
                            isWeekendPartTimeOffDay(day.dayOfWeek)
                          ) {
                            continue
                          }
                          if (
                            isStudentEvening &&
                            isStudentEveningNightOnlyDay(day.dayOfWeek)
                          ) {
                            workDays++
                            continue
                          }
                          const sc = templateMap.get(
                            `${emp.id}:${day.dayOfWeek}`,
                          )?.shiftCode
                          if (sc && isNonWorkShiftCode(sc)) {
                            legacyNonWorkDays++
                          } else if (sc && isWorkShiftCode(sc)) {
                            workDays++
                          }
                        }

                        return (
                          <tr
                            key={emp.id}
                            className="border-b border-border/70 hover:bg-muted/20"
                          >
                            <td className="sticky left-0 z-10 bg-card border-r border-border px-3 py-2">
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0 flex items-center gap-1.5">
                                  <span className="font-medium text-foreground truncate">
                                    {emp.name}
                                  </span>
                                  {isPartTimeWeekend && (
                                    <span className="inline-flex items-center gap-0.5 rounded border border-violet-200 bg-violet-50 px-1 py-0.5 text-[9px] font-medium text-violet-800 shrink-0">
                                      <GraduationCap className="h-2.5 w-2.5" />
                                      Jum–Min
                                    </span>
                                  )}
                                  {isStudentEvening && (
                                    <span className="inline-flex items-center gap-0.5 rounded border border-indigo-200 bg-indigo-50 px-1 py-0.5 text-[9px] font-medium text-indigo-800 shrink-0">
                                      <GraduationCap className="h-2.5 w-2.5" />
                                      Kuliah
                                    </span>
                                  )}
                                </div>
                                <DivisionBadge
                                  division={emp.primaryDivision}
                                  compact
                                />
                              </div>
                            </td>
                            {DAY_OF_WEEK_LIST.map((day) => {
                              const isSchoolOffDay =
                                isPartTimeWeekend &&
                                isWeekendPartTimeOffDay(day.dayOfWeek)

                              if (isSchoolOffDay) {
                                return (
                                  <td
                                    key={day.dayOfWeek}
                                    className="border-r border-border/50 p-1.5 text-center bg-slate-50/70"
                                  >
                                    <div
                                      className="h-8 w-full rounded border border-slate-300 bg-slate-200/90 text-slate-700 text-[10px] font-semibold inline-flex items-center justify-center cursor-not-allowed"
                                      title="Default OFF Senin–Kamis (sekolah). Otomatis masuk untuk mencover jika ada kru satu divisi yang OFF/Sakit/Izin."
                                    >
                                      <span>OFF · Cover</span>
                                    </div>
                                  </td>
                                )
                              }

                              const isCollegeNightDay =
                                isStudentEvening &&
                                isStudentEveningNightOnlyDay(day.dayOfWeek)

                              if (isCollegeNightDay) {
                                return (
                                  <td
                                    key={day.dayOfWeek}
                                    className="border-r border-border/50 p-1.5 text-center bg-indigo-50/40"
                                  >
                                    <div
                                      className="h-8 w-full rounded border border-indigo-800 bg-indigo-700/90 text-white text-xs font-bold inline-flex items-center justify-center cursor-not-allowed"
                                      title="Otomatis shift Malam Senin–Kamis (kru kuliah). Jumat–Minggu bebas shift."
                                    >
                                      <span>MLM</span>
                                    </div>
                                  </td>
                                )
                              }

                              const tpl = templateMap.get(
                                `${emp.id}:${day.dayOfWeek}`,
                              )
                              const meta =
                                tpl && isWorkShiftCode(tpl.shiftCode)
                                  ? SHIFT_META[tpl.shiftCode]
                                  : null
                              return (
                                <td
                                  key={day.dayOfWeek}
                                  className={cn(
                                    'border-r border-border/50 p-1.5 text-center',
                                    day.dayOfWeek >= 6 && 'bg-amber-50/30',
                                  )}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextShift = getNextWorkShiftCode(
                                        tpl?.shiftCode,
                                      )
                                      templateMutation.mutate({
                                        employeeId: emp.id,
                                        dayOfWeek: day.dayOfWeek,
                                        shiftCode: nextShift,
                                      })
                                    }}
                                    className={cn(
                                      'h-8 w-full rounded border text-xs font-bold transition-all cursor-pointer inline-flex items-center justify-center',
                                      meta
                                        ? meta.cellClass
                                        : 'border-dashed border-border text-muted-foreground/50 hover:border-slate-400 hover:bg-muted/40',
                                    )}
                                    title="Klik untuk rotasi shift kerja (PGI → MDL → MLM)"
                                  >
                                    {meta && tpl ? (
                                      <span>{meta.short}</span>
                                    ) : (
                                      '—'
                                    )}
                                  </button>
                                </td>
                              )
                            })}
                            <td className="px-2 py-1.5 text-center tabular-nums">
                              {workDays === 0 && legacyNonWorkDays === 0 ? (
                                <span className="text-[11px] text-muted-foreground">
                                  Belum diatur
                                </span>
                              ) : legacyNonWorkDays > 0 ? (
                                <Badge
                                  variant="outline"
                                  className="bg-amber-50 text-amber-800 border-amber-200"
                                >
                                  {workDays}/{targetWorkDays} hari
                                </Badge>
                              ) : (
                                <Badge
                                  variant={
                                    isPartTimeWeekend || isStudentEvening
                                      ? 'outline'
                                      : 'secondary'
                                  }
                                  className={cn(
                                    isPartTimeWeekend &&
                                      'bg-violet-50 text-violet-800 border-violet-200',
                                    isStudentEvening &&
                                      'bg-indigo-50 text-indigo-800 border-indigo-200',
                                  )}
                                >
                                  {workDays}/{targetWorkDays}{' '}
                                  {isPartTimeWeekend
                                    ? 'Jum–Min'
                                    : isStudentEvening
                                      ? 'Kuliah'
                                      : 'hari'}
                                </Badge>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Generate from Weekly Template Dialog */}
      <Dialog open={generateDialogOpen} onOpenChange={setGenerateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Generate Jadwal dari Template Mingguan</DialogTitle>
            <DialogDescription>
              Mengisi shift kerja (Pagi, Middle, Malam) untuk{' '}
              <strong>
                {MONTH_NAMES_ID[month - 1]} {year}
              </strong>{' '}
              berdasarkan Template Mingguan. Jadwal <strong>OFF</strong>,{' '}
              <strong>Sakit</strong>, dan <strong>Izin</strong> di Kalender
              Bulanan <strong>tidak akan ditimpa</strong>.
              {hasPastDaysInMonth && !allowPastEdit && (
                <>
                  {' '}
                  Tanggal yang sudah lewat otomatis dilewati dan tetap terkunci.
                </>
              )}
              {hasPastDaysInMonth && allowPastEdit && (
                <>
                  {' '}
                  <strong className="text-amber-700">
                    Mode Koreksi Tanggal Lampau sedang aktif
                  </strong>
                  , sehingga tanggal lampau ikut diproses.
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="flex items-start gap-2.5 rounded-md border border-border bg-muted/40 p-3">
              <Checkbox
                id="overwrite-existing"
                checked={overwriteExisting}
                onCheckedChange={(checked) =>
                  setOverwriteExisting(checked === true)
                }
                className="mt-0.5"
              />
              <div className="space-y-0.5">
                <Label
                  htmlFor="overwrite-existing"
                  className="text-xs font-medium cursor-pointer"
                >
                  Timpa shift kerja yang sudah ada (Overwrite Work Shifts)
                </Label>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Jika tidak dicentang, hanya tanggal yang masih kosong yang
                  akan diisi. Jika dicentang, shift kerja akan diperbarui namun
                  tanggal <strong>OFF, Sakit, dan Izin</strong> tetap
                  dipertahankan.
                </p>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setGenerateDialogOpen(false)}
              disabled={generateMutation.isPending}
            >
              Batal
            </Button>
            <Button
              onClick={() => generateMutation.mutate()}
              disabled={generateMutation.isPending}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {generateMutation.isPending
                ? 'Memproses...'
                : 'Generate Jadwal'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Weekly WhatsApp Export Dialog */}
      <WeeklyWaExportDialog
        open={weeklyExportOpen}
        onOpenChange={setWeeklyExportOpen}
      />

      {/* Unlock Past Dates Confirmation Dialog */}
      <Dialog
        open={unlockPastDialogOpen}
        onOpenChange={setUnlockPastDialogOpen}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <LockOpen className="h-4 w-4 text-amber-600" />
              Buka Kunci Edit Tanggal Lampau?
            </DialogTitle>
            <DialogDescription>
              Tanggal sebelum hari ini dikunci secara default agar jadwal
              historis tidak berubah tanpa sengaja. Aktifkan mode koreksi ini
              hanya jika ada kesalahan input yang perlu diperbaiki, lalu klik{' '}
              <strong>Kunci Kembali</strong> setelah selesai.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setUnlockPastDialogOpen(false)}
            >
              Batal
            </Button>
            <Button
              className="bg-amber-600 text-white hover:bg-amber-700"
              onClick={() => {
                setAllowPastEdit(true)
                setUnlockPastDialogOpen(false)
                toast.info(
                  'Mode koreksi tanggal lampau aktif. Jangan lupa kunci kembali setelah selesai.',
                )
              }}
            >
              <LockOpen className="h-3.5 w-3.5" />
              Buka Kunci untuk Koreksi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
