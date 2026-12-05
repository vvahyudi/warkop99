import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, gte, lte } from 'drizzle-orm'
import { db } from '@/db'
import {
  dailyStockLogs,
  employees,
  inventoryItems,
  shiftSchedules,
  shiftTypes,
  type Division,
  type ShiftCode,
} from '@/db/schema'
import {
  computeStockMetrics,
  formatDateString,
  getTodayDateString,
} from '@/lib/domain'
import { dashboardQuerySchema } from '@/lib/schemas'
import { requirePinAuth } from './auth-middleware'

function getDateOffset(dateStr: string, offsetDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(y, m - 1, d + offsetDays)
  return formatDateString(dt.getFullYear(), dt.getMonth() + 1, dt.getDate())
}

export interface ShiftBoardMember {
  employeeId: string
  name: string
  primaryDivision: Division
  assignedDivision: Division | null
  shiftCode: ShiftCode
  isDoubleShift?: boolean
  partnerShiftCode?: ShiftCode | null
  notes: string | null
}

export const getDashboardSummary = createServerFn({ method: 'GET' })
  .middleware([requirePinAuth])
  .validator(dashboardQuerySchema.optional())
  .handler(async ({ data }) => {
    const targetDate = data?.date ?? getTodayDateString()
    const sevenDaysStart = getDateOffset(targetDate, -6)

    const [allShiftTypes, activeEmployees, todaySchedules, items] =
      await Promise.all([
        db.select().from(shiftTypes),
        db
          .select()
          .from(employees)
          .where(eq(employees.isActive, true))
          .orderBy(asc(employees.sortOrder), asc(employees.name)),
        db
          .select()
          .from(shiftSchedules)
          .where(eq(shiftSchedules.workDate, targetDate)),
        db
          .select()
          .from(inventoryItems)
          .where(eq(inventoryItems.isActive, true))
          .orderBy(asc(inventoryItems.name)),
      ])

    const scheduleByEmployee = new Map(
      todaySchedules.map((s) => [s.employeeId, s]),
    )

    const grouped: Record<ShiftCode, ShiftBoardMember[]> = {
      PAGI: [],
      MIDDLE: [],
      MALAM: [],
      OFF: [],
      SAKIT: [],
      IZIN: [],
    }
    const unassigned: Array<{
      employeeId: string
      name: string
      primaryDivision: Division
    }> = []

    for (const emp of activeEmployees) {
      const sched = scheduleByEmployee.get(emp.id)
      if (!sched) {
        unassigned.push({
          employeeId: emp.id,
          name: emp.name,
          primaryDivision: emp.primaryDivision,
        })
        continue
      }
      const hasSecond =
        Boolean(sched.secondShiftCode) &&
        sched.secondShiftCode !== sched.shiftCode
      grouped[sched.shiftCode].push({
        employeeId: emp.id,
        name: emp.name,
        primaryDivision: emp.primaryDivision,
        assignedDivision: sched.assignedDivision,
        shiftCode: sched.shiftCode,
        isDoubleShift: hasSecond,
        partnerShiftCode: hasSecond ? sched.secondShiftCode : null,
        notes: sched.notes,
      })
      if (hasSecond && sched.secondShiftCode) {
        grouped[sched.secondShiftCode].push({
          employeeId: emp.id,
          name: emp.name,
          primaryDivision: emp.primaryDivision,
          assignedDivision: sched.assignedDivision,
          shiftCode: sched.secondShiftCode,
          isDoubleShift: true,
          partnerShiftCode: sched.shiftCode,
          notes: sched.notes,
        })
      }
    }

    const selectedItem =
      (data?.itemId ? items.find((i) => i.id === data.itemId) : undefined) ??
      items.find((i) => i.name.toLowerCase() === 'ayam') ??
      items[0] ??
      null

    let todayStockLog = null
    let todayMetrics = null
    let chartSeries: Array<{
      date: string
      cookedQty: number
      soldQty: number
      wasteQty: number
    }> = []
    let latestRecordedDate: string | null = null

    if (selectedItem) {
      const [rangeLogs, latestRows] = await Promise.all([
        db
          .select()
          .from(dailyStockLogs)
          .where(
            and(
              eq(dailyStockLogs.itemId, selectedItem.id),
              gte(dailyStockLogs.logDate, sevenDaysStart),
              lte(dailyStockLogs.logDate, targetDate),
            ),
          )
          .orderBy(asc(dailyStockLogs.logDate)),
        db
          .select({ logDate: dailyStockLogs.logDate })
          .from(dailyStockLogs)
          .where(eq(dailyStockLogs.itemId, selectedItem.id))
          .orderBy(desc(dailyStockLogs.logDate))
          .limit(1),
      ])

      latestRecordedDate = latestRows[0]?.logDate ?? null

      const logByDate = new Map(rangeLogs.map((l) => [l.logDate, l]))
      todayStockLog = logByDate.get(targetDate) ?? null
      if (todayStockLog) {
        todayMetrics = computeStockMetrics(todayStockLog)
      }

      chartSeries = Array.from({ length: 7 }, (_, i) => {
        const d = getDateOffset(sevenDaysStart, i)
        const log = logByDate.get(d)
        return {
          date: d,
          cookedQty: log?.cookedQty ?? 0,
          soldQty: log?.soldQty ?? 0,
          wasteQty: log?.wasteQty ?? 0,
        }
      })
    }

    return {
      date: targetDate,
      shiftTypes: allShiftTypes,
      totalActiveEmployees: activeEmployees.length,
      shiftBoard: grouped,
      unassignedEmployees: unassigned,
      items,
      selectedItem,
      todayStockLog,
      todayMetrics,
      chartSeries,
      latestRecordedDate,
    }
  })
