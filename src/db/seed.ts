import 'dotenv/config'
import { eq } from 'drizzle-orm'
import { db } from './index'
import type { WorkShiftCode } from '@/lib/domain'
import {
  dailyStockLogs,
  employees,
  inventoryItems,
  shiftTypes,
  weeklyShiftTemplates,
  type Division,
  type EmploymentType,
  type PayType,
  type ShiftCode,
} from './schema'

const SHIFT_TYPE_SEEDS: Array<{
  code: ShiftCode
  label: string
  startTime: string | null
  endTime: string | null
  colorHex: string
}> = [
  {
    code: 'PAGI',
    label: 'Pagi',
    startTime: '08:00:00',
    endTime: '17:00:00',
    colorHex: '#F59E0B',
  },
  {
    code: 'MIDDLE',
    label: 'Middle',
    startTime: '14:00:00',
    endTime: '22:00:00',
    colorHex: '#3B82F6',
  },
  {
    code: 'MALAM',
    label: 'Malam',
    startTime: '17:00:00',
    endTime: '01:00:00',
    colorHex: '#6366F1',
  },
  {
    code: 'OFF',
    label: 'Off',
    startTime: null,
    endTime: null,
    colorHex: '#94A3B8',
  },
  {
    code: 'SAKIT',
    label: 'Sakit',
    startTime: null,
    endTime: null,
    colorHex: '#EF4444',
  },
  {
    code: 'IZIN',
    label: 'Izin',
    startTime: null,
    endTime: null,
    colorHex: '#F97316',
  },
]

type TemplateShiftCode = WorkShiftCode | 'OFF'

const EMPLOYEE_SEEDS: Array<{
  name: string
  primaryDivision: Division
  employmentType: EmploymentType
  payType?: PayType
  shiftRate?: number
  sortOrder: number
  // Mon(1) .. Sun(7) rotation: FULL_TIME uses work shifts only (1x OFF/2 weeks chosen freely);
  // PART_TIME_WEEKEND (student) crew are OFF Mon-Thu and work Fri-Sun.
  weeklyRotation?: [
    TemplateShiftCode,
    TemplateShiftCode,
    TemplateShiftCode,
    TemplateShiftCode,
    TemplateShiftCode,
    TemplateShiftCode,
    TemplateShiftCode,
  ]
}> = [
  {
    name: 'Zaqi',
    primaryDivision: 'BAR',
    employmentType: 'STUDENT_EVENING',
    payType: 'MONTHLY',
    shiftRate: 1400000,
    sortOrder: 1,
    weeklyRotation: ['MALAM', 'MALAM', 'MALAM', 'MALAM', 'MIDDLE', 'MALAM', 'MALAM'],
  },
  {
    name: 'Risna',
    primaryDivision: 'BAR',
    employmentType: 'FULL_TIME',
    sortOrder: 2,
    weeklyRotation: ['PAGI', 'PAGI', 'PAGI', 'PAGI', 'MIDDLE', 'MIDDLE', 'PAGI'],
  },
  {
    name: 'Ikbal',
    primaryDivision: 'DAPUR',
    employmentType: 'FULL_TIME',
    sortOrder: 3,
    weeklyRotation: ['PAGI', 'PAGI', 'PAGI', 'PAGI', 'MIDDLE', 'MALAM', 'MALAM'],
  },
  {
    name: 'Agus',
    primaryDivision: 'DAPUR',
    employmentType: 'FULL_TIME',
    sortOrder: 4,
    weeklyRotation: ['MALAM', 'MALAM', 'MIDDLE', 'MIDDLE', 'PAGI', 'PAGI', 'MIDDLE'],
  },
  {
    name: 'Tiwi',
    primaryDivision: 'MULTI',
    employmentType: 'FULL_TIME',
    sortOrder: 5,
    weeklyRotation: ['MIDDLE', 'MIDDLE', 'MALAM', 'MALAM', 'MALAM', 'PAGI', 'PAGI'],
  },
  {
    name: 'Ifan',
    primaryDivision: 'WAITERS',
    employmentType: 'FULL_TIME',
    sortOrder: 6,
    weeklyRotation: ['PAGI', 'PAGI', 'MIDDLE', 'MIDDLE', 'MALAM', 'MALAM', 'PAGI'],
  },
  {
    name: 'Ibra',
    primaryDivision: 'WAITERS',
    employmentType: 'STUDENT_EVENING',
    sortOrder: 7,
    weeklyRotation: ['MALAM', 'MALAM', 'MALAM', 'MALAM', 'PAGI', 'MIDDLE', 'MIDDLE'],
  },
  {
    name: 'Joko',
    primaryDivision: 'WAITERS',
    employmentType: 'FULL_TIME',
    sortOrder: 8,
    weeklyRotation: ['MALAM', 'MALAM', 'PAGI', 'MALAM', 'MIDDLE', 'MALAM', 'MIDDLE'],
  },
  {
    name: 'Faiz',
    primaryDivision: 'BAR',
    employmentType: 'PART_TIME_WEEKEND',
    sortOrder: 9,
    weeklyRotation: ['OFF', 'OFF', 'OFF', 'OFF', 'PAGI', 'PAGI', 'MIDDLE'],
  },
  {
    name: 'Fadil',
    primaryDivision: 'DAPUR',
    employmentType: 'PART_TIME_WEEKEND',
    sortOrder: 10,
    weeklyRotation: ['OFF', 'OFF', 'OFF', 'OFF', 'MALAM', 'MIDDLE', 'PAGI'],
  },
  {
    name: 'Amel',
    primaryDivision: 'KASIR',
    employmentType: 'FULL_TIME',
    sortOrder: 11,
    weeklyRotation: ['PAGI', 'PAGI', 'PAGI', 'PAGI', 'PAGI', 'MIDDLE', 'PAGI'],
  },
  {
    name: 'Tiara',
    primaryDivision: 'KASIR',
    employmentType: 'PART_TIME_WEEKEND',
    sortOrder: 12,
    weeklyRotation: ['OFF', 'OFF', 'OFF', 'OFF', 'MALAM', 'MALAM', 'MALAM'],
  },
  {
    name: 'Dina',
    primaryDivision: 'DAPUR',
    employmentType: 'FULL_TIME',
    sortOrder: 13,
    // 13th employee (templates seeded for first 12 employees as specified)
  },
]

async function seed() {
  console.log('Seeding Warkop99 Operations database...')

  // 1. Shift types
  for (const shift of SHIFT_TYPE_SEEDS) {
    await db
      .insert(shiftTypes)
      .values(shift)
      .onConflictDoUpdate({
        target: shiftTypes.code,
        set: {
          label: shift.label,
          startTime: shift.startTime,
          endTime: shift.endTime,
          colorHex: shift.colorHex,
        },
      })
  }
  console.log(`✓ Seeded ${SHIFT_TYPE_SEEDS.length} shift types`)

  // 2. Employees & Weekly Shift Templates (first 12)
  const existingEmployees = await db.select().from(employees)
  const existingByName = new Map(existingEmployees.map((e) => [e.name, e]))

  let templateCount = 0

  for (const emp of EMPLOYEE_SEEDS) {
    let employeeId = existingByName.get(emp.name)?.id

    const resolvedPayType: PayType =
      emp.payType ??
      (emp.employmentType === 'PART_TIME_WEEKEND' ? 'PER_SHIFT' : 'MONTHLY')

    if (!employeeId) {
      const [inserted] = await db
        .insert(employees)
        .values({
          name: emp.name,
          primaryDivision: emp.primaryDivision,
          employmentType: emp.employmentType,
          payType: resolvedPayType,
          shiftRate: emp.shiftRate ?? 0,
          sortOrder: emp.sortOrder,
          isActive: true,
        })
        .returning({ id: employees.id })
      employeeId = inserted.id
    } else {
      await db
        .update(employees)
        .set({
          primaryDivision: emp.primaryDivision,
          employmentType: emp.employmentType,
          payType: resolvedPayType,
          ...(emp.shiftRate !== undefined ? { shiftRate: emp.shiftRate } : {}),
          sortOrder: emp.sortOrder,
        })
        .where(eq(employees.id, employeeId))
    }

    if (emp.weeklyRotation) {
      for (let i = 0; i < emp.weeklyRotation.length; i++) {
        const dayOfWeek = i + 1 // 1 = Mon .. 7 = Sun
        const shiftCode = emp.weeklyRotation[i]
        await db
          .insert(weeklyShiftTemplates)
          .values({
            employeeId,
            dayOfWeek,
            shiftCode,
          })
          .onConflictDoUpdate({
            target: [
              weeklyShiftTemplates.employeeId,
              weeklyShiftTemplates.dayOfWeek,
            ],
            set: { shiftCode },
          })
        templateCount++
      }
    }
  }
  console.log(
    `✓ Seeded ${EMPLOYEE_SEEDS.length} employees and ${templateCount} weekly shift template entries`,
  )

  // 3. Inventory items
  const [ayam] = await db
    .insert(inventoryItems)
    .values({
      name: 'Ayam',
      unit: 'pcs',
      isActive: true,
    })
    .onConflictDoUpdate({
      target: inventoryItems.name,
      set: { unit: 'pcs', isActive: true },
    })
    .returning()

  console.log(`✓ Seeded inventory item: ${ayam.name} (${ayam.unit})`)

  // 4. Sample Daily Stock Logs for Ayam
  const stockSeeds = [
    {
      itemId: ayam.id,
      logDate: '2025-09-01',
      openingFreezerQty: 300,
      restockQty: 0,
      cookedQty: 260,
      soldQty: 259,
      wasteQty: 0,
      actualLeftoverQty: 1,
      notes: 'Opening awal bulan September',
    },
    {
      itemId: ayam.id,
      logDate: '2025-09-02',
      openingFreezerQty: 40,
      restockQty: 250,
      cookedQty: 0,
      soldQty: 0,
      wasteQty: 0,
      actualLeftoverQty: null,
      notes: 'Restock supplier pagi',
    },
  ]

  for (const log of stockSeeds) {
    await db
      .insert(dailyStockLogs)
      .values(log)
      .onConflictDoUpdate({
        target: [dailyStockLogs.itemId, dailyStockLogs.logDate],
        set: {
          openingFreezerQty: log.openingFreezerQty,
          restockQty: log.restockQty,
          cookedQty: log.cookedQty,
          soldQty: log.soldQty,
          wasteQty: log.wasteQty,
          actualLeftoverQty: log.actualLeftoverQty,
          notes: log.notes,
          updatedAt: new Date(),
        },
      })
  }
  console.log(`✓ Seeded ${stockSeeds.length} daily stock logs for Ayam`)
  console.log('Seed completed successfully.')
}

seed().catch((err) => {
  console.error('Seed failed:', err)
  process.exit(1)
})
