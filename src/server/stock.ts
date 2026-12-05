import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, gte, lt, lte } from 'drizzle-orm'
import { db } from '@/db'
import { dailyStockLogs, inventoryItems } from '@/db/schema'
import { formatDateString, getDaysInMonth } from '@/lib/domain'
import {
  createInventoryItemSchema,
  stockMonthQuerySchema,
  updateInventoryItemSchema,
  upsertDailyStockLogSchema,
} from '@/lib/schemas'
import { requirePinAuth } from './auth-middleware'

export const getInventoryItems = createServerFn({ method: 'GET' })
  .middleware([requirePinAuth])
  .handler(async () => {
    return db
      .select()
      .from(inventoryItems)
      .orderBy(asc(inventoryItems.name))
  })

export const createInventoryItem = createServerFn({ method: 'POST' })
  .middleware([requirePinAuth])
  .validator(createInventoryItemSchema)
  .handler(async ({ data }) => {
    const [created] = await db
      .insert(inventoryItems)
      .values({
        name: data.name,
        unit: data.unit,
        isActive: true,
      })
      .returning()

    return created
  })

export const updateInventoryItem = createServerFn({ method: 'POST' })
  .middleware([requirePinAuth])
  .validator(updateInventoryItemSchema)
  .handler(async ({ data }) => {
    const [updated] = await db
      .update(inventoryItems)
      .set({
        name: data.name,
        unit: data.unit,
        isActive: data.isActive,
      })
      .where(eq(inventoryItems.id, data.id))
      .returning()

    if (!updated) {
      throw new Error('Item inventori tidak ditemukan.')
    }
    return updated
  })

export const getStockMonth = createServerFn({ method: 'GET' })
  .middleware([requirePinAuth])
  .validator(stockMonthQuerySchema)
  .handler(async ({ data }) => {
    const { year, month, itemId } = data
    const daysCount = getDaysInMonth(year, month)
    const startDate = formatDateString(year, month, 1)
    const endDate = formatDateString(year, month, daysCount)

    const items = await db
      .select()
      .from(inventoryItems)
      .where(eq(inventoryItems.isActive, true))
      .orderBy(asc(inventoryItems.name))

    const selectedItem =
      (itemId ? items.find((i) => i.id === itemId) : undefined) ??
      items.find((i) => i.name.toLowerCase() === 'ayam') ??
      items[0] ??
      null

    if (!selectedItem) {
      return {
        year,
        month,
        items,
        selectedItem: null,
        logs: [],
        priorLog: null,
      }
    }

    const [logs, priorRows] = await Promise.all([
      db
        .select()
        .from(dailyStockLogs)
        .where(
          and(
            eq(dailyStockLogs.itemId, selectedItem.id),
            gte(dailyStockLogs.logDate, startDate),
            lte(dailyStockLogs.logDate, endDate),
          ),
        )
        .orderBy(asc(dailyStockLogs.logDate)),
      db
        .select()
        .from(dailyStockLogs)
        .where(
          and(
            eq(dailyStockLogs.itemId, selectedItem.id),
            lt(dailyStockLogs.logDate, startDate),
          ),
        )
        .orderBy(desc(dailyStockLogs.logDate))
        .limit(1),
    ])

    return {
      year,
      month,
      items,
      selectedItem,
      logs,
      priorLog: priorRows[0] ?? null,
    }
  })

export const upsertDailyStockLog = createServerFn({ method: 'POST' })
  .middleware([requirePinAuth])
  .validator(upsertDailyStockLogSchema)
  .handler(async ({ data }) => {
    const [saved] = await db
      .insert(dailyStockLogs)
      .values({
        itemId: data.itemId,
        logDate: data.logDate,
        openingFreezerQty: data.openingFreezerQty,
        restockQty: data.restockQty,
        cookedQty: data.cookedQty,
        soldQty: data.soldQty,
        wasteQty: data.wasteQty,
        actualLeftoverQty: data.actualLeftoverQty,
        notes: data.notes ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [dailyStockLogs.itemId, dailyStockLogs.logDate],
        set: {
          openingFreezerQty: data.openingFreezerQty,
          restockQty: data.restockQty,
          cookedQty: data.cookedQty,
          soldQty: data.soldQty,
          wasteQty: data.wasteQty,
          actualLeftoverQty: data.actualLeftoverQty,
          notes: data.notes ?? null,
          updatedAt: new Date(),
        },
      })
      .returning()

    return saved
  })
