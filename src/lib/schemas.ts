import { z } from 'zod'
import {
  CORE_SHIFT_CODES,
  DIVISIONS,
  EMPLOYMENT_TYPES,
  PAY_TYPES,
  SHIFT_CODES,
  WORK_SHIFT_CODES,
} from './domain'

export const divisionSchema = z.enum(DIVISIONS)
export const employmentTypeSchema = z.enum(EMPLOYMENT_TYPES)
export const payTypeSchema = z.enum(PAY_TYPES)
export const shiftCodeSchema = z.enum(SHIFT_CODES)
export const coreShiftCodeSchema = z.enum(CORE_SHIFT_CODES)
export const workShiftCodeSchema = z.enum(WORK_SHIFT_CODES)
export const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD')

export const monthQuerySchema = z.object({
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
})

export const weekQuerySchema = z.object({
  startDate: dateStringSchema,
})

// Employees
export const createEmployeeSchema = z.object({
  name: z.string().trim().min(1, 'Nama kru wajib diisi').max(80),
  primaryDivision: divisionSchema,
  employmentType: employmentTypeSchema.default('FULL_TIME'),
  payType: payTypeSchema.default('MONTHLY'),
  shiftRate: z.number().int().min(0).max(100_000_000).default(0),
  sortOrder: z.number().int().min(0).max(999).optional(),
})

export const updateEmployeeSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1, 'Nama kru wajib diisi').max(80),
  primaryDivision: divisionSchema,
  employmentType: employmentTypeSchema.default('FULL_TIME'),
  payType: payTypeSchema.default('MONTHLY'),
  shiftRate: z.number().int().min(0).max(100_000_000).default(0),
  isActive: z.boolean(),
  sortOrder: z.number().int().min(0).max(999).optional(),
})

export const toggleEmployeeActiveSchema = z.object({
  id: z.string().uuid(),
  isActive: z.boolean(),
})

// Shift schedules
export const upsertShiftScheduleSchema = z.object({
  employeeId: z.string().uuid(),
  workDate: dateStringSchema,
  shiftCode: shiftCodeSchema,
  secondShiftCode: workShiftCodeSchema.nullable().optional(),
  assignedDivision: divisionSchema.nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  allowPastEdit: z.boolean().default(false),
})

export const upsertWeeklyTemplateSchema = z.object({
  employeeId: z.string().uuid(),
  dayOfWeek: z.number().int().min(1).max(7),
  shiftCode: coreShiftCodeSchema,
})

export const generateMonthFromTemplateSchema = z.object({
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
  weekStartDate: dateStringSchema.optional(),
  weekStartDates: z.array(dateStringSchema).min(1).max(12).optional(),
  overwriteExisting: z.boolean().default(false),
  allowPastEdit: z.boolean().default(false),
})

// Inventory items
export const createInventoryItemSchema = z.object({
  name: z.string().trim().min(1, 'Nama item wajib diisi').max(80),
  unit: z.string().trim().min(1, 'Satuan wajib diisi').max(24).default('pcs'),
})

export const updateInventoryItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1, 'Nama item wajib diisi').max(80),
  unit: z.string().trim().min(1, 'Satuan wajib diisi').max(24),
  isActive: z.boolean(),
})

// Daily stock logs
export const stockMonthQuerySchema = z.object({
  itemId: z.string().uuid().optional(),
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
})

export const reportScopeSchema = z.enum(['realized', 'full'])

export const reportQuerySchema = z.object({
  itemId: z.string().uuid().optional(),
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
  scope: reportScopeSchema.default('realized'),
})

export const upsertDailyStockLogSchema = z.object({
  itemId: z.string().uuid(),
  logDate: dateStringSchema,
  openingFreezerQty: z.number().int().min(0),
  restockQty: z.number().int().min(0),
  cookedQty: z.number().int().min(0),
  soldQty: z.number().int().min(0),
  wasteQty: z.number().int().min(0),
  actualLeftoverQty: z.number().int().min(0).nullable(),
  notes: z.string().trim().max(300).nullable().optional(),
})

export const dashboardQuerySchema = z.object({
  date: dateStringSchema.optional(),
  itemId: z.string().uuid().optional(),
})

export const pinLoginSchema = z.object({
  pin: z.string().regex(/^\d{6}$/, 'PIN harus terdiri dari tepat 6 angka.'),
})
