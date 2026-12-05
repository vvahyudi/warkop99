import { createServerFn } from '@tanstack/react-start'
import { asc, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import { employees, weeklyShiftTemplates, type ShiftCode } from '@/db/schema'
import {
  createEmployeeSchema,
  toggleEmployeeActiveSchema,
  updateEmployeeSchema,
} from '@/lib/schemas'
import { requirePinAuth } from './auth-middleware'

async function syncMonThuTemplates(employeeId: string, shiftCode: ShiftCode) {
  await db
    .insert(weeklyShiftTemplates)
    .values(
      [1, 2, 3, 4].map((dayOfWeek) => ({
        employeeId,
        dayOfWeek,
        shiftCode,
      })),
    )
    .onConflictDoUpdate({
      target: [
        weeklyShiftTemplates.employeeId,
        weeklyShiftTemplates.dayOfWeek,
      ],
      set: { shiftCode },
    })
}

export const getEmployees = createServerFn({ method: 'GET' })
  .middleware([requirePinAuth])
  .handler(async () => {
    const rows = await db
      .select()
      .from(employees)
      .orderBy(asc(employees.sortOrder), asc(employees.name))
    return rows
  })

export const createEmployee = createServerFn({ method: 'POST' })
  .middleware([requirePinAuth])
  .validator(createEmployeeSchema)
  .handler(async ({ data }) => {
    let sortOrder = data.sortOrder
    if (sortOrder === undefined) {
      const [maxRow] = await db
        .select({
          maxOrder: sql<number>`coalesce(max(${employees.sortOrder}), 0)`,
        })
        .from(employees)
      sortOrder = Number(maxRow?.maxOrder ?? 0) + 1
    }

    const [created] = await db
      .insert(employees)
      .values({
        name: data.name,
        primaryDivision: data.primaryDivision,
        employmentType: data.employmentType,
        payType: data.payType,
        shiftRate: data.shiftRate,
        sortOrder,
        isActive: true,
      })
      .returning()

    if (created.employmentType === 'PART_TIME_WEEKEND') {
      await syncMonThuTemplates(created.id, 'OFF')
    } else if (created.employmentType === 'STUDENT_EVENING') {
      await syncMonThuTemplates(created.id, 'MALAM')
    }

    return created
  })

export const updateEmployee = createServerFn({ method: 'POST' })
  .middleware([requirePinAuth])
  .validator(updateEmployeeSchema)
  .handler(async ({ data }) => {
    const [updated] = await db
      .update(employees)
      .set({
        name: data.name,
        primaryDivision: data.primaryDivision,
        employmentType: data.employmentType,
        payType: data.payType,
        shiftRate: data.shiftRate,
        isActive: data.isActive,
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
      })
      .where(eq(employees.id, data.id))
      .returning()

    if (!updated) {
      throw new Error('Karyawan tidak ditemukan.')
    }

    if (updated.employmentType === 'PART_TIME_WEEKEND') {
      await syncMonThuTemplates(updated.id, 'OFF')
    } else if (updated.employmentType === 'STUDENT_EVENING') {
      await syncMonThuTemplates(updated.id, 'MALAM')
    }

    return updated
  })

export const toggleEmployeeActive = createServerFn({ method: 'POST' })
  .middleware([requirePinAuth])
  .validator(toggleEmployeeActiveSchema)
  .handler(async ({ data }) => {
    const [updated] = await db
      .update(employees)
      .set({ isActive: data.isActive })
      .where(eq(employees.id, data.id))
      .returning()

    if (!updated) {
      throw new Error('Karyawan tidak ditemukan.')
    }
    return updated
  })
