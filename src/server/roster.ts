import { createServerFn } from '@tanstack/react-start'
import { and, asc, eq, gte, inArray, lte, ne, notInArray, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  employees,
  shiftSchedules,
  shiftTypes,
  weeklyShiftTemplates,
  type ShiftCode,
} from '@/db/schema'
import {
  ABSENCE_SHIFT_CODES,
  MONTH_NAMES_ID,
  NON_WORK_SHIFT_CODES,
  SHIFT_META,
  addDaysToDateString,
  formatDateString,
  formatIndonesianDate,
  formatWeekRangeId,
  getBiweeklyPeriodForDate,
  getDaysInMonth,
  getIsoDayOfWeek,
  getIsoDayOfWeekFromDateString,
  getMondayOfWeek,
  getTodayDateString,
  getWeekDates,
  isCoreShiftCode,
  isNonWorkShiftCode,
  isPastDateString,
  isStudentEveningNightOnlyDay,
  isWeekendPartTimeOffDay,
  isWorkShiftCode,
  sortEmployeesByDivision,
  type CoreShiftCode,
  type WorkShiftCode,
} from '@/lib/domain'
import {
  generateMonthFromTemplateSchema,
  monthQuerySchema,
  upsertShiftScheduleSchema,
  upsertWeeklyTemplateSchema,
  weekQuerySchema,
} from '@/lib/schemas'
import { requirePinAuth } from './auth-middleware'

export const getRosterMonth = createServerFn({ method: 'GET' })
  .middleware([requirePinAuth])
  .validator(monthQuerySchema)
  .handler(async ({ data }) => {
    const { year, month } = data
    const daysCount = getDaysInMonth(year, month)
    const startDate = formatDateString(year, month, 1)
    const endDate = formatDateString(year, month, daysCount)

    const [allShiftTypes, activeEmployees, schedules, templates] =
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
          .where(
            and(
              gte(shiftSchedules.workDate, startDate),
              lte(shiftSchedules.workDate, endDate),
            ),
          ),
        db.select().from(weeklyShiftTemplates),
      ])

    return {
      year,
      month,
      startDate,
      endDate,
      shiftTypes: allShiftTypes,
      employees: sortEmployeesByDivision(activeEmployees),
      schedules,
      templates,
    }
  })

export const getRosterWeek = createServerFn({ method: 'GET' })
  .middleware([requirePinAuth])
  .validator(weekQuerySchema)
  .handler(async ({ data }) => {
    const startDate = getMondayOfWeek(data.startDate)
    const endDate = addDaysToDateString(startDate, 6)

    const [activeEmployees, schedules] = await Promise.all([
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
        ),
    ])

    return {
      startDate,
      endDate,
      employees: sortEmployeesByDivision(activeEmployees),
      schedules,
    }
  })

export interface AutoCoverResult {
  action: 'assigned' | 'updated' | 'reverted'
  coverEmployeeId: string
  coverEmployeeName: string
  shiftCode: ShiftCode
  forEmployeeName: string
  reasonLabel?: string
}

function makeAutoCoverNote(empName: string, statusCode: ShiftCode): string {
  return `Cover ${empName} (${SHIFT_META[statusCode].label})`
}

function isAutoCoverNoteFor(
  notes: string | null | undefined,
  empName: string,
): boolean {
  return Boolean(notes?.startsWith(`Cover ${empName} (`))
}

export const upsertShiftSchedule = createServerFn({ method: 'POST' })
  .middleware([requirePinAuth])
  .validator(upsertShiftScheduleSchema)
  .handler(async ({ data }) => {
    // Hard validation 0: past dates are locked unless explicitly unlocked for correction
    if (isPastDateString(data.workDate) && !data.allowPastEdit) {
      throw new Error(
        `Jadwal tanggal ${formatIndonesianDate(data.workDate)} sudah lewat dan terkunci. Buka kunci tanggal lampau terlebih dahulu jika ingin melakukan koreksi.`,
      )
    }

    const [[emp], [existingSchedule]] = await Promise.all([
      db
        .select({
          id: employees.id,
          name: employees.name,
          primaryDivision: employees.primaryDivision,
          employmentType: employees.employmentType,
        })
        .from(employees)
        .where(eq(employees.id, data.employeeId))
        .limit(1),
      db
        .select({
          shiftCode: shiftSchedules.shiftCode,
        })
        .from(shiftSchedules)
        .where(
          and(
            eq(shiftSchedules.employeeId, data.employeeId),
            eq(shiftSchedules.workDate, data.workDate),
          ),
        )
        .limit(1),
    ])

    const dow = getIsoDayOfWeekFromDateString(data.workDate)

    // Hard validation 1: secondShiftCode (Double Shift) validation
    const nonWorkShift = isNonWorkShiftCode(data.shiftCode)
    if (!nonWorkShift && data.secondShiftCode) {
      if (data.secondShiftCode === data.shiftCode) {
        throw new Error(
          'Shift ke-2 (Double Shift) harus berbeda dengan shift utama.',
        )
      }
    }

    // Hard validation 2: max 1 OFF per biweekly period (days 1-14, or 15-end of month)
    // Applies to FULL_TIME and STUDENT_EVENING; PART_TIME_WEEKEND (school) crew are exempt.
    if (data.shiftCode === 'OFF' && emp?.employmentType !== 'PART_TIME_WEEKEND') {
      const period = getBiweeklyPeriodForDate(data.workDate)
      const [existingOff] = await db
        .select({ workDate: shiftSchedules.workDate })
        .from(shiftSchedules)
        .where(
          and(
            eq(shiftSchedules.employeeId, data.employeeId),
            eq(shiftSchedules.shiftCode, 'OFF'),
            gte(shiftSchedules.workDate, period.startDate),
            lte(shiftSchedules.workDate, period.endDate),
            ne(shiftSchedules.workDate, data.workDate),
          ),
        )
        .limit(1)

      if (existingOff) {
        throw new Error(
          `Jatah libur ${period.label} sudah dipakai pada ${formatIndonesianDate(existingOff.workDate)}. Ubah hari libur tersebut terlebih dahulu jika ingin memindahkan.`,
        )
      }
    }

    const updateSet: {
      shiftCode: ShiftCode
      secondShiftCode?: ShiftCode | null
      assignedDivision?: typeof data.assignedDivision
      notes?: typeof data.notes
    } = {
      shiftCode: data.shiftCode,
    }

    if (nonWorkShift) {
      updateSet.assignedDivision = null
      updateSet.secondShiftCode = null
    } else {
      if (data.assignedDivision !== undefined) {
        updateSet.assignedDivision = data.assignedDivision
      }
      if (data.secondShiftCode !== undefined) {
        updateSet.secondShiftCode = data.secondShiftCode
      }
    }
    if (data.notes !== undefined) {
      updateSet.notes = data.notes
    }

    const [saved] = await db
      .insert(shiftSchedules)
      .values({
        employeeId: data.employeeId,
        workDate: data.workDate,
        shiftCode: data.shiftCode,
        secondShiftCode: nonWorkShift ? null : (data.secondShiftCode ?? null),
        assignedDivision: nonWorkShift ? null : (data.assignedDivision ?? null),
        notes: data.notes ?? null,
      })
      .onConflictDoUpdate({
        target: [shiftSchedules.employeeId, shiftSchedules.workDate],
        set: updateSet,
      })
      .returning()

    // Auto-cover / auto-revert for PART_TIME_WEEKEND (school) crew in the same division
    let autoCover: AutoCoverResult | null = null

    if (emp && emp.employmentType !== 'PART_TIME_WEEKEND') {
      const schoolCandidates = await db
        .select({
          id: employees.id,
          name: employees.name,
        })
        .from(employees)
        .where(
          and(
            eq(employees.isActive, true),
            eq(employees.employmentType, 'PART_TIME_WEEKEND'),
            eq(employees.primaryDivision, emp.primaryDivision),
          ),
        )
        .orderBy(asc(employees.sortOrder), asc(employees.name))

      if (schoolCandidates.length > 0) {
        const candidateIds = schoolCandidates.map((c) => c.id)
        const candidateSchedules = await db
          .select()
          .from(shiftSchedules)
          .where(
            and(
              inArray(shiftSchedules.employeeId, candidateIds),
              eq(shiftSchedules.workDate, data.workDate),
            ),
          )
        const schedByCandidate = new Map(
          candidateSchedules.map((s) => [s.employeeId, s]),
        )

        if (nonWorkShift) {
          // Regular/college employee set to OFF, SAKIT, or IZIN -> auto-assign available school crew in same division
          const alreadyCoveringThis = schoolCandidates.find((c) =>
            isAutoCoverNoteFor(schedByCandidate.get(c.id)?.notes, emp.name),
          )
          const noteText = makeAutoCoverNote(emp.name, data.shiftCode)

          if (alreadyCoveringThis) {
            const existingCover = schedByCandidate.get(alreadyCoveringThis.id)
            if (existingCover && existingCover.notes !== noteText) {
              await db
                .update(shiftSchedules)
                .set({ notes: noteText })
                .where(eq(shiftSchedules.id, existingCover.id))
              autoCover = {
                action: 'updated',
                coverEmployeeId: alreadyCoveringThis.id,
                coverEmployeeName: alreadyCoveringThis.name,
                shiftCode: existingCover.shiftCode,
                forEmployeeName: emp.name,
                reasonLabel: SHIFT_META[data.shiftCode].label,
              }
            }
          } else {
            // Pick first school crew who is currently OFF or unscheduled on this date
            const available = schoolCandidates.find((c) => {
              const s = schedByCandidate.get(c.id)
              return !s || s.shiftCode === 'OFF'
            })

            if (available) {
              let coverShift: WorkShiftCode = 'MALAM'
              if (
                existingSchedule?.shiftCode &&
                isWorkShiftCode(existingSchedule.shiftCode)
              ) {
                coverShift = existingSchedule.shiftCode
              } else {
                const [tpl] = await db
                  .select({ shiftCode: weeklyShiftTemplates.shiftCode })
                  .from(weeklyShiftTemplates)
                  .where(
                    and(
                      eq(weeklyShiftTemplates.employeeId, emp.id),
                      eq(weeklyShiftTemplates.dayOfWeek, dow),
                    ),
                  )
                  .limit(1)
                if (tpl && isWorkShiftCode(tpl.shiftCode)) {
                  coverShift = tpl.shiftCode
                }
              }

              await db
                .insert(shiftSchedules)
                .values({
                  employeeId: available.id,
                  workDate: data.workDate,
                  shiftCode: coverShift,
                  secondShiftCode: null,
                  assignedDivision: null,
                  notes: noteText,
                })
                .onConflictDoUpdate({
                  target: [shiftSchedules.employeeId, shiftSchedules.workDate],
                  set: {
                    shiftCode: coverShift,
                    secondShiftCode: null,
                    assignedDivision: null,
                    notes: noteText,
                  },
                })

              autoCover = {
                action: 'assigned',
                coverEmployeeId: available.id,
                coverEmployeeName: available.name,
                shiftCode: coverShift,
                forEmployeeName: emp.name,
                reasonLabel: SHIFT_META[data.shiftCode].label,
              }
            }
          }
        } else {
          // Regular/college employee changed back to a work shift -> revert auto-assigned school cover if no other absence
          const coveredCandidate = schoolCandidates.find((c) =>
            isAutoCoverNoteFor(schedByCandidate.get(c.id)?.notes, emp.name),
          )
          if (coveredCandidate) {
            const coveredSched = schedByCandidate.get(coveredCandidate.id)
            if (coveredSched) {
              // Check if another non-school crew in the same division is still OFF/SAKIT/IZIN on this date
              const otherAbsentRows = await db
                .select({
                  employeeId: employees.id,
                  name: employees.name,
                  shiftCode: shiftSchedules.shiftCode,
                })
                .from(shiftSchedules)
                .innerJoin(
                  employees,
                  eq(shiftSchedules.employeeId, employees.id),
                )
                .where(
                  and(
                    eq(shiftSchedules.workDate, data.workDate),
                    eq(employees.isActive, true),
                    eq(employees.primaryDivision, emp.primaryDivision),
                    ne(employees.employmentType, 'PART_TIME_WEEKEND'),
                    ne(employees.id, emp.id),
                    inArray(shiftSchedules.shiftCode, [...NON_WORK_SHIFT_CODES]),
                  ),
                )

              const otherUncovered = otherAbsentRows.find(
                (absent) =>
                  !schoolCandidates.some(
                    (c) =>
                      c.id !== coveredCandidate.id &&
                      isAutoCoverNoteFor(
                        schedByCandidate.get(c.id)?.notes,
                        absent.name,
                      ),
                  ),
              )

              if (otherUncovered) {
                const nextNote = makeAutoCoverNote(
                  otherUncovered.name,
                  otherUncovered.shiftCode,
                )
                await db
                  .update(shiftSchedules)
                  .set({ notes: nextNote })
                  .where(eq(shiftSchedules.id, coveredSched.id))
                autoCover = {
                  action: 'updated',
                  coverEmployeeId: coveredCandidate.id,
                  coverEmployeeName: coveredCandidate.name,
                  shiftCode: coveredSched.shiftCode,
                  forEmployeeName: otherUncovered.name,
                  reasonLabel: SHIFT_META[otherUncovered.shiftCode].label,
                }
              } else {
                // Restore school crew to their configured weekly template for this day,
                // falling back to OFF on Mon-Thu or keeping current shift on Fri-Sun.
                const [schoolTpl] = await db
                  .select({ shiftCode: weeklyShiftTemplates.shiftCode })
                  .from(weeklyShiftTemplates)
                  .where(
                    and(
                      eq(weeklyShiftTemplates.employeeId, coveredCandidate.id),
                      eq(weeklyShiftTemplates.dayOfWeek, dow),
                    ),
                  )
                  .limit(1)

                const restoredShift: ShiftCode =
                  schoolTpl && isWorkShiftCode(schoolTpl.shiftCode)
                    ? schoolTpl.shiftCode
                    : schoolTpl?.shiftCode === 'OFF' ||
                        isWeekendPartTimeOffDay(dow)
                      ? 'OFF'
                      : coveredSched.shiftCode

                await db
                  .update(shiftSchedules)
                  .set({
                    shiftCode: restoredShift,
                    secondShiftCode:
                      restoredShift === 'OFF'
                        ? null
                        : coveredSched.secondShiftCode,
                    assignedDivision:
                      restoredShift === 'OFF'
                        ? null
                        : coveredSched.assignedDivision,
                    notes: null,
                  })
                  .where(eq(shiftSchedules.id, coveredSched.id))
                autoCover = {
                  action: 'reverted',
                  coverEmployeeId: coveredCandidate.id,
                  coverEmployeeName: coveredCandidate.name,
                  shiftCode: restoredShift,
                  forEmployeeName: emp.name,
                }
              }
            }
          }
        }
      }
    }

    return {
      ...saved,
      autoCover,
    }
  })

export const upsertWeeklyTemplate = createServerFn({ method: 'POST' })
  .middleware([requirePinAuth])
  .validator(upsertWeeklyTemplateSchema)
  .handler(async ({ data }) => {
    const [saved] = await db
      .insert(weeklyShiftTemplates)
      .values({
        employeeId: data.employeeId,
        dayOfWeek: data.dayOfWeek,
        shiftCode: data.shiftCode,
      })
      .onConflictDoUpdate({
        target: [
          weeklyShiftTemplates.employeeId,
          weeklyShiftTemplates.dayOfWeek,
        ],
        set: { shiftCode: data.shiftCode },
      })
      .returning()

    return saved
  })

export const generateMonthFromTemplate = createServerFn({ method: 'POST' })
  .middleware([requirePinAuth])
  .validator(generateMonthFromTemplateSchema)
  .handler(async ({ data }) => {
    const {
      year,
      month,
      weekStartDate,
      weekStartDates,
      overwriteExisting,
      allowPastEdit,
    } = data
    const todayStr = getTodayDateString()

    // Support applying template to 1+ Mon-Sun weeks (even across months) or a full calendar month
    let targetDates: Array<{ workDate: string; dow: number }>
    let startDate: string
    let endDate: string
    let scopeLabel: string

    const rawMondays =
      weekStartDates && weekStartDates.length > 0
        ? weekStartDates
        : weekStartDate
          ? [weekStartDate]
          : null

    if (rawMondays && rawMondays.length > 0) {
      const uniqueMondays = Array.from(
        new Set(rawMondays.map((d) => getMondayOfWeek(d))),
      ).sort()

      const dateMap = new Map<string, number>()
      for (const monday of uniqueMondays) {
        for (const wd of getWeekDates(monday)) {
          dateMap.set(wd.dateStr, wd.dayOfWeek)
        }
      }

      targetDates = Array.from(dateMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([workDate, dow]) => ({ workDate, dow }))

      startDate = targetDates[0].workDate
      endDate = targetDates[targetDates.length - 1].workDate

      if (uniqueMondays.length === 1) {
        scopeLabel = `Sen–Min, ${formatWeekRangeId(startDate, endDate)}`
      } else {
        scopeLabel = `${uniqueMondays.length} Minggu (${formatWeekRangeId(startDate, endDate)})`
      }
    } else {
      const daysCount = getDaysInMonth(year, month)
      startDate = formatDateString(year, month, 1)
      endDate = formatDateString(year, month, daysCount)
      scopeLabel = `${MONTH_NAMES_ID[month - 1]} ${year}`
      targetDates = Array.from({ length: daysCount }, (_, idx) => {
        const day = idx + 1
        return {
          workDate: formatDateString(year, month, day),
          dow: getIsoDayOfWeek(year, month, day),
        }
      })
    }

    if (endDate < todayStr && !allowPastEdit) {
      throw new Error(
        'Periode yang sudah lewat terkunci. Buka kunci tanggal lampau terlebih dahulu jika ingin menerapkan ulang untuk koreksi.',
      )
    }

    const targetWorkDateStrings = targetDates.map((d) => d.workDate)

    const [activeEmployees, templates, existingProtectedRows] =
      await Promise.all([
        db
          .select({
            id: employees.id,
            name: employees.name,
            primaryDivision: employees.primaryDivision,
            employmentType: employees.employmentType,
          })
          .from(employees)
          .where(eq(employees.isActive, true))
          .orderBy(asc(employees.sortOrder), asc(employees.name)),
        db.select().from(weeklyShiftTemplates),
        db
          .select({
            id: shiftSchedules.id,
            employeeId: shiftSchedules.employeeId,
            workDate: shiftSchedules.workDate,
            shiftCode: shiftSchedules.shiftCode,
          })
          .from(shiftSchedules)
          .where(
            and(
              inArray(shiftSchedules.shiftCode, [...NON_WORK_SHIFT_CODES]),
              inArray(shiftSchedules.workDate, targetWorkDateStrings),
            ),
          ),
      ])

    const empById = new Map(activeEmployees.map((e) => [e.id, e]))
    const activeIds = new Set(activeEmployees.map((e) => e.id))
    const templateMap = new Map<string, CoreShiftCode>()
    for (const tpl of templates) {
      if (activeIds.has(tpl.employeeId) && isCoreShiftCode(tpl.shiftCode)) {
        templateMap.set(`${tpl.employeeId}:${tpl.dayOfWeek}`, tpl.shiftCode)
      }
    }

    // Track non-school crew who already have OFF/SAKIT/IZIN on each date per division,
    // so PART_TIME_WEEKEND (school) crew who are OFF on that day can automatically cover them.
    const absentQueueByDateDiv = new Map<
      string,
      Array<{ employeeId: string; name: string; shiftCode: ShiftCode }>
    >()
    for (const row of existingProtectedRows) {
      const emp = empById.get(row.employeeId)
      if (!emp || emp.employmentType === 'PART_TIME_WEEKEND') continue
      const key = `${row.workDate}:${emp.primaryDivision}`
      const queue = absentQueueByDateDiv.get(key) ?? []
      queue.push({
        employeeId: emp.id,
        name: emp.name,
        shiftCode: row.shiftCode,
      })
      absentQueueByDateDiv.set(key, queue)
    }

    // Regular & college work shifts (preserves OFF, SAKIT, IZIN in monthly calendar)
    const regularWorkRows: Array<{
      employeeId: string
      workDate: string
      shiftCode: ShiftCode
    }> = []
    // Explicit work shifts configured in template for school crew (replaces routine OFF on overwrite, preserves SAKIT/IZIN)
    const schoolWorkRows: Array<{
      employeeId: string
      workDate: string
      shiftCode: ShiftCode
    }> = []
    // Auto-cover shifts for school crew whose template day is OFF
    const coverWorkRows: Array<{
      employeeId: string
      workDate: string
      shiftCode: ShiftCode
      notes: string
    }> = []
    // Routine OFF for school crew when template day is OFF and no same-division absence needs cover
    const routineOffRows: Array<{
      employeeId: string
      workDate: string
      shiftCode: ShiftCode
    }> = []

    let skippedPastDays = 0
    if (!allowPastEdit) {
      for (const td of targetDates) {
        if (isPastDateString(td.workDate, todayStr)) {
          skippedPastDays++
        }
      }
    }

    for (const emp of activeEmployees) {
      for (const { workDate, dow } of targetDates) {
        // Skip past dates unless past-date correction mode is unlocked
        if (!allowPastEdit && isPastDateString(workDate, todayStr)) {
          continue
        }

        const tplShift = templateMap.get(`${emp.id}:${dow}`)

        if (emp.employmentType === 'PART_TIME_WEEKEND') {
          // Explicit work shift set in template for school crew -> schedule directly
          if (tplShift && isWorkShiftCode(tplShift)) {
            schoolWorkRows.push({
              employeeId: emp.id,
              workDate,
              shiftCode: tplShift,
            })
            continue
          }

          // Otherwise, if explicitly OFF in template or default Mon-Thu OFF -> auto-cover or routine OFF
          if (tplShift === 'OFF' || isWeekendPartTimeOffDay(dow)) {
            const absentKey = `${workDate}:${emp.primaryDivision}`
            const queue = absentQueueByDateDiv.get(absentKey)
            const absentToCover = queue?.shift()

            if (absentToCover) {
              const absentTpl = templateMap.get(
                `${absentToCover.employeeId}:${dow}`,
              )
              const coverShift: WorkShiftCode =
                absentTpl && isWorkShiftCode(absentTpl) ? absentTpl : 'MALAM'
              coverWorkRows.push({
                employeeId: emp.id,
                workDate,
                shiftCode: coverShift,
                notes: makeAutoCoverNote(
                  absentToCover.name,
                  absentToCover.shiftCode,
                ),
              })
            } else {
              routineOffRows.push({
                employeeId: emp.id,
                workDate,
                shiftCode: 'OFF',
              })
            }
          }
          continue
        }

        if (emp.employmentType === 'STUDENT_EVENING') {
          // Respect explicit template shift first; only fall back to MALAM on Mon-Thu if unset
          if (tplShift && isWorkShiftCode(tplShift)) {
            regularWorkRows.push({
              employeeId: emp.id,
              workDate,
              shiftCode: tplShift,
            })
          } else if (!tplShift && isStudentEveningNightOnlyDay(dow)) {
            regularWorkRows.push({
              employeeId: emp.id,
              workDate,
              shiftCode: 'MALAM',
            })
          }
          continue
        }

        if (tplShift && isWorkShiftCode(tplShift)) {
          regularWorkRows.push({
            employeeId: emp.id,
            workDate,
            shiftCode: tplShift,
          })
        }
      }
    }

    const totalMatched =
      regularWorkRows.length +
      schoolWorkRows.length +
      coverWorkRows.length +
      routineOffRows.length
    if (totalMatched === 0) {
      return {
        affected: 0,
        totalMatched: 0,
        preservedProtected: existingProtectedRows.length,
        skippedPastDays,
        startDate,
        endDate,
        scopeLabel,
      }
    }

    if (overwriteExisting) {
      let affected = 0

      // Preserve employee-chosen OFF, SAKIT, and IZIN days for regular/college crew
      if (regularWorkRows.length > 0) {
        const updatedWork = await db
          .insert(shiftSchedules)
          .values(regularWorkRows)
          .onConflictDoUpdate({
            target: [shiftSchedules.employeeId, shiftSchedules.workDate],
            set: {
              shiftCode: sql`excluded.shift_code`,
            },
            setWhere: notInArray(shiftSchedules.shiftCode, [
              ...NON_WORK_SHIFT_CODES,
            ]),
          })
          .returning({ id: shiftSchedules.id })
        affected += updatedWork.length
      }

      // Apply explicit template work shifts for school crew (can upgrade routine OFF, preserves SAKIT/IZIN)
      if (schoolWorkRows.length > 0) {
        const updatedSchoolWork = await db
          .insert(shiftSchedules)
          .values(schoolWorkRows)
          .onConflictDoUpdate({
            target: [shiftSchedules.employeeId, shiftSchedules.workDate],
            set: {
              shiftCode: sql`excluded.shift_code`,
              secondShiftCode: null,
              assignedDivision: null,
              notes: null,
            },
            setWhere: notInArray(shiftSchedules.shiftCode, [
              ...ABSENCE_SHIFT_CODES,
            ]),
          })
          .returning({ id: shiftSchedules.id })
        affected += updatedSchoolWork.length
      }

      // Assign cover shifts for PART_TIME_WEEKEND crew covering absent same-division crew
      if (coverWorkRows.length > 0) {
        const updatedCover = await db
          .insert(shiftSchedules)
          .values(coverWorkRows)
          .onConflictDoUpdate({
            target: [shiftSchedules.employeeId, shiftSchedules.workDate],
            set: {
              shiftCode: sql`excluded.shift_code`,
              secondShiftCode: null,
              assignedDivision: null,
              notes: sql`excluded.notes`,
            },
            setWhere: notInArray(shiftSchedules.shiftCode, [
              ...ABSENCE_SHIFT_CODES,
            ]),
          })
          .returning({ id: shiftSchedules.id })
        affected += updatedCover.length
      }

      // Ensure routine OFF for PART_TIME_WEEKEND crew when template is OFF & no cover needed (preserving SAKIT/IZIN)
      if (routineOffRows.length > 0) {
        const updatedOff = await db
          .insert(shiftSchedules)
          .values(routineOffRows)
          .onConflictDoUpdate({
            target: [shiftSchedules.employeeId, shiftSchedules.workDate],
            set: {
              shiftCode: sql`excluded.shift_code`,
              secondShiftCode: null,
              assignedDivision: null,
              notes: null,
            },
            setWhere: notInArray(shiftSchedules.shiftCode, [
              ...ABSENCE_SHIFT_CODES,
            ]),
          })
          .returning({ id: shiftSchedules.id })
        affected += updatedOff.length
      }

      return {
        affected,
        totalMatched,
        preservedProtected: existingProtectedRows.length,
        skippedPastDays,
        startDate,
        endDate,
        scopeLabel,
      }
    }

    let affected = 0
    const nonCoverRows = [
      ...regularWorkRows,
      ...schoolWorkRows,
      ...routineOffRows,
    ]
    if (nonCoverRows.length > 0) {
      const inserted = await db
        .insert(shiftSchedules)
        .values(nonCoverRows)
        .onConflictDoNothing({
          target: [shiftSchedules.employeeId, shiftSchedules.workDate],
        })
        .returning({ id: shiftSchedules.id })
      affected += inserted.length
    }
    if (coverWorkRows.length > 0) {
      // Even without overwriteExisting, upgrade an existing routine OFF to cover an absent same-division crew
      const insertedCover = await db
        .insert(shiftSchedules)
        .values(coverWorkRows)
        .onConflictDoUpdate({
          target: [shiftSchedules.employeeId, shiftSchedules.workDate],
          set: {
            shiftCode: sql`excluded.shift_code`,
            notes: sql`excluded.notes`,
          },
          setWhere: eq(shiftSchedules.shiftCode, 'OFF'),
        })
        .returning({ id: shiftSchedules.id })
      affected += insertedCover.length
    }

    return {
      affected,
      totalMatched,
      preservedProtected: existingProtectedRows.length,
      skippedPastDays,
      startDate,
      endDate,
      scopeLabel,
    }
  })
