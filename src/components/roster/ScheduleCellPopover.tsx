import { useEffect, useState } from 'react'
import { Lock, LockOpen, StickyNote } from 'lucide-react'
import { ShiftIcon } from '@/components/ShiftIcon'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import type { Division, Employee, ShiftCode, ShiftSchedule } from '@/db/schema'
import {
  ABSENCE_SHIFT_CODES,
  CORE_SHIFT_CODES,
  DIVISIONS,
  DIVISION_META,
  SHIFT_META,
  WORK_SHIFT_CODES,
  isNonWorkShiftCode,
  isWorkShiftCode,
  type WorkShiftCode,
} from '@/lib/domain'
import { cn } from '@/lib/utils'

interface ScheduleCellPopoverProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  employee: Employee
  workDate: string
  schedule?: ShiftSchedule
  readOnly?: boolean
  onRequestUnlockPast?: () => void
  offLockedReason?: string | null
  nightOnlyReason?: string | null
  trigger: React.ReactNode
  onSave: (payload: {
    employeeId: string
    workDate: string
    shiftCode: ShiftCode
    secondShiftCode: WorkShiftCode | null
    assignedDivision: Division | null
    notes: string | null
  }) => void
}

export function ScheduleCellPopover({
  open,
  onOpenChange,
  employee,
  workDate,
  schedule,
  readOnly = false,
  onRequestUnlockPast,
  offLockedReason,
  nightOnlyReason,
  trigger,
  onSave,
}: ScheduleCellPopoverProps) {
  const defaultShift: ShiftCode = nightOnlyReason ? 'MALAM' : 'PAGI'
  const [shiftCode, setShiftCode] = useState<ShiftCode>(
    schedule?.shiftCode ?? defaultShift,
  )
  const [secondShiftCode, setSecondShiftCode] = useState<string>(
    schedule?.secondShiftCode && isWorkShiftCode(schedule.secondShiftCode)
      ? schedule.secondShiftCode
      : 'NONE',
  )
  const [assignedDivision, setAssignedDivision] = useState<string>(
    schedule?.assignedDivision ?? 'NONE',
  )
  const [notes, setNotes] = useState<string>(schedule?.notes ?? '')

  useEffect(() => {
    if (open) {
      setShiftCode(schedule?.shiftCode ?? (nightOnlyReason ? 'MALAM' : 'PAGI'))
      setSecondShiftCode(
        schedule?.secondShiftCode && isWorkShiftCode(schedule.secondShiftCode)
          ? schedule.secondShiftCode
          : 'NONE',
      )
      setAssignedDivision(schedule?.assignedDivision ?? 'NONE')
      setNotes(schedule?.notes ?? '')
    }
  }, [open, schedule, nightOnlyReason])

  const isOffLocked = Boolean(offLockedReason) && schedule?.shiftCode !== 'OFF'
  const isNightOnly = Boolean(nightOnlyReason)
  const nonWorkShift = isNonWorkShiftCode(shiftCode)
  const availableSecondShifts = WORK_SHIFT_CODES.filter(
    (code) =>
      code !== shiftCode &&
      !(isNightOnly && (code === 'PAGI' || code === 'MIDDLE')),
  )

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (readOnly) return
    if (shiftCode === 'OFF' && isOffLocked) return
    if (isNightOnly && (shiftCode === 'PAGI' || shiftCode === 'MIDDLE')) return
    const resolvedSecond: WorkShiftCode | null =
      nonWorkShift ||
      secondShiftCode === 'NONE' ||
      secondShiftCode === shiftCode ||
      !availableSecondShifts.includes(secondShiftCode as WorkShiftCode)
        ? null
        : (secondShiftCode as WorkShiftCode)
    onSave({
      employeeId: employee.id,
      workDate,
      shiftCode,
      secondShiftCode: resolvedSecond,
      assignedDivision:
        nonWorkShift || assignedDivision === 'NONE'
          ? null
          : (assignedDivision as Division),
      notes: notes.trim() ? notes.trim() : null,
    })
    onOpenChange(false)
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="center"
        side="bottom"
        className="w-72 p-3.5"
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex items-start justify-between gap-2 border-b border-border pb-2">
            <div>
              <div className="text-xs font-semibold text-foreground">
                {employee.name}
              </div>
              <div className="text-[11px] text-muted-foreground font-mono">
                {workDate} · {DIVISION_META[employee.primaryDivision].label}
              </div>
            </div>
            {readOnly ? (
              <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
            ) : (
              <StickyNote className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-0.5" />
            )}
          </div>

          {readOnly ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                <Lock className="h-3 w-3 shrink-0 text-slate-400" />
                <span>Tanggal sudah lewat — jadwal terkunci (hanya lihat).</span>
              </div>

              <div className="space-y-1">
                <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                  Status Shift
                </div>
                {schedule ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded border px-2 py-1 text-xs font-semibold',
                        SHIFT_META[schedule.shiftCode].badgeClass,
                      )}
                    >
                      <ShiftIcon
                        code={schedule.shiftCode}
                        className="h-3.5 w-3.5"
                      />
                      <span>{SHIFT_META[schedule.shiftCode].label}</span>
                      <span className="font-normal opacity-75">
                        ({SHIFT_META[schedule.shiftCode].timeRange})
                      </span>
                    </div>
                    {schedule.secondShiftCode &&
                      isWorkShiftCode(schedule.secondShiftCode) && (
                        <div
                          className={cn(
                            'inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-semibold',
                            SHIFT_META[schedule.secondShiftCode].badgeClass,
                          )}
                        >
                          <span className="text-[10px] font-bold">+2×</span>
                          <ShiftIcon
                            code={schedule.secondShiftCode}
                            className="h-3.5 w-3.5"
                          />
                          <span>
                            {SHIFT_META[schedule.secondShiftCode].label}
                          </span>
                        </div>
                      )}
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground">
                    Tidak ada jadwal tercatat
                  </div>
                )}
              </div>

              {schedule?.assignedDivision && (
                <div className="space-y-0.5">
                  <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    Divisi Cover
                  </div>
                  <div className="text-xs font-medium text-foreground">
                    Cover {DIVISION_META[schedule.assignedDivision].label}
                  </div>
                </div>
              )}

              {schedule?.notes && (
                <div className="space-y-0.5">
                  <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    Catatan
                  </div>
                  <div className="rounded border border-border/70 bg-muted/40 px-2 py-1.5 text-xs text-foreground">
                    {schedule.notes}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-1.5 pt-1">
                {onRequestUnlockPast ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-amber-700 hover:text-amber-800 hover:bg-amber-50 px-2"
                    onClick={() => {
                      onOpenChange(false)
                      onRequestUnlockPast()
                    }}
                  >
                    <LockOpen className="h-3 w-3" />
                    Buka Kunci
                  </Button>
                ) : (
                  <span />
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenChange(false)}
                >
                  Tutup
                </Button>
              </div>
            </div>
          ) : (
            <>

          <div className="space-y-2">
            <div className="space-y-1.5">
              <Label className="text-[11px]">Shift & Libur Reguler</Label>
              <div className="grid grid-cols-4 gap-1">
                {CORE_SHIFT_CODES.map((code) => {
                  const meta = SHIFT_META[code]
                  const selected = shiftCode === code
                  const lockedByOff = code === 'OFF' && isOffLocked
                  const lockedByCollege =
                    isNightOnly && (code === 'PAGI' || code === 'MIDDLE')
                  const disabled = lockedByOff || lockedByCollege
                  const lockTip = lockedByOff
                    ? (offLockedReason ?? undefined)
                    : lockedByCollege
                      ? (nightOnlyReason ?? undefined)
                      : meta.label
                  return (
                    <button
                      key={code}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        if (!disabled) setShiftCode(code)
                      }}
                      className={cn(
                        'rounded border py-1.5 px-1 text-[10px] font-semibold transition-all flex flex-col items-center justify-center gap-0.5 leading-none',
                        meta.cellClass,
                        disabled
                          ? 'opacity-45 cursor-not-allowed'
                          : 'cursor-pointer',
                        selected && 'ring-2 ring-slate-900 ring-offset-1',
                      )}
                      title={lockTip}
                    >
                      {disabled ? (
                        <Lock className="h-3 w-3 shrink-0" />
                      ) : (
                        <ShiftIcon code={code} className="h-3.5 w-3.5" />
                      )}
                      <span>{meta.label}</span>
                    </button>
                  )
                })}
              </div>
              {isNightOnly && nightOnlyReason && (
                <p className="rounded border border-indigo-200 bg-indigo-50/90 px-2 py-1.5 text-[10px] leading-snug text-indigo-900">
                  {nightOnlyReason}
                </p>
              )}
              {isOffLocked && offLockedReason && (
                <p className="rounded border border-amber-200 bg-amber-50/90 px-2 py-1.5 text-[10px] leading-snug text-amber-900">
                  {offLockedReason} Ubah hari libur tersebut terlebih dahulu
                  jika ingin memindahkan.
                </p>
              )}
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] text-muted-foreground font-normal">
                Ketidakhadiran (tidak memotong jatah OFF)
              </Label>
              <div className="grid grid-cols-2 gap-1">
                {ABSENCE_SHIFT_CODES.map((code) => {
                  const meta = SHIFT_META[code]
                  const selected = shiftCode === code
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setShiftCode(code)}
                      className={cn(
                        'rounded border py-1.5 text-[11px] font-semibold transition-all cursor-pointer inline-flex items-center justify-center gap-1.5',
                        meta.cellClass,
                        selected && 'ring-2 ring-slate-900 ring-offset-1',
                      )}
                    >
                      <ShiftIcon code={code} className="h-3.5 w-3.5" />
                      <span>{meta.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor={`second-shift-${employee.id}-${workDate}`}
              className="text-[11px]"
            >
              Double Shift / Shift ke-2 (Opsional)
            </Label>
            <Select
              value={
                nonWorkShift || availableSecondShifts.length === 0
                  ? 'NONE'
                  : secondShiftCode === shiftCode
                    ? 'NONE'
                    : secondShiftCode
              }
              onValueChange={setSecondShiftCode}
              disabled={nonWorkShift || availableSecondShifts.length === 0}
            >
              <SelectTrigger
                id={`second-shift-${employee.id}-${workDate}`}
                className="h-8 text-xs"
              >
                <SelectValue placeholder="Tidak (1 shift normal)" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NONE">Tidak (1 shift normal)</SelectItem>
                {availableSecondShifts.map((code) => {
                  const isIdealPair =
                    (shiftCode === 'PAGI' && code === 'MALAM') ||
                    (shiftCode === 'MALAM' && code === 'PAGI')
                  return (
                    <SelectItem key={code} value={code}>
                      + {SHIFT_META[code].label} ({SHIFT_META[code].timeRange})
                      {isIdealPair ? ' · Sambung' : ''}
                    </SelectItem>
                  )
                })}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor={`div-${employee.id}-${workDate}`}
              className="text-[11px]"
            >
              Divisi Penugasan{' '}
              {employee.primaryDivision === 'MULTI'
                ? '(MULTI Cover)'
                : '(Opsional)'}
            </Label>
            <Select
              value={nonWorkShift ? 'NONE' : assignedDivision}
              onValueChange={setAssignedDivision}
              disabled={nonWorkShift}
            >
              <SelectTrigger
                id={`div-${employee.id}-${workDate}`}
                className="h-8 text-xs"
              >
                <SelectValue placeholder="Default divisi utama" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NONE">
                  Default ({DIVISION_META[employee.primaryDivision].label})
                </SelectItem>
                {DIVISIONS.filter((d) => d !== 'MULTI').map((div) => (
                  <SelectItem key={div} value={div}>
                    Cover {DIVISION_META[div].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`notes-${employee.id}-${workDate}`} className="text-[11px]">
              Catatan
            </Label>
            <Textarea
              id={`notes-${employee.id}-${workDate}`}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                shiftCode === 'SAKIT'
                  ? 'Contoh: Demam, surat dokter...'
                  : shiftCode === 'IZIN'
                    ? 'Contoh: Izin acara keluarga...'
                    : 'Contoh: Tukar shift, cover bar sore...'
              }
              className="min-h-[56px] text-xs resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-1.5 pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Batal
            </Button>
            <Button type="submit" size="sm">
              Simpan
            </Button>
          </div>
            </>
          )}
        </form>
      </PopoverContent>
    </Popover>
  )
}
