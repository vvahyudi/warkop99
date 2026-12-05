import { createServerFn } from '@tanstack/react-start'
import { and, asc, eq, gte, lte } from 'drizzle-orm'
import { db } from '@/db'
import {
  dailyStockLogs,
  employees,
  inventoryItems,
  shiftSchedules,
  type Division,
  type EmploymentType,
  type PayType,
  type ShiftCode,
} from '@/db/schema'
import {
  SHIFT_META,
  computeEmployeePayroll,
  computeStockMetrics,
  evaluateEmployeeBiweeklyOff,
  formatDateString,
  getDaysInMonth,
  getIsoDayOfWeek,
  getPreviousDateString,
  getShortDayNameId,
  getTodayDateString,
  isWorkShiftCode,
} from '@/lib/domain'
import { reportQuerySchema } from '@/lib/schemas'
import { requirePinAuth } from './auth-middleware'

export type ReportScope = 'realized' | 'full'

export interface EmployeeShiftReportRow {
  employeeId: string
  name: string
  primaryDivision: Division
  employmentType: EmploymentType
  payType: PayType
  shiftRate: number // Base monthly salary (MONTHLY) or per-shift rate (PER_SHIFT)
  expectedWorkDays: number
  dailyUnitRate: number
  absenceDeduction: number
  doubleShiftBonus: number
  pagi: number
  middle: number
  malam: number
  daysWorked: number
  doubleShiftDays: number
  totalShifts: number // daysWorked + doubleShiftDays
  workHours: number // pagi*9 + middle*8 + malam*8
  estimatedPay: number // Net pay (MONTHLY: base - deduction + bonus; PER_SHIFT: totalShifts * rate)
  off: number
  sakit: number
  izin: number
  attendanceRate: number | null // % of (daysWorked / (daysWorked + sakit + izin))
  coverCount: number
  offSummaryText: string
  p1OffMissing: boolean
  p2OffMissing: boolean
  hasOffWarning: boolean
  dailyCodes: Record<string, string> // e.g. 'P', 'ML', 'P+ML', 'OFF', 'SKT', 'IZN'
}

export interface ShiftExceptionLogRow {
  workDate: string
  employeeId: string
  employeeName: string
  primaryDivision: Division
  shiftCode: ShiftCode
  secondShiftCode: ShiftCode | null
  assignedDivision: Division | null
  notes: string | null
}

export interface EmptyShiftGap {
  workDate: string
  missingShifts: Array<'PAGI' | 'MIDDLE' | 'MALAM'>
}

export interface CoverageMetrics {
  scheduledDaysCount: number
  avgOnDuty: number
  avgWeekdayOnDuty: number
  avgWeekendOnDuty: number
  minOnDuty: number | null
  minOnDutyDate: string | null
  emptyShiftGaps: EmptyShiftGap[]
  emptyShiftSlots: number
}

export interface OffComplianceMetrics {
  eligibleCrewCount: number
  compliantCrewCount: number
  incompleteCrewCount: number
  p1MissingCount: number
  p2MissingCount: number
}

export interface StockReportRow {
  logDate: string
  shortDay: string
  openingFreezerQty: number
  restockQty: number
  cookedQty: number
  closingFreezer: number
  soldQty: number
  wasteQty: number
  theoreticalLeftover: number
  actualLeftoverQty: number | null
  variance: number | null
  notes: string | null
}

export const getMonthlyReport = createServerFn({ method: 'GET' })
  .middleware([requirePinAuth])
  .validator(reportQuerySchema)
  .handler(async ({ data }) => {
    const { year, month } = data
    const daysCount = getDaysInMonth(year, month)
    const startDate = formatDateString(year, month, 1)
    const endDate = formatDateString(year, month, daysCount)
    const todayStr = getTodayDateString()
    const yesterdayStr = getPreviousDateString(todayStr)

    const isCurrentMonth = startDate <= todayStr && todayStr <= endDate
    const isFutureMonth = startDate > todayStr

    // For current month in 'realized' mode: count up to YESTERDAY (< todayStr),
    // because Shift Malam runs 17:00-01:00 and today's shifts are not yet completed/locked.
    // On the 1st of the month (yesterday < startDate), realized has 0 completed days.
    const effectiveScope: ReportScope = isFutureMonth ? 'full' : data.scope
    let effectiveEndDate = endDate
    let effectiveDaysCount = daysCount

    if (effectiveScope === 'realized' && isCurrentMonth) {
      if (yesterdayStr < startDate) {
        effectiveEndDate = ''
        effectiveDaysCount = 0
      } else {
        effectiveEndDate = yesterdayStr
        effectiveDaysCount = Number(yesterdayStr.slice(8, 10))
      }
    }

    const [activeEmployees, fullMonthSchedules, items] = await Promise.all([
      db
        .select()
        .from(employees)
        .where(eq(employees.isActive, true))
        .orderBy(asc(employees.sortOrder), asc(employees.name)),
      db
        .select()
        .from(shiftSchedules)
        .where(
          and(
            gte(shiftSchedules.workDate, startDate),
            lte(shiftSchedules.workDate, endDate),
          ),
        )
        .orderBy(asc(shiftSchedules.workDate)),
      db
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.isActive, true))
        .orderBy(asc(inventoryItems.name)),
    ])

    const scopedSchedules =
      effectiveDaysCount === 0
        ? []
        : fullMonthSchedules.filter((s) => s.workDate <= effectiveEndDate)

    const empById = new Map(activeEmployees.map((e) => [e.id, e]))
    const fullByEmp = new Map<string, typeof fullMonthSchedules>()
    for (const s of fullMonthSchedules) {
      const list = fullByEmp.get(s.employeeId) ?? []
      list.push(s)
      fullByEmp.set(s.employeeId, list)
    }

    const scopedByEmp = new Map<string, typeof scopedSchedules>()
    for (const s of scopedSchedules) {
      const list = scopedByEmp.get(s.employeeId) ?? []
      list.push(s)
      scopedByEmp.set(s.employeeId, list)
    }

    const employeeRows: EmployeeShiftReportRow[] = []
    const shiftTotals = {
      pagi: 0,
      middle: 0,
      malam: 0,
      daysWorked: 0,
      doubleShiftDays: 0,
      totalShifts: 0,
      workHours: 0,
      totalPayroll: 0,
      crewWithRateCount: 0,
      off: 0,
      sakit: 0,
      izin: 0,
      affectedAbsenceCrew: 0,
      coverCount: 0,
      attendanceRate: null as number | null,
    }

    const offCompliance: OffComplianceMetrics = {
      eligibleCrewCount: 0,
      compliantCrewCount: 0,
      incompleteCrewCount: 0,
      p1MissingCount: 0,
      p2MissingCount: 0,
    }

    for (const emp of activeEmployees) {
      const empScoped = scopedByEmp.get(emp.id) ?? []
      const empFull = fullByEmp.get(emp.id) ?? []
      const fullDailyCodes: Record<string, ShiftCode> = {}
      for (const s of empFull) {
        fullDailyCodes[s.workDate] = s.shiftCode
      }

      const scopedDailyLabels: Record<string, string> = {}
      let pagi = 0
      let middle = 0
      let malam = 0
      let daysWorked = 0
      let doubleShiftDays = 0
      let off = 0
      let sakit = 0
      let izin = 0
      let coverCount = 0

      for (const s of empScoped) {
        const hasSecond =
          isWorkShiftCode(s.shiftCode) &&
          isWorkShiftCode(s.secondShiftCode) &&
          s.secondShiftCode !== s.shiftCode

        scopedDailyLabels[s.workDate] = hasSecond && s.secondShiftCode
          ? `${SHIFT_META[s.shiftCode].short}+${SHIFT_META[s.secondShiftCode].short}`
          : SHIFT_META[s.shiftCode].short

        if (isWorkShiftCode(s.shiftCode)) {
          daysWorked++
          if (s.shiftCode === 'PAGI') pagi++
          else if (s.shiftCode === 'MIDDLE') middle++
          else if (s.shiftCode === 'MALAM') malam++

          if (hasSecond && s.secondShiftCode) {
            doubleShiftDays++
            if (s.secondShiftCode === 'PAGI') pagi++
            else if (s.secondShiftCode === 'MIDDLE') middle++
            else if (s.secondShiftCode === 'MALAM') malam++
          }
        } else if (s.shiftCode === 'OFF') {
          off++
        } else if (s.shiftCode === 'SAKIT') {
          sakit++
        } else if (s.shiftCode === 'IZIN') {
          izin++
        }

        if (s.assignedDivision && s.assignedDivision !== emp.primaryDivision) {
          coverCount++
        }
      }

      const totalShifts = pagi + middle + malam
      const workHours =
        pagi * SHIFT_META.PAGI.durationHours +
        middle * SHIFT_META.MIDDLE.durationHours +
        malam * SHIFT_META.MALAM.durationHours
      const shiftRate = emp.shiftRate ?? 0
      const payroll = computeEmployeePayroll({
        payType: emp.payType,
        baseAmount: shiftRate,
        employmentType: emp.employmentType,
        year,
        month,
        totalShifts,
        doubleShiftDays,
        sakit,
        izin,
      })

      const attendanceDenom = daysWorked + sakit + izin
      const attendanceRate =
        attendanceDenom > 0
          ? Math.round((daysWorked / attendanceDenom) * 1000) / 10
          : null

      // Biweekly OFF compliance evaluated on full month for FULL_TIME & STUDENT_EVENING
      let offSummaryText = 'Jum–Min + Cover Divisi'
      let p1OffMissing = false
      let p2OffMissing = false
      let hasOffWarning = false

      if (emp.employmentType !== 'PART_TIME_WEEKEND') {
        offCompliance.eligibleCrewCount++
        const evalResult = evaluateEmployeeBiweeklyOff(
          year,
          month,
          (d) => fullDailyCodes[d],
        )
        p1OffMissing = evalResult.period1.offDates.length === 0
        p2OffMissing = evalResult.period2.offDates.length === 0
        hasOffWarning = p1OffMissing || p2OffMissing || evalResult.hasWarning

        if (p1OffMissing) offCompliance.p1MissingCount++
        if (p2OffMissing) offCompliance.p2MissingCount++
        if (!p1OffMissing && !p2OffMissing && !evalResult.hasWarning) {
          offCompliance.compliantCrewCount++
        } else {
          offCompliance.incompleteCrewCount++
        }

        const fmtP = (label: string, dates: string[]) => {
          if (dates.length === 0) return `${label}: Belum`
          return `${label}: tgl ${dates.map((d) => Number(d.slice(8, 10))).join(',')}`
        }
        offSummaryText = `${fmtP('P1', evalResult.period1.offDates)} | ${fmtP('P2', evalResult.period2.offDates)}`
      }

      if (sakit + izin > 0) {
        shiftTotals.affectedAbsenceCrew++
      }
      if (shiftRate > 0) {
        shiftTotals.crewWithRateCount++
      }

      employeeRows.push({
        employeeId: emp.id,
        name: emp.name,
        primaryDivision: emp.primaryDivision,
        employmentType: emp.employmentType,
        payType: emp.payType,
        shiftRate,
        expectedWorkDays: payroll.expectedWorkDays,
        dailyUnitRate: payroll.dailyUnitRate,
        absenceDeduction: payroll.absenceDeduction,
        doubleShiftBonus: payroll.doubleShiftBonus,
        pagi,
        middle,
        malam,
        daysWorked,
        doubleShiftDays,
        totalShifts,
        workHours,
        estimatedPay: payroll.estimatedPay,
        off,
        sakit,
        izin,
        attendanceRate,
        coverCount,
        offSummaryText,
        p1OffMissing,
        p2OffMissing,
        hasOffWarning,
        dailyCodes: scopedDailyLabels,
      })

      shiftTotals.pagi += pagi
      shiftTotals.middle += middle
      shiftTotals.malam += malam
      shiftTotals.daysWorked += daysWorked
      shiftTotals.doubleShiftDays += doubleShiftDays
      shiftTotals.totalShifts += totalShifts
      shiftTotals.workHours += workHours
      shiftTotals.totalPayroll += payroll.estimatedPay
      shiftTotals.off += off
      shiftTotals.sakit += sakit
      shiftTotals.izin += izin
      shiftTotals.coverCount += coverCount
    }

    const totalAttendanceDenom =
      shiftTotals.daysWorked + shiftTotals.sakit + shiftTotals.izin
    shiftTotals.attendanceRate =
      totalAttendanceDenom > 0
        ? Math.round((shiftTotals.daysWorked / totalAttendanceDenom) * 1000) /
          10
        : null

    // Outlet Daily Coverage Analysis (Mon-Thu vs Fri-Sun, minimum unique crew, empty shift slots)
    const dayCounts = new Map<
      string,
      { pagi: number; middle: number; malam: number; uniqueCrew: number }
    >()
    for (const s of scopedSchedules) {
      if (!empById.has(s.employeeId)) continue
      const entry = dayCounts.get(s.workDate) ?? {
        pagi: 0,
        middle: 0,
        malam: 0,
        uniqueCrew: 0,
      }
      if (isWorkShiftCode(s.shiftCode)) {
        entry.uniqueCrew++
        if (s.shiftCode === 'PAGI') entry.pagi++
        else if (s.shiftCode === 'MIDDLE') entry.middle++
        else if (s.shiftCode === 'MALAM') entry.malam++

        if (
          isWorkShiftCode(s.secondShiftCode) &&
          s.secondShiftCode !== s.shiftCode
        ) {
          if (s.secondShiftCode === 'PAGI') entry.pagi++
          else if (s.secondShiftCode === 'MIDDLE') entry.middle++
          else if (s.secondShiftCode === 'MALAM') entry.malam++
        }
      }
      dayCounts.set(s.workDate, entry)
    }

    let scheduledDaysCount = 0
    let sumOnDuty = 0
    let weekdayDays = 0
    let weekdaySum = 0
    let weekendDays = 0
    let weekendSum = 0
    let minOnDuty: number | null = null
    let minOnDutyDate: string | null = null
    const emptyShiftGaps: EmptyShiftGap[] = []
    let emptyShiftSlots = 0

    for (let day = 1; day <= effectiveDaysCount; day++) {
      const workDate = formatDateString(year, month, day)
      const entry = dayCounts.get(workDate)
      if (!entry || entry.uniqueCrew === 0) continue

      scheduledDaysCount++
      sumOnDuty += entry.uniqueCrew

      const dow = getIsoDayOfWeek(year, month, day)
      if (dow <= 4) {
        weekdayDays++
        weekdaySum += entry.uniqueCrew
      } else {
        weekendDays++
        weekendSum += entry.uniqueCrew
      }

      if (minOnDuty === null || entry.uniqueCrew < minOnDuty) {
        minOnDuty = entry.uniqueCrew
        minOnDutyDate = workDate
      }

      const missingShifts: Array<'PAGI' | 'MIDDLE' | 'MALAM'> = []
      if (entry.pagi === 0) missingShifts.push('PAGI')
      if (entry.middle === 0) missingShifts.push('MIDDLE')
      if (entry.malam === 0) missingShifts.push('MALAM')
      if (missingShifts.length > 0) {
        emptyShiftGaps.push({ workDate, missingShifts })
        emptyShiftSlots += missingShifts.length
      }
    }

    const round1 = (n: number) => Math.round(n * 10) / 10
    const coverage: CoverageMetrics = {
      scheduledDaysCount,
      avgOnDuty:
        scheduledDaysCount > 0 ? round1(sumOnDuty / scheduledDaysCount) : 0,
      avgWeekdayOnDuty:
        weekdayDays > 0 ? round1(weekdaySum / weekdayDays) : 0,
      avgWeekendOnDuty:
        weekendDays > 0 ? round1(weekendSum / weekendDays) : 0,
      minOnDuty,
      minOnDutyDate,
      emptyShiftGaps,
      emptyShiftSlots,
    }

    // Notable logs in effective range (Sakit, Izin, Double Shift, Cover, Notes)
    const exceptionLogs: ShiftExceptionLogRow[] = []
    for (const s of scopedSchedules) {
      const emp = empById.get(s.employeeId)
      if (!emp) continue
      const isDouble =
        isWorkShiftCode(s.shiftCode) &&
        isWorkShiftCode(s.secondShiftCode) &&
        s.secondShiftCode !== s.shiftCode
      const isNotable =
        s.shiftCode === 'SAKIT' ||
        s.shiftCode === 'IZIN' ||
        isDouble ||
        Boolean(s.assignedDivision) ||
        Boolean(s.notes?.trim())
      if (!isNotable) continue
      exceptionLogs.push({
        workDate: s.workDate,
        employeeId: emp.id,
        employeeName: emp.name,
        primaryDivision: emp.primaryDivision,
        shiftCode: s.shiftCode,
        secondShiftCode: isDouble ? s.secondShiftCode : null,
        assignedDivision: s.assignedDivision,
        notes: s.notes,
      })
    }

    // Stock Report
    const selectedItem =
      (data.itemId ? items.find((i) => i.id === data.itemId) : undefined) ??
      items.find((i) => i.name.toLowerCase() === 'ayam') ??
      items[0] ??
      null

    let stockRows: StockReportRow[] = []
    const stockTotals = {
      daysLogged: 0,
      totalRestock: 0,
      totalCooked: 0,
      totalSold: 0,
      totalWaste: 0,
      totalVariance: 0,
      varianceCount: 0,
    }

    if (selectedItem && effectiveDaysCount > 0) {
      const logs = await db
        .select()
        .from(dailyStockLogs)
        .where(
          and(
            eq(dailyStockLogs.itemId, selectedItem.id),
            gte(dailyStockLogs.logDate, startDate),
            lte(dailyStockLogs.logDate, effectiveEndDate),
          ),
        )
        .orderBy(asc(dailyStockLogs.logDate))

      stockRows = logs.map((log) => {
        const metrics = computeStockMetrics(log)
        const [y, m, d] = log.logDate.split('-').map(Number)
        stockTotals.daysLogged++
        stockTotals.totalRestock += log.restockQty
        stockTotals.totalCooked += log.cookedQty
        stockTotals.totalSold += log.soldQty
        stockTotals.totalWaste += log.wasteQty
        if (metrics.variance !== null) {
          stockTotals.totalVariance += metrics.variance
          stockTotals.varianceCount++
        }
        return {
          logDate: log.logDate,
          shortDay: getShortDayNameId(y, m, d),
          openingFreezerQty: log.openingFreezerQty,
          restockQty: log.restockQty,
          cookedQty: log.cookedQty,
          closingFreezer: metrics.closingFreezer,
          soldQty: log.soldQty,
          wasteQty: log.wasteQty,
          theoreticalLeftover: metrics.theoreticalLeftover,
          actualLeftoverQty: log.actualLeftoverQty,
          variance: metrics.variance,
          notes: log.notes,
        }
      })
    }

    return {
      year,
      month,
      daysCount,
      effectiveDaysCount,
      startDate,
      endDate,
      effectiveEndDate,
      todayStr,
      yesterdayStr,
      isCurrentMonth,
      isFutureMonth,
      effectiveScope,
      employeeRows,
      shiftTotals,
      offCompliance,
      coverage,
      exceptionLogs,
      items,
      selectedItem,
      stockRows,
      stockTotals,
    }
  })
