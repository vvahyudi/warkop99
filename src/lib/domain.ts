import type {
  Division,
  EmploymentType,
  PayType,
  ShiftCode,
} from '@/db/schema'

export const DIVISIONS = ['BAR', 'DAPUR', 'WAITERS', 'KASIR', 'MULTI'] as const
export const EMPLOYMENT_TYPES = [
  'FULL_TIME',
  'STUDENT_EVENING',
  'PART_TIME_WEEKEND',
] as const
export const PAY_TYPES = ['MONTHLY', 'PER_SHIFT'] as const
export const WORK_SHIFT_CODES = ['PAGI', 'MIDDLE', 'MALAM'] as const
export const ABSENCE_SHIFT_CODES = ['SAKIT', 'IZIN'] as const
export const NON_WORK_SHIFT_CODES = ['OFF', 'SAKIT', 'IZIN'] as const
export const CORE_SHIFT_CODES = ['PAGI', 'MIDDLE', 'MALAM', 'OFF'] as const
export const SHIFT_CODES = [
  'PAGI',
  'MIDDLE',
  'MALAM',
  'OFF',
  'SAKIT',
  'IZIN',
] as const

export type WorkShiftCode = (typeof WORK_SHIFT_CODES)[number]
export type CoreShiftCode = (typeof CORE_SHIFT_CODES)[number]
export type AbsenceShiftCode = (typeof ABSENCE_SHIFT_CODES)[number]

export function isCoreShiftCode(
  code?: ShiftCode | null,
): code is CoreShiftCode {
  return (
    code === 'PAGI' ||
    code === 'MIDDLE' ||
    code === 'MALAM' ||
    code === 'OFF'
  )
}

export function isWorkShiftCode(
  code?: ShiftCode | null,
): code is WorkShiftCode {
  return code === 'PAGI' || code === 'MIDDLE' || code === 'MALAM'
}

export function isAbsenceShiftCode(
  code?: ShiftCode | null,
): code is AbsenceShiftCode {
  return code === 'SAKIT' || code === 'IZIN'
}

export function isNonWorkShiftCode(code?: ShiftCode | null): boolean {
  return code === 'OFF' || code === 'SAKIT' || code === 'IZIN'
}

export const SHIFT_CYCLE: Record<ShiftCode, ShiftCode> = {
  PAGI: 'MIDDLE',
  MIDDLE: 'MALAM',
  MALAM: 'OFF',
  OFF: 'PAGI',
  SAKIT: 'PAGI',
  IZIN: 'PAGI',
}

export const WORK_SHIFT_CYCLE: Record<WorkShiftCode, WorkShiftCode> = {
  PAGI: 'MIDDLE',
  MIDDLE: 'MALAM',
  MALAM: 'PAGI',
}

export function getNextShiftCode(current?: ShiftCode | null): ShiftCode {
  if (!current) return 'PAGI'
  return SHIFT_CYCLE[current]
}

export function getNextWorkShiftCode(
  current?: ShiftCode | null,
): WorkShiftCode {
  if (!current || !isWorkShiftCode(current)) return 'PAGI'
  return WORK_SHIFT_CYCLE[current]
}

export function getNextCoreShiftCode(
  current?: ShiftCode | null,
): CoreShiftCode {
  if (!current || current === 'OFF' || current === 'SAKIT' || current === 'IZIN')
    return 'PAGI'
  if (current === 'PAGI') return 'MIDDLE'
  if (current === 'MIDDLE') return 'MALAM'
  return 'OFF'
}

/**
 * Cycles shift code for a monthly calendar cell while respecting:
 * - 1x OFF per biweekly period rule (skips OFF if quota is already used on another date)
 * - nightOnlyWorkShift (e.g. STUDENT_EVENING on Mon-Thu: only MALAM or OFF)
 */
export function getNextMonthlyShiftCode(
  current: ShiftCode | null | undefined,
  canSetOff: boolean,
  nightOnlyWorkShift = false,
): ShiftCode {
  if (nightOnlyWorkShift) {
    if (current === 'MALAM') return canSetOff ? 'OFF' : 'MALAM'
    return 'MALAM'
  }
  if (!current || isNonWorkShiftCode(current)) return 'PAGI'
  if (current === 'MALAM') return canSetOff ? 'OFF' : 'PAGI'
  return SHIFT_CYCLE[current]
}

export const SHIFT_META: Record<
  ShiftCode,
  {
    code: ShiftCode
    label: string
    short: string
    timeRange: string
    durationHours: number
    colorHex: string
    cellClass: string
    badgeClass: string
    dotClass: string
    isDark: boolean
  }
> = {
  PAGI: {
    code: 'PAGI',
    label: 'Pagi',
    short: 'PGI',
    timeRange: '08:00–17:00',
    durationHours: 9,
    colorHex: '#F59E0B',
    cellClass:
      'bg-amber-400 text-amber-950 border-amber-500 hover:bg-amber-500',
    badgeClass: 'bg-amber-400 text-amber-950 border-amber-500',
    dotClass: 'bg-amber-500',
    isDark: false,
  },
  MIDDLE: {
    code: 'MIDDLE',
    label: 'Middle',
    short: 'MDL',
    timeRange: '14:00–22:00',
    durationHours: 8,
    colorHex: '#0369A1',
    cellClass: 'bg-sky-700 text-white border-sky-800 hover:bg-sky-800',
    badgeClass: 'bg-sky-700 text-white border-sky-800',
    dotClass: 'bg-sky-700',
    isDark: true,
  },
  MALAM: {
    code: 'MALAM',
    label: 'Malam',
    short: 'MLM',
    timeRange: '17:00–01:00',
    durationHours: 8,
    colorHex: '#4338CA',
    cellClass:
      'bg-indigo-700 text-white border-indigo-800 hover:bg-indigo-800',
    badgeClass: 'bg-indigo-700 text-white border-indigo-800',
    dotClass: 'bg-indigo-700',
    isDark: true,
  },
  OFF: {
    code: 'OFF',
    label: 'Off',
    short: 'OFF',
    timeRange: 'Libur',
    durationHours: 0,
    colorHex: '#94A3B8',
    cellClass:
      'bg-slate-200 text-slate-700 border-slate-300 hover:bg-slate-300',
    badgeClass: 'bg-slate-200 text-slate-700 border-slate-300',
    dotClass: 'bg-slate-400',
    isDark: false,
  },
  SAKIT: {
    code: 'SAKIT',
    label: 'Sakit',
    short: 'SKT',
    timeRange: 'Sakit',
    durationHours: 0,
    colorHex: '#E11D48',
    cellClass: 'bg-rose-600 text-white border-rose-700 hover:bg-rose-700',
    badgeClass: 'bg-rose-600 text-white border-rose-700',
    dotClass: 'bg-rose-600',
    isDark: true,
  },
  IZIN: {
    code: 'IZIN',
    label: 'Izin',
    short: 'IZN',
    timeRange: 'Izin',
    durationHours: 0,
    colorHex: '#C2410C',
    cellClass:
      'bg-orange-700 text-white border-orange-800 hover:bg-orange-800',
    badgeClass: 'bg-orange-700 text-white border-orange-800',
    dotClass: 'bg-orange-700',
    isDark: true,
  },
}

export function formatRupiah(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`
}

export const PAY_TYPE_META: Record<
  PayType,
  {
    code: PayType
    label: string
    shortLabel: string
    unitSuffix: string
    description: string
  }
> = {
  MONTHLY: {
    code: 'MONTHLY',
    label: 'Gaji Bulanan Tetap',
    shortLabel: 'Bulanan',
    unitSuffix: '/bln',
    description:
      'Gaji utuh jika masuk penuh (sesuai jatah 2× OFF); dipotong proporsional per hari Sakit/Izin & ditambah per Double Shift.',
  },
  PER_SHIFT: {
    code: 'PER_SHIFT',
    label: 'Tarif Per Shift',
    shortLabel: 'Per Shift',
    unitSuffix: '/shift',
    description:
      'Dihitung dari Total Shift Masuk × Tarif per Shift (Double Shift = 2× tarif).',
  },
}

export function getDefaultPayTypeForEmployment(
  employmentType: EmploymentType,
): PayType {
  return employmentType === 'PART_TIME_WEEKEND' ? 'PER_SHIFT' : 'MONTHLY'
}

export function getExpectedMonthlyWorkDays(
  year: number,
  month: number,
  employmentType: EmploymentType,
): number {
  const daysInMonth = getDaysInMonth(year, month)
  if (employmentType === 'PART_TIME_WEEKEND') {
    let friSunDays = 0
    for (let day = 1; day <= daysInMonth; day++) {
      const dow = getIsoDayOfWeek(year, month, day)
      if (!isWeekendPartTimeOffDay(dow)) friSunDays++
    }
    return Math.max(1, friSunDays)
  }
  // FULL_TIME & STUDENT_EVENING: 2 mandatory OFF days per month (1x P1 + 1x P2)
  return Math.max(1, daysInMonth - 2)
}

export interface ComputedEmployeePayroll {
  payType: PayType
  baseAmount: number
  expectedWorkDays: number
  dailyUnitRate: number
  absenceDeduction: number
  doubleShiftBonus: number
  estimatedPay: number
}

export function computeEmployeePayroll(input: {
  payType: PayType
  baseAmount: number
  employmentType: EmploymentType
  year: number
  month: number
  totalShifts: number
  doubleShiftDays: number
  sakit: number
  izin: number
}): ComputedEmployeePayroll {
  const expectedWorkDays = getExpectedMonthlyWorkDays(
    input.year,
    input.month,
    input.employmentType,
  )

  if (input.baseAmount <= 0) {
    return {
      payType: input.payType,
      baseAmount: 0,
      expectedWorkDays,
      dailyUnitRate: 0,
      absenceDeduction: 0,
      doubleShiftBonus: 0,
      estimatedPay: 0,
    }
  }

  if (input.payType === 'PER_SHIFT') {
    return {
      payType: 'PER_SHIFT',
      baseAmount: input.baseAmount,
      expectedWorkDays,
      dailyUnitRate: input.baseAmount,
      absenceDeduction: 0,
      doubleShiftBonus: 0,
      estimatedPay: input.totalShifts * input.baseAmount,
    }
  }

  // MONTHLY fixed salary: full attendance = exact baseAmount regardless of 28/30/31-day month.
  const exactUnitRate = input.baseAmount / expectedWorkDays
  const dailyUnitRate = Math.round(exactUnitRate)
  const absenceDays = input.sakit + input.izin
  const absenceDeduction = Math.round(absenceDays * exactUnitRate)
  const doubleShiftBonus = Math.round(input.doubleShiftDays * exactUnitRate)

  const estimatedPay =
    absenceDays === 0 && input.doubleShiftDays === 0
      ? input.baseAmount
      : Math.max(0, input.baseAmount - absenceDeduction + doubleShiftBonus)

  return {
    payType: 'MONTHLY',
    baseAmount: input.baseAmount,
    expectedWorkDays,
    dailyUnitRate,
    absenceDeduction,
    doubleShiftBonus,
    estimatedPay,
  }
}

export const EMPLOYMENT_TYPE_META: Record<
  EmploymentType,
  {
    code: EmploymentType
    label: string
    shortLabel: string
    description: string
    badgeClass: string
  }
> = {
  FULL_TIME: {
    code: 'FULL_TIME',
    label: 'Full-time (Reguler)',
    shortLabel: 'Reguler',
    description: 'Jadwal Senin–Minggu bebas · Jatah libur 1× per 2 minggu',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  STUDENT_EVENING: {
    code: 'STUDENT_EVENING',
    label: 'Kuliah (Utama Malam Sen–Kam)',
    shortLabel: 'Kuliah',
    description:
      'Utama shift Malam Senin–Kamis (tetap fleksibel diubah shift lain) · Libur 1× per 2 minggu',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  },
  PART_TIME_WEEKEND: {
    code: 'PART_TIME_WEEKEND',
    label: 'Part-time (Jum–Min / Sekolah)',
    shortLabel: 'Jum–Min',
    description:
      'Default masuk Jumat–Minggu & cover divisi saat Sen–Kam, namun tetap fleksibel dijadwalkan shift kapan saja',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
}

/** ISO dayOfWeek 1 (Mon) .. 4 (Thu) are routine OFF for PART_TIME_WEEKEND crew */
export function isWeekendPartTimeOffDay(dayOfWeek: number): boolean {
  return dayOfWeek >= 1 && dayOfWeek <= 4
}

/** ISO dayOfWeek 1 (Mon) .. 4 (Thu) are night-shift-only (MALAM) for STUDENT_EVENING (college) crew */
export function isStudentEveningNightOnlyDay(dayOfWeek: number): boolean {
  return dayOfWeek >= 1 && dayOfWeek <= 4
}

/** Returns ISO day of week (1=Mon..7=Sun) from YYYY-MM-DD */
export function getIsoDayOfWeekFromDateString(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number)
  return getIsoDayOfWeek(y, m, d)
}

export const DIVISION_META: Record<
  Division,
  {
    code: Division
    label: string
    short: string
    badgeClass: string
  }
> = {
  BAR: {
    code: 'BAR',
    label: 'Bar',
    short: 'BAR',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  DAPUR: {
    code: 'DAPUR',
    label: 'Dapur',
    short: 'DPR',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-300',
  },
  WAITERS: {
    code: 'WAITERS',
    label: 'Waiters',
    short: 'WTR',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  KASIR: {
    code: 'KASIR',
    label: 'Kasir',
    short: 'KSR',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-300',
  },
  MULTI: {
    code: 'MULTI',
    label: 'Multi',
    short: 'MLT',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
  },
}

const DIVISION_SORT_ORDER: Record<Division, number> = {
  BAR: 0,
  DAPUR: 1,
  WAITERS: 2,
  KASIR: 3,
  MULTI: 4,
}

export function sortEmployeesByDivision<
  T extends {
    primaryDivision: Division
    employmentType?: EmploymentType
    sortOrder?: number
    name: string
  },
>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => {
    const divDiff =
      (DIVISION_SORT_ORDER[a.primaryDivision] ?? 99) -
      (DIVISION_SORT_ORDER[b.primaryDivision] ?? 99)
    if (divDiff !== 0) return divDiff

    // Keep full-time & college crew on top, with same-division school cover crew right underneath
    const aPartTime = a.employmentType === 'PART_TIME_WEEKEND' ? 1 : 0
    const bPartTime = b.employmentType === 'PART_TIME_WEEKEND' ? 1 : 0
    if (aPartTime !== bPartTime) return aPartTime - bPartTime

    const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
    if (orderDiff !== 0) return orderDiff

    return a.name.localeCompare(b.name, 'id-ID')
  })
}

export const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const

export const SHORT_MONTH_NAMES_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const

export const DAY_OF_WEEK_LIST = [
  { dayOfWeek: 1, label: 'Senin', short: 'Sen' },
  { dayOfWeek: 2, label: 'Selasa', short: 'Sel' },
  { dayOfWeek: 3, label: 'Rabu', short: 'Rab' },
  { dayOfWeek: 4, label: 'Kamis', short: 'Kam' },
  { dayOfWeek: 5, label: 'Jumat', short: 'Jum' },
  { dayOfWeek: 6, label: 'Sabtu', short: 'Sab' },
  { dayOfWeek: 7, label: 'Minggu', short: 'Min' },
] as const

export function getTodayDateString(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date())
    const y = parts.find((p) => p.type === 'year')?.value
    const m = parts.find((p) => p.type === 'month')?.value
    const d = parts.find((p) => p.type === 'day')?.value
    if (y && m && d) return `${y}-${m}-${d}`
  } catch {
    // Fallback to local clock
  }
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function isPastDateString(
  dateStr: string,
  todayStr: string = getTodayDateString(),
): boolean {
  return dateStr < todayStr
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

export function formatDateString(
  year: number,
  month: number,
  day: number,
): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Returns ISO day of week: 1 = Mon .. 7 = Sun */
export function getIsoDayOfWeek(
  year: number,
  month: number,
  day: number,
): number {
  const jsDay = new Date(year, month - 1, day).getDay() // 0 = Sun .. 6 = Sat
  return jsDay === 0 ? 7 : jsDay
}

export function getShortDayNameId(
  year: number,
  month: number,
  day: number,
): string {
  const dow = getIsoDayOfWeek(year, month, day)
  return DAY_OF_WEEK_LIST[dow - 1]?.short ?? ''
}

export function isWeekendDay(
  year: number,
  month: number,
  day: number,
): boolean {
  const dow = getIsoDayOfWeek(year, month, day)
  return dow === 6 || dow === 7
}

export function getMonthDates(year: number, month: number) {
  const count = getDaysInMonth(year, month)
  const today = getTodayDateString()
  return Array.from({ length: count }, (_, idx) => {
    const day = idx + 1
    const dateStr = formatDateString(year, month, day)
    const dow = getIsoDayOfWeek(year, month, day)
    return {
      day,
      dateStr,
      dayOfWeek: dow,
      shortDay: DAY_OF_WEEK_LIST[dow - 1].short,
      isWeekend: dow === 6 || dow === 7,
      isToday: dateStr === today,
      isPast: dateStr < today,
    }
  })
}

export function getPreviousDateString(dateStr: string): string {
  return addDaysToDateString(dateStr, -1)
}

export function addDaysToDateString(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return formatDateString(
    dt.getUTCFullYear(),
    dt.getUTCMonth() + 1,
    dt.getUTCDate(),
  )
}

/** Returns YYYY-MM-DD for Monday of the ISO week (Mon..Sun) containing dateStr */
export function getMondayOfWeek(dateStr: string): string {
  const dow = getIsoDayOfWeekFromDateString(dateStr) // 1=Mon..7=Sun
  return addDaysToDateString(dateStr, -(dow - 1))
}

export interface WeekDateInfo {
  dateStr: string
  year: number
  month: number
  day: number
  dayOfWeek: number
  label: string
  shortDay: string
  shortDate: string
  isWeekend: boolean
  isToday: boolean
}

export function getWeekDates(mondayDateStr: string): WeekDateInfo[] {
  const normalizedMonday = getMondayOfWeek(mondayDateStr)
  const today = getTodayDateString()
  return Array.from({ length: 7 }, (_, idx) => {
    const dateStr = addDaysToDateString(normalizedMonday, idx)
    const [year, month, day] = dateStr.split('-').map(Number)
    const dow = idx + 1
    const dayInfo = DAY_OF_WEEK_LIST[idx]
    return {
      dateStr,
      year,
      month,
      day,
      dayOfWeek: dow,
      label: dayInfo.label,
      shortDay: dayInfo.short,
      shortDate: `${day} ${SHORT_MONTH_NAMES_ID[month - 1]}`,
      isWeekend: dow === 6 || dow === 7,
      isToday: dateStr === today,
    }
  })
}

export function formatWeekRangeId(startDate: string, endDate: string): string {
  const [sy, sm, sd] = startDate.split('-').map(Number)
  const [ey, em, ed] = endDate.split('-').map(Number)
  if (sy === ey && sm === em) {
    return `${sd}–${ed} ${MONTH_NAMES_ID[em - 1]} ${ey}`
  }
  if (sy === ey) {
    return `${sd} ${SHORT_MONTH_NAMES_ID[sm - 1]} – ${ed} ${MONTH_NAMES_ID[em - 1]} ${ey}`
  }
  return `${sd} ${SHORT_MONTH_NAMES_ID[sm - 1]} ${sy} – ${ed} ${SHORT_MONTH_NAMES_ID[em - 1]} ${ey}`
}

export interface WeekOfMonthInfo {
  weekNumber: number
  month: number
  monthName: string
  year: number
  label: string
  filenameBase: string
}

/**
 * Computes the sequential week-of-month label & filename for a Monday–Sunday week
 * using the majority-day (Thursday) rule so every month numbers cleanly starting at ke-1.
 * Example: 2026-12-07..2026-12-13 -> "warkop99-shift-minggu-ke2-desember-2026"
 */
export function getWeekOfMonthInfo(mondayDateStr: string): WeekOfMonthInfo {
  const normalizedMonday = getMondayOfWeek(mondayDateStr)
  const thursday = addDaysToDateString(normalizedMonday, 3)
  const [year, month, thursdayDay] = thursday.split('-').map(Number)
  const weekNumber = Math.floor((thursdayDay - 1) / 7) + 1
  const monthName = MONTH_NAMES_ID[month - 1]
  const monthSlug = monthName.toLowerCase()
  return {
    weekNumber,
    month,
    monthName,
    year,
    label: `Minggu ke-${weekNumber} ${monthName} ${year}`,
    filenameBase: `warkop99-shift-minggu-ke${weekNumber}-${monthSlug}-${year}`,
  }
}

export interface MonthWeekItem {
  mondayDate: string
  sundayDate: string
  weekInfo: WeekOfMonthInfo
  shortTitle: string
  shortRangeLabel: string
  rangeLabel: string
  isCurrentWeek: boolean
}

/**
 * Lists every Monday–Sunday week that overlaps with the given calendar month (year, month).
 */
export function getWeeksInMonth(year: number, month: number): MonthWeekItem[] {
  const daysCount = getDaysInMonth(year, month)
  const currentWeekMonday = getMondayOfWeek(getTodayDateString())
  const seen = new Set<string>()
  const result: MonthWeekItem[] = []

  for (let day = 1; day <= daysCount; day++) {
    const dateStr = formatDateString(year, month, day)
    const mondayDate = getMondayOfWeek(dateStr)
    if (seen.has(mondayDate)) continue
    seen.add(mondayDate)

    const sundayDate = addDaysToDateString(mondayDate, 6)
    const weekInfo = getWeekOfMonthInfo(mondayDate)
    const [, sm, sd] = mondayDate.split('-').map(Number)
    const [, em, ed] = sundayDate.split('-').map(Number)
    const shortRangeLabel =
      sm === em
        ? `${sd}–${ed} ${SHORT_MONTH_NAMES_ID[em - 1]}`
        : `${sd} ${SHORT_MONTH_NAMES_ID[sm - 1]}–${ed} ${SHORT_MONTH_NAMES_ID[em - 1]}`
    const shortTitle =
      weekInfo.month === month
        ? `Mg ${weekInfo.weekNumber}`
        : `Mg ${weekInfo.weekNumber} ${SHORT_MONTH_NAMES_ID[weekInfo.month - 1]}`

    result.push({
      mondayDate,
      sundayDate,
      weekInfo,
      shortTitle,
      shortRangeLabel,
      rangeLabel: formatWeekRangeId(mondayDate, sundayDate),
      isCurrentWeek: mondayDate === currentWeekMonday,
    })
  }

  return result
}

export function formatIndonesianDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dow = getIsoDayOfWeek(y, m, d)
  const dayLabel = DAY_OF_WEEK_LIST[dow - 1]?.label ?? ''
  const monthLabel = MONTH_NAMES_ID[m - 1] ?? ''
  return `${dayLabel}, ${d} ${monthLabel} ${y}`
}

export type BiweeklyPeriodId = 1 | 2

export interface BiweeklyPeriodInfo {
  period: BiweeklyPeriodId
  label: string
  shortLabel: string
  startDay: number
  endDay: number
  startDate: string
  endDate: string
}

/**
 * Splits each calendar month into two fixed biweekly periods:
 * - Period 1: day 1..14 (quota: 1 OFF)
 * - Period 2: day 15..end of month (quota: 1 OFF)
 */
export function getBiweeklyPeriodForDate(dateStr: string): BiweeklyPeriodInfo {
  const [year, month, day] = dateStr.split('-').map(Number)
  const daysInMonth = getDaysInMonth(year, month)

  if (day <= 14) {
    return {
      period: 1,
      label: 'Periode 1 (1–14)',
      shortLabel: 'P1 (1–14)',
      startDay: 1,
      endDay: 14,
      startDate: formatDateString(year, month, 1),
      endDate: formatDateString(year, month, 14),
    }
  }

  return {
    period: 2,
    label: `Periode 2 (15–${daysInMonth})`,
    shortLabel: `P2 (15–${daysInMonth})`,
    startDay: 15,
    endDay: daysInMonth,
    startDate: formatDateString(year, month, 15),
    endDate: formatDateString(year, month, daysInMonth),
  }
}

export interface EmployeePeriodOffStatus {
  period: BiweeklyPeriodId
  label: string
  shortLabel: string
  startDay: number
  endDay: number
  offDates: string[]
  filledDays: number
  totalDays: number
  missingOff: boolean
  exceededOff: boolean
}

export interface EmployeeMonthlyOffSummary {
  period1: EmployeePeriodOffStatus
  period2: EmployeePeriodOffStatus
  hasWarning: boolean
  warningMessages: string[]
}

/**
 * Evaluates an employee's biweekly OFF quota compliance for a given month:
 * - Period 1 (1..14): max 1 OFF; warns if all 14 days are filled with 0 OFF or >1 OFF
 * - Period 2 (15..end): max 1 OFF; warns if all days in period are filled with 0 OFF or >1 OFF
 */
export function evaluateEmployeeBiweeklyOff(
  year: number,
  month: number,
  getShift: (dateStr: string) => ShiftCode | undefined,
): EmployeeMonthlyOffSummary {
  const daysInMonth = getDaysInMonth(year, month)

  const buildPeriod = (
    period: BiweeklyPeriodId,
    startDay: number,
    endDay: number,
  ): EmployeePeriodOffStatus => {
    const offDates: string[] = []
    let filledDays = 0
    const totalDays = endDay - startDay + 1

    for (let day = startDay; day <= endDay; day++) {
      const dateStr = formatDateString(year, month, day)
      const code = getShift(dateStr)
      if (code) {
        filledDays++
        if (code === 'OFF') {
          offDates.push(dateStr)
        }
      }
    }

    return {
      period,
      label: `Periode ${period} (${startDay}–${endDay})`,
      shortLabel: `P${period} (${startDay}–${endDay})`,
      startDay,
      endDay,
      offDates,
      filledDays,
      totalDays,
      missingOff: filledDays === totalDays && offDates.length === 0,
      exceededOff: offDates.length > 1,
    }
  }

  const period1 = buildPeriod(1, 1, 14)
  const period2 = buildPeriod(2, 15, daysInMonth)

  const warningMessages: string[] = []
  for (const p of [period1, period2]) {
    if (p.missingOff) {
      warningMessages.push(`Belum ada hari OFF di ${p.label}`)
    }
    if (p.exceededOff) {
      warningMessages.push(
        `Melebihi jatah 1× OFF di ${p.label} (${p.offDates.length} hari)`,
      )
    }
  }

  return {
    period1,
    period2,
    hasWarning: warningMessages.length > 0,
    warningMessages,
  }
}

export interface StockComputedMetrics {
  closingFreezer: number
  theoreticalLeftover: number
  variance: number | null
}

export function computeStockMetrics(input: {
  openingFreezerQty: number
  restockQty: number
  cookedQty: number
  soldQty: number
  wasteQty: number
  actualLeftoverQty: number | null
}): StockComputedMetrics {
  const closingFreezer =
    input.openingFreezerQty + input.restockQty - input.cookedQty
  const theoreticalLeftover =
    input.cookedQty - input.soldQty - input.wasteQty
  const variance =
    input.actualLeftoverQty === null
      ? null
      : input.actualLeftoverQty - theoreticalLeftover

  return {
    closingFreezer,
    theoreticalLeftover,
    variance,
  }
}
