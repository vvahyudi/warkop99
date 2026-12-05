import {
  boolean,
  date,
  integer,
  pgEnum,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

export const divisionEnum = pgEnum('division', [
  'BAR',
  'DAPUR',
  'WAITERS',
  'KASIR',
  'MULTI',
])

export const shiftCodeEnum = pgEnum('shift_code', [
  'PAGI',
  'MIDDLE',
  'MALAM',
  'OFF',
  'SAKIT',
  'IZIN',
])

export const employmentTypeEnum = pgEnum('employment_type', [
  'FULL_TIME',
  'PART_TIME_WEEKEND',
  'STUDENT_EVENING',
])

export const payTypeEnum = pgEnum('pay_type', ['MONTHLY', 'PER_SHIFT'])

export type Division = (typeof divisionEnum.enumValues)[number]
export type ShiftCode = (typeof shiftCodeEnum.enumValues)[number]
export type EmploymentType = (typeof employmentTypeEnum.enumValues)[number]
export type PayType = (typeof payTypeEnum.enumValues)[number]

export const employees = pgTable('employees', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  primaryDivision: divisionEnum('primary_division').notNull(),
  employmentType: employmentTypeEnum('employment_type')
    .default('FULL_TIME')
    .notNull(),
  payType: payTypeEnum('pay_type').default('MONTHLY').notNull(),
  shiftRate: integer('shift_rate').default(0).notNull(), // Monthly base salary (MONTHLY) or per-shift rate (PER_SHIFT) in Rupiah
  isActive: boolean('is_active').default(true).notNull(),
  sortOrder: integer('sort_order').default(0).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
})

export const shiftTypes = pgTable('shift_types', {
  code: shiftCodeEnum('code').primaryKey(),
  label: text('label').notNull(),
  startTime: time('start_time'),
  endTime: time('end_time'),
  colorHex: text('color_hex').notNull(),
})

export const weeklyShiftTemplates = pgTable(
  'weekly_shift_templates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    dayOfWeek: smallint('day_of_week').notNull(), // 1 = Mon .. 7 = Sun
    shiftCode: shiftCodeEnum('shift_code')
      .notNull()
      .references(() => shiftTypes.code),
  },
  (table) => [
    uniqueIndex('weekly_shift_templates_emp_dow_uidx').on(
      table.employeeId,
      table.dayOfWeek,
    ),
  ],
)

export const shiftSchedules = pgTable(
  'shift_schedules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    workDate: date('work_date', { mode: 'string' }).notNull(),
    shiftCode: shiftCodeEnum('shift_code')
      .notNull()
      .references(() => shiftTypes.code),
    secondShiftCode: shiftCodeEnum('second_shift_code').references(
      () => shiftTypes.code,
    ),
    assignedDivision: divisionEnum('assigned_division'),
    notes: text('notes'),
  },
  (table) => [
    uniqueIndex('shift_schedules_emp_date_uidx').on(
      table.employeeId,
      table.workDate,
    ),
  ],
)

export const inventoryItems = pgTable('inventory_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  unit: text('unit').default('pcs').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
})

export const dailyStockLogs = pgTable(
  'daily_stock_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    itemId: uuid('item_id')
      .notNull()
      .references(() => inventoryItems.id, { onDelete: 'cascade' }),
    logDate: date('log_date', { mode: 'string' }).notNull(),
    openingFreezerQty: integer('opening_freezer_qty').default(0).notNull(),
    restockQty: integer('restock_qty').default(0).notNull(),
    cookedQty: integer('cooked_qty').default(0).notNull(),
    soldQty: integer('sold_qty').default(0).notNull(),
    wasteQty: integer('waste_qty').default(0).notNull(),
    actualLeftoverQty: integer('actual_leftover_qty'),
    notes: text('notes'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('daily_stock_logs_item_date_uidx').on(
      table.itemId,
      table.logDate,
    ),
  ],
)

export const pinLoginAttempts = pgTable('pin_login_attempts', {
  ipHash: text('ip_hash').primaryKey(),
  failedCount: integer('failed_count').default(0).notNull(),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
})

export type Employee = typeof employees.$inferSelect
export type NewEmployee = typeof employees.$inferInsert
export type ShiftType = typeof shiftTypes.$inferSelect
export type WeeklyShiftTemplate = typeof weeklyShiftTemplates.$inferSelect
export type ShiftSchedule = typeof shiftSchedules.$inferSelect
export type InventoryItem = typeof inventoryItems.$inferSelect
export type DailyStockLog = typeof dailyStockLogs.$inferSelect
