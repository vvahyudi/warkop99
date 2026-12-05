import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import {
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
} from 'lucide-react'
import { toast } from 'sonner'
import { DbErrorBanner } from '@/components/DbErrorBanner'
import { StockEntryDialog } from '@/components/stock/StockEntryDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { DailyStockLog } from '@/db/schema'
import {
  MONTH_NAMES_ID,
  computeStockMetrics,
  getMonthDates,
} from '@/lib/domain'
import { cn } from '@/lib/utils'
import {
  createInventoryItem,
  getStockMonth,
  upsertDailyStockLog,
} from '@/server/stock'

export const Route = createFileRoute('/stock')({
  component: StockPage,
})

function StockPage() {
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [selectedItemId, setSelectedItemId] = useState<string | undefined>(
    undefined,
  )

  const [editingDate, setEditingDate] = useState<string | null>(null)
  const [addItemOpen, setAddItemOpen] = useState(false)
  const [newItemName, setNewItemName] = useState('')
  const [newItemUnit, setNewItemUnit] = useState('pcs')

  const queryClient = useQueryClient()
  const queryKey = [
    'stock',
    selectedItemId ?? 'default',
    year,
    month,
  ] as const

  const stockQuery = useQuery({
    queryKey,
    queryFn: () =>
      getStockMonth({
        data: { itemId: selectedItemId, year, month },
      }),
  })

  const saveLogMutation = useMutation({
    mutationFn: (payload: Parameters<typeof upsertDailyStockLog>[0]['data']) =>
      upsertDailyStockLog({ data: payload }),
    onSuccess: (saved) => {
      toast.success(`Stok tanggal ${saved.logDate} tersimpan.`)
      setEditingDate(null)
      queryClient.invalidateQueries({ queryKey: ['stock'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : 'Gagal menyimpan catatan stok.',
      )
    },
  })

  const addItemMutation = useMutation({
    mutationFn: () =>
      createInventoryItem({
        data: { name: newItemName, unit: newItemUnit || 'pcs' },
      }),
    onSuccess: (created) => {
      toast.success(`Item "${created.name}" berhasil ditambahkan.`)
      setAddItemOpen(false)
      setNewItemName('')
      setNewItemUnit('pcs')
      setSelectedItemId(created.id)
      queryClient.invalidateQueries({ queryKey: ['stock'] })
      queryClient.invalidateQueries({ queryKey: ['inventory-items'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : 'Gagal menambah item inventori.',
      )
    },
  })

  const dates = useMemo(() => getMonthDates(year, month), [year, month])

  const logByDate = useMemo(() => {
    const map = new Map<string, DailyStockLog>()
    for (const log of stockQuery.data?.logs ?? []) {
      map.set(log.logDate, log)
    }
    return map
  }, [stockQuery.data?.logs])

  // Compute suggested opening freezer for each day from previous recorded day's Closing Freezer
  const suggestedOpeningByDate = useMemo(() => {
    const map = new Map<string, { qty: number; fromDate: string }>()
    let lastClosing: { qty: number; fromDate: string } | null = null

    if (stockQuery.data?.priorLog) {
      const p = stockQuery.data.priorLog
      const m = computeStockMetrics(p)
      lastClosing = { qty: m.closingFreezer, fromDate: p.logDate }
    }

    for (const d of dates) {
      if (lastClosing) {
        map.set(d.dateStr, lastClosing)
      }
      const existing = logByDate.get(d.dateStr)
      if (existing) {
        const m = computeStockMetrics(existing)
        lastClosing = { qty: m.closingFreezer, fromDate: d.dateStr }
      }
    }
    return map
  }, [dates, logByDate, stockQuery.data?.priorLog])

  // Monthly KPI totals
  const monthlyKpis = useMemo(() => {
    let totalRestock = 0
    let totalCooked = 0
    let totalSold = 0
    let totalWaste = 0
    let totalVariance = 0
    let varianceCount = 0

    for (const log of stockQuery.data?.logs ?? []) {
      totalRestock += log.restockQty
      totalCooked += log.cookedQty
      totalSold += log.soldQty
      totalWaste += log.wasteQty
      const m = computeStockMetrics(log)
      if (m.variance !== null) {
        totalVariance += m.variance
        varianceCount++
      }
    }

    return {
      totalRestock,
      totalCooked,
      totalSold,
      totalWaste,
      totalVariance,
      varianceCount,
    }
  }, [stockQuery.data?.logs])

  const handlePrevMonth = () => {
    if (month === 1) {
      setMonth(12)
      setYear((y) => y - 1)
    } else {
      setMonth((m) => m - 1)
    }
  }

  const handleNextMonth = () => {
    if (month === 12) {
      setMonth(1)
      setYear((y) => y + 1)
    } else {
      setMonth((m) => m + 1)
    }
  }

  const yearOptions = Array.from({ length: 6 }, (_, i) => now.getFullYear() - 2 + i)

  if (stockQuery.isError) {
    return (
      <div className="space-y-4">
        <h1 className="text-lg font-bold tracking-tight">Stok Harian</h1>
        <DbErrorBanner
          error={stockQuery.error}
          onRetry={() => stockQuery.refetch()}
        />
      </div>
    )
  }

  const data = stockQuery.data
  const selectedItem = data?.selectedItem ?? null
  const unit = selectedItem?.unit ?? 'pcs'

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-foreground">
            Buku Stok Harian
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Pantau alur Freezer → Digoreng → Terjual → Sisa Aktual dengan
            carryover & deteksi selisih otomatis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Item Selector */}
          <Select
            value={selectedItem?.id ?? ''}
            onValueChange={(val) => setSelectedItemId(val)}
            disabled={!data || data.items.length === 0}
          >
            <SelectTrigger className="w-40 h-8 text-xs font-medium">
              <SelectValue placeholder="Pilih item..." />
            </SelectTrigger>
            <SelectContent>
              {(data?.items ?? []).map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name} ({item.unit})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Month / Year Selector */}
          <div className="flex items-center gap-1 rounded-md border border-border bg-card p-0.5">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={handlePrevMonth}
              aria-label="Bulan sebelumnya"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <Select
              value={String(month)}
              onValueChange={(val) => setMonth(Number(val))}
            >
              <SelectTrigger className="h-7 w-32 border-0 shadow-none text-xs font-medium">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTH_NAMES_ID.map((name, i) => (
                  <SelectItem key={name} value={String(i + 1)}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={String(year)}
              onValueChange={(val) => setYear(Number(val))}
            >
              <SelectTrigger className="h-7 w-20 border-0 shadow-none text-xs font-medium tabular-nums">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {yearOptions.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={handleNextMonth}
              aria-label="Bulan berikutnya"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>

          <Button size="sm" variant="outline" onClick={() => setAddItemOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Item Baru
          </Button>
        </div>
      </div>

      {/* Monthly KPI Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        <KpiTile
          label="Total Restock"
          value={monthlyKpis.totalRestock}
          unit={unit}
        />
        <KpiTile
          label="Total Digoreng"
          value={monthlyKpis.totalCooked}
          unit={unit}
        />
        <KpiTile
          label="Total Terjual"
          value={monthlyKpis.totalSold}
          unit={unit}
          tone="emerald"
        />
        <KpiTile
          label="Total Waste"
          value={monthlyKpis.totalWaste}
          unit={unit}
          tone={monthlyKpis.totalWaste > 0 ? 'amber' : 'default'}
        />
        <KpiTile
          label="Total Selisih"
          value={monthlyKpis.varianceCount > 0 ? monthlyKpis.totalVariance : null}
          unit={unit}
          signed
          tone={
            monthlyKpis.varianceCount > 0 && monthlyKpis.totalVariance !== 0
              ? 'danger'
              : 'default'
          }
        />
      </div>

      {/* Monthly Ledger Table (1..31) */}
      <Card className="overflow-hidden">
        <CardContent className="p-0">
          {stockQuery.isLoading ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              Memuat buku stok {MONTH_NAMES_ID[month - 1]} {year}...
            </div>
          ) : !selectedItem ? (
            <div className="p-8 text-center text-xs text-muted-foreground space-y-2">
              <p>Belum ada item inventori aktif.</p>
              <Button size="sm" onClick={() => setAddItemOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Tambah Item Pertama
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-[11px] text-muted-foreground">
                    <th className="px-3 py-2 text-left font-semibold min-w-[115px]">
                      Tanggal
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Opening
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Restock
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Digoreng
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold bg-slate-100/70 text-foreground">
                      Closing Freezer
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Terjual
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Waste
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold bg-slate-100/70 text-foreground">
                      Sisa Teoritis
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Sisa Aktual
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold bg-slate-100/70 text-foreground">
                      Selisih
                    </th>
                    <th className="px-3 py-2 text-left font-semibold min-w-[140px]">
                      Catatan
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold w-[76px]">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {dates.map((d) => {
                    const log = logByDate.get(d.dateStr)
                    const metrics = log ? computeStockMetrics(log) : null
                    const hasMismatch =
                      metrics?.variance !== null &&
                      metrics?.variance !== undefined &&
                      metrics.variance !== 0
                    const isNegativeVariance =
                      metrics?.variance !== null &&
                      metrics?.variance !== undefined &&
                      metrics.variance < 0
                    const suggestion = suggestedOpeningByDate.get(d.dateStr)

                    return (
                      <tr
                        key={d.dateStr}
                        onClick={() => setEditingDate(d.dateStr)}
                        className={cn(
                          'border-b border-border/70 transition-colors cursor-pointer',
                          hasMismatch
                            ? 'bg-red-50/50 hover:bg-red-50/90'
                            : d.isToday
                              ? 'bg-slate-900/[0.03] hover:bg-slate-900/[0.06]'
                              : d.isWeekend
                                ? 'bg-amber-50/25 hover:bg-amber-50/60'
                                : 'hover:bg-muted/35',
                        )}
                      >
                        <td className="px-3 py-2 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                'font-mono font-semibold tabular-nums',
                                d.isToday &&
                                  'rounded bg-slate-900 text-white px-1.5 py-0.5 text-[11px]',
                              )}
                            >
                              {String(d.day).padStart(2, '0')}
                            </span>
                            <span
                              className={cn(
                                'text-[11px]',
                                d.isWeekend
                                  ? 'text-amber-700 font-medium'
                                  : 'text-muted-foreground',
                              )}
                            >
                              {d.shortDay}
                            </span>
                            {!log && suggestion && (
                              <span
                                className="text-[10px] text-blue-600/80 hidden xl:inline"
                                title={`Saran opening: ${suggestion.qty} dari ${suggestion.fromDate}`}
                              >
                                (→{suggestion.qty})
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-2.5 py-2 text-right tabular-nums">
                          {log ? log.openingFreezerQty : '—'}
                        </td>
                        <td className="px-2.5 py-2 text-right tabular-nums">
                          {log ? (
                            log.restockQty > 0 ? (
                              <span className="font-medium text-blue-700">
                                +{log.restockQty}
                              </span>
                            ) : (
                              '0'
                            )
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-2.5 py-2 text-right tabular-nums">
                          {log ? log.cookedQty : '—'}
                        </td>
                        <td
                          className={cn(
                            'px-2.5 py-2 text-right tabular-nums font-semibold bg-slate-50/80',
                            metrics && metrics.closingFreezer < 0
                              ? 'text-red-600'
                              : 'text-foreground',
                          )}
                        >
                          {metrics ? metrics.closingFreezer : '—'}
                        </td>
                        <td className="px-2.5 py-2 text-right tabular-nums font-medium text-emerald-700">
                          {log ? log.soldQty : '—'}
                        </td>
                        <td className="px-2.5 py-2 text-right tabular-nums text-muted-foreground">
                          {log ? log.wasteQty : '—'}
                        </td>
                        <td className="px-2.5 py-2 text-right tabular-nums font-medium bg-slate-50/80">
                          {metrics ? metrics.theoreticalLeftover : '—'}
                        </td>
                        <td className="px-2.5 py-2 text-right tabular-nums">
                          {log && log.actualLeftoverQty !== null
                            ? log.actualLeftoverQty
                            : '—'}
                        </td>
                        <td className="px-2.5 py-2 text-right tabular-nums bg-slate-50/80">
                          {metrics && metrics.variance !== null ? (
                            <Badge
                              variant="outline"
                              className={cn(
                                'tabular-nums font-semibold',
                                isNegativeVariance || hasMismatch
                                  ? 'bg-red-100 text-red-700 border-red-300'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200',
                              )}
                            >
                              {metrics.variance > 0
                                ? `+${metrics.variance}`
                                : metrics.variance}
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground/50">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground max-w-[200px] truncate">
                          {log?.notes ?? ''}
                        </td>
                        <td
                          className="px-2.5 py-1.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            size="sm"
                            variant={log ? 'ghost' : 'outline'}
                            className="h-6 px-2 text-[11px]"
                            onClick={() => setEditingDate(d.dateStr)}
                          >
                            {log ? (
                              <>
                                <Pencil className="h-3 w-3" />
                                Edit
                              </>
                            ) : (
                              'Input'
                            )}
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Quick-Edit Stock Entry Modal */}
      <StockEntryDialog
        open={editingDate !== null}
        onOpenChange={(open) => {
          if (!open) setEditingDate(null)
        }}
        item={selectedItem}
        logDate={editingDate}
        existingLog={editingDate ? (logByDate.get(editingDate) ?? null) : null}
        suggestedOpening={
          editingDate ? (suggestedOpeningByDate.get(editingDate) ?? null) : null
        }
        isPending={saveLogMutation.isPending}
        onSave={(payload) => saveLogMutation.mutate(payload)}
      />

      {/* Add Inventory Item Dialog */}
      <Dialog open={addItemOpen} onOpenChange={setAddItemOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Item Inventori</DialogTitle>
            <DialogDescription>
              Tambahkan bahan baku utama yang ingin dilacak stok hariannya.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!newItemName.trim()) return
              addItemMutation.mutate()
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label htmlFor="new-item-name">Nama Item</Label>
              <Input
                id="new-item-name"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                placeholder="Contoh: Ayam, Sosis, Kopi Susu..."
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-item-unit">Satuan</Label>
              <Input
                id="new-item-unit"
                value={newItemUnit}
                onChange={(e) => setNewItemUnit(e.target.value)}
                placeholder="pcs / pack / kg / porsi"
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddItemOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={addItemMutation.isPending}>
                {addItemMutation.isPending ? 'Menyimpan...' : 'Simpan Item'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function KpiTile({
  label,
  value,
  unit,
  tone = 'default',
  signed = false,
}: {
  label: string
  value: number | null
  unit: string
  tone?: 'default' | 'emerald' | 'amber' | 'danger'
  signed?: boolean
}) {
  const display =
    value === null
      ? '—'
      : signed && value > 0
        ? `+${value}`
        : String(value)

  return (
    <Card
      className={cn(
        tone === 'danger' && 'border-red-300 bg-red-50/60',
      )}
    >
      <CardContent className="p-3">
        <div className="text-[11px] font-medium text-muted-foreground">
          {label}
        </div>
        <div className="mt-1 flex items-baseline gap-1">
          <span
            className={cn(
              'text-lg font-bold tracking-tight tabular-nums',
              tone === 'emerald' && 'text-emerald-700',
              tone === 'amber' && 'text-amber-700',
              tone === 'danger' && 'text-red-700',
              tone === 'default' && 'text-foreground',
            )}
          >
            {display}
          </span>
          {value !== null && (
            <span className="text-[11px] text-muted-foreground">{unit}</span>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
