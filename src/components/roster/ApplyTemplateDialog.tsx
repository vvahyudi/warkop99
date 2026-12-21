import { useEffect, useMemo, useState } from 'react'
import {
  CalendarCheck2,
  Check,
  ChevronLeft,
  ChevronRight,
  Lock,
  X,
} from 'lucide-react'
import { MonthYearPicker } from '@/components/MonthYearPicker'
import { Button } from '@/components/ui/button'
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
  MONTH_NAMES_ID,
  SHORT_MONTH_NAMES_ID,
  addDaysToDateString,
  getDaysInMonth,
  getMondayOfWeek,
  getTodayDateString,
  getWeeksInMonth,
} from '@/lib/domain'
import { cn } from '@/lib/utils'

export interface ApplyTemplatePayload {
  scope: 'month' | 'weeks'
  year: number
  month: number
  weekStartDates?: string[]
  overwriteExisting: boolean
}

interface ApplyTemplateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialYear: number
  initialMonth: number
  defaultOverwrite: boolean
  allowPastEdit: boolean
  isPending: boolean
  onApply: (payload: ApplyTemplatePayload) => void
}

function formatShortWeekRange(mondayDate: string): string {
  const sundayDate = addDaysToDateString(mondayDate, 6)
  const [sy, sm, sd] = mondayDate.split('-').map(Number)
  const [ey, em, ed] = sundayDate.split('-').map(Number)
  if (sy === ey && sm === em) {
    return `${sd}–${ed} ${SHORT_MONTH_NAMES_ID[em - 1]}`
  }
  if (sy === ey) {
    return `${sd} ${SHORT_MONTH_NAMES_ID[sm - 1]}–${ed} ${SHORT_MONTH_NAMES_ID[em - 1]}`
  }
  return `${sd} ${SHORT_MONTH_NAMES_ID[sm - 1]} ${sy}–${ed} ${SHORT_MONTH_NAMES_ID[em - 1]} ${ey}`
}

function sameWeekSelection(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const sortedA = [...a].sort()
  const sortedB = [...b].sort()
  return sortedA.every((val, i) => val === sortedB[i])
}

export function ApplyTemplateDialog({
  open,
  onOpenChange,
  initialYear,
  initialMonth,
  defaultOverwrite,
  allowPastEdit,
  isPending,
  onApply,
}: ApplyTemplateDialogProps) {
  const todayStr = getTodayDateString()
  const [todayYear, todayMonth] = todayStr.split('-').map(Number)
  const thisWeekMonday = useMemo(() => getMondayOfWeek(todayStr), [todayStr])
  const nextWeekMonday = useMemo(
    () => addDaysToDateString(thisWeekMonday, 7),
    [thisWeekMonday],
  )
  const twoWeeksPreset = useMemo(
    () => [nextWeekMonday, addDaysToDateString(thisWeekMonday, 14)],
    [thisWeekMonday, nextWeekMonday],
  )
  const fourWeeksPreset = useMemo(
    () => [
      nextWeekMonday,
      addDaysToDateString(thisWeekMonday, 14),
      addDaysToDateString(thisWeekMonday, 21),
      addDaysToDateString(thisWeekMonday, 28),
    ],
    [thisWeekMonday, nextWeekMonday],
  )

  const [scope, setScope] = useState<'weeks' | 'month'>('weeks')
  const [targetYear, setTargetYear] = useState(initialYear)
  const [targetMonth, setTargetMonth] = useState(initialMonth)
  const [browseYear, setBrowseYear] = useState(initialYear)
  const [browseMonth, setBrowseMonth] = useState(initialMonth)
  const [selectedMondays, setSelectedMondays] = useState<string[]>([
    nextWeekMonday,
  ])
  const [overwriteExisting, setOverwriteExisting] = useState(defaultOverwrite)

  useEffect(() => {
    if (!open) return
    setTargetYear(initialYear)
    setTargetMonth(initialMonth)
    setBrowseYear(initialYear)
    setBrowseMonth(initialMonth)
    setOverwriteExisting(defaultOverwrite)

    const weeksInInitial = getWeeksInMonth(initialYear, initialMonth)
    const defaultWeek =
      weeksInInitial.find((w) => w.mondayDate === nextWeekMonday)?.mondayDate ??
      weeksInInitial.find((w) => w.isCurrentWeek)?.mondayDate ??
      weeksInInitial.find((w) => w.sundayDate >= todayStr)?.mondayDate ??
      weeksInInitial[0]?.mondayDate ??
      nextWeekMonday
    setSelectedMondays([defaultWeek])
  }, [open, initialYear, initialMonth, defaultOverwrite, nextWeekMonday, todayStr])

  const yearOptions = useMemo(
    () => Array.from({ length: 6 }, (_, i) => todayYear - 2 + i),
    [todayYear],
  )

  const browsedWeeks = useMemo(
    () => getWeeksInMonth(browseYear, browseMonth),
    [browseYear, browseMonth],
  )

  const sortedSelectedMondays = useMemo(
    () => [...selectedMondays].sort(),
    [selectedMondays],
  )

  const focusBrowseOnMonday = (mondayDate: string) => {
    const thursday = addDaysToDateString(mondayDate, 3)
    setBrowseYear(Number(thursday.slice(0, 4)))
    setBrowseMonth(Number(thursday.slice(5, 7)))
  }

  const handleToggleWeek = (mondayDate: string) => {
    setSelectedMondays((prev) => {
      if (prev.includes(mondayDate)) {
        return prev.filter((m) => m !== mondayDate)
      }
      if (prev.length >= 12) return prev
      return [...prev, mondayDate].sort()
    })
  }

  const handleSelectPreset = (mondays: string[]) => {
    setSelectedMondays(mondays)
    if (mondays[0]) {
      focusBrowseOnMonday(mondays[0])
    }
  }

  const handlePrevBrowseMonth = () => {
    if (browseMonth === 1) {
      setBrowseMonth(12)
      setBrowseYear((y) => y - 1)
    } else {
      setBrowseMonth((m) => m - 1)
    }
  }

  const handleNextBrowseMonth = () => {
    if (browseMonth === 12) {
      setBrowseMonth(1)
      setBrowseYear((y) => y + 1)
    } else {
      setBrowseMonth((m) => m + 1)
    }
  }

  const handlePrevTargetMonth = () => {
    if (targetMonth === 1) {
      setTargetMonth(12)
      setTargetYear((y) => y - 1)
    } else {
      setTargetMonth((m) => m - 1)
    }
  }

  const handleNextTargetMonth = () => {
    if (targetMonth === 12) {
      setTargetMonth(1)
      setTargetYear((y) => y + 1)
    } else {
      setTargetMonth((m) => m + 1)
    }
  }

  const nextCalendarMonth = todayMonth === 12 ? 1 : todayMonth + 1
  const nextCalendarYear = todayMonth === 12 ? todayYear + 1 : todayYear

  const isSubmitDisabled =
    isPending || (scope === 'weeks' && sortedSelectedMondays.length === 0)

  const submitLabel = isPending
    ? 'Menerapkan...'
    : scope === 'weeks'
      ? sortedSelectedMondays.length === 0
        ? 'Pilih Minggu Terlebih Dahulu'
        : `Terapkan ke ${sortedSelectedMondays.length} Minggu`
      : `Terapkan ke ${MONTH_NAMES_ID[targetMonth - 1]} ${targetYear}`

  const handleSubmit = () => {
    if (isSubmitDisabled) return
    if (scope === 'weeks') {
      const firstThursday = addDaysToDateString(sortedSelectedMondays[0], 3)
      onApply({
        scope: 'weeks',
        year: Number(firstThursday.slice(0, 4)),
        month: Number(firstThursday.slice(5, 7)),
        weekStartDates: sortedSelectedMondays,
        overwriteExisting,
      })
    } else {
      onApply({
        scope: 'month',
        year: targetYear,
        month: targetMonth,
        overwriteExisting,
      })
    }
  }

  const presets = [
    { label: 'Minggu Ini', mondays: [thisWeekMonday] },
    { label: 'Minggu Depan', mondays: [nextWeekMonday] },
    { label: '2 Minggu Depan', mondays: twoWeeksPreset },
    { label: '4 Minggu Depan', mondays: fourWeeksPreset },
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarCheck2
              className="h-4 w-4 text-amber-700"
              aria-hidden="true"
            />
            Terapkan Template Mingguan
          </DialogTitle>
          <DialogDescription>
            Jadwal <strong>OFF</strong>, <strong>Sakit</strong>, dan{' '}
            <strong>Izin</strong> kru reguler &amp; kuliah tetap aman.
            {allowPastEdit ? (
              <>
                {' '}
                <strong className="text-amber-700">
                  Mode Koreksi Tanggal Lampau aktif
                </strong>
                , tanggal lampau ikut diperbarui.
              </>
            ) : (
              <> Tanggal yang sudah lewat otomatis dilewati.</>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5 py-1">
          {/* Scope Segmented Control */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Mode Penerapan</Label>
            <div className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1">
              <button
                type="button"
                onClick={() => setScope('weeks')}
                className={cn(
                  'h-9 md:h-8 rounded-sm px-3 text-xs font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  scope === 'weeks'
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Pilih Mingguan (1 atau beberapa)
              </button>
              <button
                type="button"
                onClick={() => setScope('month')}
                className={cn(
                  'h-9 md:h-8 rounded-sm px-3 text-xs font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  scope === 'month'
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Seluruh Bulan
              </button>
            </div>
          </div>

          {scope === 'weeks' ? (
            <div className="space-y-2.5">
              {/* Quick Presets */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {presets.map((preset) => {
                  const active = sameWeekSelection(
                    sortedSelectedMondays,
                    preset.mondays,
                  )
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => handleSelectPreset(preset.mondays)}
                      className={cn(
                        'h-9 md:h-8 rounded-md border px-2 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-input bg-card text-foreground hover:bg-accent',
                      )}
                    >
                      {preset.label}
                    </button>
                  )
                })}
              </div>

              {/* Browsable Month Week Picker */}
              <div className="rounded-lg border border-border bg-card overflow-hidden">
                <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-muted/35 px-2.5 py-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handlePrevBrowseMonth}
                      aria-label="Bulan sebelumnya"
                      className="inline-flex h-8 w-8 md:h-7 md:w-7 items-center justify-center rounded-md border border-input bg-card text-slate-600 hover:bg-accent hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ChevronLeft
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                    </button>
                    <span className="min-w-[126px] text-center text-xs font-bold text-foreground">
                      {MONTH_NAMES_ID[browseMonth - 1]} {browseYear}
                    </span>
                    <button
                      type="button"
                      onClick={handleNextBrowseMonth}
                      aria-label="Bulan berikutnya"
                      className="inline-flex h-8 w-8 md:h-7 md:w-7 items-center justify-center rounded-md border border-input bg-card text-slate-600 hover:bg-accent hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ChevronRight
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="text-muted-foreground tabular-nums">
                      {sortedSelectedMondays.length} dipilih
                    </span>
                    {sortedSelectedMondays.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedMondays([])}
                        className="font-medium text-slate-600 underline underline-offset-2 hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-0.5"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {browsedWeeks.map((w) => {
                    const selected = sortedSelectedMondays.includes(
                      w.mondayDate,
                    )
                    const isEntirelyPast =
                      w.sundayDate < todayStr && !allowPastEdit
                    return (
                      <button
                        key={w.mondayDate}
                        type="button"
                        disabled={isEntirelyPast}
                        onClick={() => handleToggleWeek(w.mondayDate)}
                        className={cn(
                          'flex items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          isEntirelyPast
                            ? 'border-border/60 bg-muted/40 text-muted-foreground opacity-60 cursor-not-allowed'
                            : selected
                              ? 'border-slate-900 bg-slate-900 text-white cursor-pointer'
                              : 'border-border bg-card text-foreground hover:border-slate-300 hover:bg-muted/35 cursor-pointer',
                        )}
                      >
                        <span
                          className={cn(
                            'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                            isEntirelyPast
                              ? 'border-slate-300 bg-slate-100 text-slate-400'
                              : selected
                                ? 'border-amber-400 bg-amber-400 text-slate-950'
                                : 'border-slate-300 bg-card',
                          )}
                          aria-hidden="true"
                        >
                          {isEntirelyPast ? (
                            <Lock className="h-2.5 w-2.5" />
                          ) : selected ? (
                            <Check className="h-3 w-3 stroke-[3]" />
                          ) : null}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold leading-none">
                              {w.shortTitle}
                            </span>
                            {w.isCurrentWeek && (
                              <span
                                className={cn(
                                  'rounded px-1.5 py-0.5 text-[9px] font-bold leading-none',
                                  selected
                                    ? 'bg-emerald-500 text-slate-950'
                                    : 'bg-emerald-700 text-white',
                                )}
                              >
                                Ini
                              </span>
                            )}
                            {isEntirelyPast && (
                              <span className="text-[10px] font-normal">
                                Lewat
                              </span>
                            )}
                          </div>
                          <div
                            className={cn(
                              'text-[11px] tabular-nums mt-0.5 truncate',
                              selected
                                ? 'text-slate-200'
                                : 'text-muted-foreground',
                            )}
                          >
                            {w.shortRangeLabel}
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Selected Weeks Summary Strip */}
              <div className="rounded-md border border-border bg-muted/35 px-3 py-2 space-y-1.5">
                <div className="text-[11px] font-medium text-muted-foreground">
                  {sortedSelectedMondays.length > 0 ? (
                    <>
                      Periode diterapkan (
                      <strong className="text-foreground">
                        {sortedSelectedMondays.length} minggu ·{' '}
                        {sortedSelectedMondays.length * 7} hari
                      </strong>
                      ):
                    </>
                  ) : (
                    'Pilih minimal 1 minggu pada daftar di atas (boleh lintas bulan).'
                  )}
                </div>
                {sortedSelectedMondays.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {sortedSelectedMondays.map((monday) => (
                      <span
                        key={monday}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-card pl-2 pr-1 py-0.5 text-[11px] font-medium text-foreground tabular-nums"
                      >
                        <span>{formatShortWeekRange(monday)}</span>
                        <button
                          type="button"
                          onClick={() => handleToggleWeek(monday)}
                          aria-label={`Hapus minggu ${formatShortWeekRange(monday)}`}
                          className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <MonthYearPicker
                  month={targetMonth}
                  year={targetYear}
                  yearOptions={yearOptions}
                  onMonthChange={setTargetMonth}
                  onYearChange={setTargetYear}
                  onPrev={handlePrevTargetMonth}
                  onNext={handleNextTargetMonth}
                  className="w-full sm:w-auto"
                />
                <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                  <Button
                    type="button"
                    variant={
                      targetMonth === todayMonth && targetYear === todayYear
                        ? 'default'
                        : 'outline'
                    }
                    onClick={() => {
                      setTargetMonth(todayMonth)
                      setTargetYear(todayYear)
                    }}
                  >
                    Bulan Ini
                  </Button>
                  <Button
                    type="button"
                    variant={
                      targetMonth === nextCalendarMonth &&
                      targetYear === nextCalendarYear
                        ? 'default'
                        : 'outline'
                    }
                    onClick={() => {
                      setTargetMonth(nextCalendarMonth)
                      setTargetYear(nextCalendarYear)
                    }}
                  >
                    Bulan Depan
                  </Button>
                </div>
              </div>
              <div className="text-[11px] text-muted-foreground">
                Target:{' '}
                <strong className="text-foreground">
                  {MONTH_NAMES_ID[targetMonth - 1]} {targetYear} (
                  {getDaysInMonth(targetYear, targetMonth)} hari)
                </strong>
              </div>
            </div>
          )}

          {/* Overwrite Toggle */}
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
                Perbarui shift kerja yang sudah terisi
              </Label>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Shift kerja mengikuti Template Mingguan terbaru (termasuk kru
                sekolah), sedangkan <strong>OFF, Sakit &amp; Izin</strong> kru
                reguler/kuliah tetap aman. Tanpa centang, hanya mengisi tanggal
                kosong.
              </p>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            Batal
          </Button>
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitDisabled}
          >
            <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
            {submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
