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
  NON_WORK_SHIFT_CODES,
  SHIFT_META,
  addDaysToDateString,
  formatDateString,
  formatIndonesianDate,
  getBiweeklyPeriodForDate,
  getDaysInMonth,
  getIsoDayOfWeek,
  getIsoDayOfWeekFromDateString,
  getMondayOfWeek,
  getTodayDateString,
  isNonWorkShiftCode,
  isPastDateString,
  isStudentEveningNightOnlyDay,
  isWeekendPartTimeOffDay,
  isWorkShiftCode,
  sortEmployeesByDivision,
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

    // Hard validation 1: STUDENT_EVENING (college) crew can only work MALAM on Mon-Thu
    const dow = getIsoDayOfWeekFromDateString(data.workDate)
    if (emp?.employmentType === 'STUDENT_EVENING' && isStudentEveningNightOnlyDay(dow)) {
      if (data.shiftCode === 'PAGI' || data.shiftCode === 'MIDDLE') {
        throw new Error(
          'Kru kuliah (Malam Sen–Kam) hanya bisa dijadwalkan shift Malam pada Senin–Kamis. Shift Pagi/Middle hanya untuk Jumat–Minggu.',
        )
      }
      if (data.secondShiftCode === 'PAGI' || data.secondShiftCode === 'MIDDLE') {
        throw new Error(
          'Kru kuliah (Malam Sen–Kam) tidak dapat mengambil Double Shift Pagi/Middle pada Senin–Kamis.',
        )
      }
    }

    // Hard validation 1b: secondShiftCode (Double Shift) validation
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
              } else if (isWeekendPartTimeOffDay(dow)) {
                // Mon-Thu: revert school crew back to OFF
                await db
                  .update(shiftSchedules)
                  .set({
                    shiftCode: 'OFF',
                    secondShiftCode: null,
                    assignedDivision: null,
                    notes: null,
                  })
                  .where(eq(shiftSchedules.id, coveredSched.id))
                autoCover = {
                  action: 'reverted',
                  coverEmployeeId: coveredCandidate.id,
                  coverEmployeeName: coveredCandidate.name,
                  shiftCode: 'OFF',
                  forEmployeeName: emp.name,
                }
              } else {
                // Fri-Sun: restore template work shift if available, clearing cover note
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
                const restoredShift =
                  schoolTpl && isWorkShiftCode(schoolTpl.shiftCode)
                    ? schoolTpl.shiftCode
                    : coveredSched.shiftCode
                await db
                  .update(shiftSchedules)
                  .set({
                    shiftCode: restoredShift,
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
    const [emp] = await db
      .select({ employmentType: employees.employmentType })
      .from(employees)
      .where(eq(employees.id, data.employeeId))
      .limit(1)

    if (
      emp?.employmentType === 'PART_TIME_WEEKEND' &&
      isWeekendPartTimeOffDay(data.dayOfWeek)
    ) {
      throw new Error(
        'Hari Senin–Kamis otomatis OFF untuk kru Part-time (Jum–Min / Sekolah).',
      )
    }

    if (
      emp?.employmentType === 'STUDENT_EVENING' &&
      isStudentEveningNightOnlyDay(data.dayOfWeek) &&
      data.shiftCode !== 'MALAM'
    ) {
      throw new Error(
        'Hari Senin–Kamis wajib shift Malam untuk kru Kuliah (Jumat–Minggu bebas shift).',
      )
    }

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
    const { year, month, overwriteExisting, allowPastEdit } = data
    const daysCount = getDaysInMonth(year, month)
    const startDate = formatDateString(year, month, 1)
    const endDate = formatDateString(year, month, daysCount)
    const todayStr = getTodayDateString()

    if (endDate < todayStr && !allowPastEdit) {
      throw new Error(
        'Bulan yang sudah lewat terkunci. Buka kunci tanggal lampau terlebih dahulu jika ingin generate ulang untuk koreksi.',
      )
    }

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
              gte(shiftSchedules.workDate, startDate),
              lte(shiftSchedules.workDate, endDate),
            ),
          ),
      ])

    const empById = new Map(activeEmployees.map((e) => [e.id, e]))
    const activeIds = new Set(activeEmployees.map((e) => e.id))
    const templateMap = new Map<string, WorkShiftCode>()
    for (const tpl of templates) {
      if (activeIds.has(tpl.employeeId) && isWorkShiftCode(tpl.shiftCode)) {
        templateMap.set(`${tpl.employeeId}:${tpl.dayOfWeek}`, tpl.shiftCode)
      }
    }

    // Track non-school crew who already have OFF/SAKIT/IZIN on each date per division,
    // so PART_TIME_WEEKEND (school) crew in the same division automatically cover them on Mon-Thu.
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

    const workRows: Array<{
      employeeId: string
      workDate: string
      shiftCode: ShiftCode
    }> = []
    const coverWorkRows: Array<{
      employeeId: string
      workDate: string
      shiftCode: ShiftCode
      notes: string
    }> = []
    const routineOffRows: Array<{
      employeeId: string
      workDate: string
      shiftCode: ShiftCode
    }> = []

    let skippedPastDays = 0
    if (!allowPastEdit) {
      for (let day = 1; day <= daysCount; day++) {
        if (isPastDateString(formatDateString(year, month, day), todayStr)) {
          skippedPastDays++
        }
      }
    }

    for (const emp of activeEmployees) {
      for (let day = 1; day <= daysCount; day++) {
        const workDate = formatDateString(year, month, day)
        // Skip past dates unless past-date correction mode is unlocked
        if (!allowPastEdit && isPastDateString(workDate, todayStr)) {
          continue
        }

        const dow = getIsoDayOfWeek(year, month, day)

        if (
          emp.employmentType === 'PART_TIME_WEEKEND' &&
          isWeekendPartTimeOffDay(dow)
        ) {
          const absentKey = `${workDate}:${emp.primaryDivision}`
          const queue = absentQueueByDateDiv.get(absentKey)
          const absentToCover = queue?.shift()

          if (absentToCover) {
            const coverShift =
              templateMap.get(`${absentToCover.employeeId}:${dow}`) ?? 'MALAM'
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
          continue
        }

        if (
          emp.employmentType === 'STUDENT_EVENING' &&
          isStudentEveningNightOnlyDay(dow)
        ) {
          workRows.push({
            employeeId: emp.id,
            workDate,
            shiftCode: 'MALAM',
          })
          continue
        }

        const shiftCode = templateMap.get(`${emp.id}:${dow}`)
        if (shiftCode) {
          workRows.push({
            employeeId: emp.id,
            workDate,
            shiftCode,
          })
        }
      }
    }

    const totalMatched =
      workRows.length + coverWorkRows.length + routineOffRows.length
    if (totalMatched === 0) {
      return {
        affected: 0,
        totalMatched: 0,
        preservedProtected: existingProtectedRows.length,
        skippedPastDays,
      }
    }

    if (overwriteExisting) {
      let affected = 0

      // Preserve employee-chosen OFF, SAKIT, and IZIN days when updating work shifts
      if (workRows.length > 0) {
        const updatedWork = await db
          .insert(shiftSchedules)
          .values(workRows)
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

      // Assign Mon-Thu cover shifts for PART_TIME_WEEKEND crew covering absent same-division crew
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

      // Ensure Mon-Thu routine OFF for PART_TIME_WEEKEND crew when no cover needed (preserving SAKIT/IZIN)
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
      }
    }

    let affected = 0
    const nonCoverRows = [...workRows, ...routineOffRows]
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
      // Even without overwriteExisting, upgrade an existing routine OFF on Mon-Thu to cover an absent same-division crew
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
    }
  })
