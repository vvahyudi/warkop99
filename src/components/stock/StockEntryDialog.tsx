import { useEffect, useState } from 'react'
import { Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
import { Textarea } from '@/components/ui/textarea'
import type { DailyStockLog, InventoryItem } from '@/db/schema'
import { computeStockMetrics, formatIndonesianDate } from '@/lib/domain'
import { cn } from '@/lib/utils'

interface StockEntryDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: InventoryItem | null
  logDate: string | null
  existingLog: DailyStockLog | null
  suggestedOpening: { qty: number; fromDate: string } | null
  isPending: boolean
  onSave: (payload: {
    itemId: string
    logDate: string
    openingFreezerQty: number
    restockQty: number
    cookedQty: number
    soldQty: number
    wasteQty: number
    actualLeftoverQty: number | null
    notes: string | null
  }) => void
}

function parseNonNegInt(val: string): number {
  const n = Number.parseInt(val, 10)
  return Number.isNaN(n) || n < 0 ? 0 : n
}

export function StockEntryDialog({
  open,
  onOpenChange,
  item,
  logDate,
  existingLog,
  suggestedOpening,
  isPending,
  onSave,
}: StockEntryDialogProps) {
  const [openingStr, setOpeningStr] = useState('0')
  const [restockStr, setRestockStr] = useState('0')
  const [cookedStr, setCookedStr] = useState('0')
  const [soldStr, setSoldStr] = useState('0')
  const [wasteStr, setWasteStr] = useState('0')
  const [actualStr, setActualStr] = useState('')
  const [notes, setNotes] = useState('')

  useEffect(() => {
    if (!open) return
    if (existingLog) {
      setOpeningStr(String(existingLog.openingFreezerQty))
      setRestockStr(String(existingLog.restockQty))
      setCookedStr(String(existingLog.cookedQty))
      setSoldStr(String(existingLog.soldQty))
      setWasteStr(String(existingLog.wasteQty))
      setActualStr(
        existingLog.actualLeftoverQty === null
          ? ''
          : String(existingLog.actualLeftoverQty),
      )
      setNotes(existingLog.notes ?? '')
    } else {
      setOpeningStr(String(Math.max(0, suggestedOpening?.qty ?? 0)))
      setRestockStr('0')
      setCookedStr('0')
      setSoldStr('0')
      setWasteStr('0')
      setActualStr('')
      setNotes('')
    }
  }, [open, existingLog, suggestedOpening])

  if (!item || !logDate) return null

  const openingFreezerQty = parseNonNegInt(openingStr)
  const restockQty = parseNonNegInt(restockStr)
  const cookedQty = parseNonNegInt(cookedStr)
  const soldQty = parseNonNegInt(soldStr)
  const wasteQty = parseNonNegInt(wasteStr)
  const actualLeftoverQty =
    actualStr.trim() === '' ? null : parseNonNegInt(actualStr)

  const metrics = computeStockMetrics({
    openingFreezerQty,
    restockQty,
    cookedQty,
    soldQty,
    wasteQty,
    actualLeftoverQty,
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave({
      itemId: item.id,
      logDate,
      openingFreezerQty,
      restockQty,
      cookedQty,
      soldQty,
      wasteQty,
      actualLeftoverQty,
      notes: notes.trim() ? notes.trim() : null,
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {existingLog ? 'Edit Catatan Stok' : 'Input Catatan Stok'} ·{' '}
            {item.name}
          </DialogTitle>
          <DialogDescription>
            {formatIndonesianDate(logDate)} · Satuan: {item.unit}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!existingLog && suggestedOpening && (
            <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-800">
              <Info className="h-3.5 w-3.5 text-slate-600 shrink-0" aria-hidden="true" />
              <span>
                Opening Freezer diisi otomatis (
                <strong className="tabular-nums">
                  {Math.max(0, suggestedOpening.qty)} {item.unit}
                </strong>
                ) dari Closing Freezer tanggal{' '}
                <span className="font-mono">{suggestedOpening.fromDate}</span>.
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label htmlFor="opening-qty">Opening Freezer</Label>
              <Input
                id="opening-qty"
                type="number"
                min={0}
                inputMode="numeric"
                value={openingStr}
                onChange={(e) => setOpeningStr(e.target.value)}
                className="tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="restock-qty">Restock Masuk</Label>
              <Input
                id="restock-qty"
                type="number"
                min={0}
                inputMode="numeric"
                value={restockStr}
                onChange={(e) => setRestockStr(e.target.value)}
                className="tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="cooked-qty">Digoreng / Masak</Label>
              <Input
                id="cooked-qty"
                type="number"
                min={0}
                inputMode="numeric"
                value={cookedStr}
                onChange={(e) => setCookedStr(e.target.value)}
                className="tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="sold-qty">Terjual</Label>
              <Input
                id="sold-qty"
                type="number"
                min={0}
                inputMode="numeric"
                value={soldStr}
                onChange={(e) => setSoldStr(e.target.value)}
                className="tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="waste-qty">Waste / Rusak</Label>
              <Input
                id="waste-qty"
                type="number"
                min={0}
                inputMode="numeric"
                value={wasteStr}
                onChange={(e) => setWasteStr(e.target.value)}
                className="tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="actual-qty">Sisa Aktual</Label>
              <Input
                id="actual-qty"
                type="number"
                min={0}
                inputMode="numeric"
                placeholder="Kosongkan jika belum"
                value={actualStr}
                onChange={(e) => setActualStr(e.target.value)}
                className="tabular-nums"
              />
            </div>
          </div>

          {/* Live Read-Only Formula Preview */}
          <div className="grid grid-cols-3 gap-2 rounded-md border border-border bg-muted/40 p-2.5">
            <div>
              <div className="text-[10px] text-muted-foreground">
                Closing Freezer
              </div>
              <div
                className={cn(
                  'text-sm font-bold tabular-nums mt-0.5',
                  metrics.closingFreezer < 0
                    ? 'text-red-600'
                    : 'text-foreground',
                )}
              >
                {metrics.closingFreezer} {item.unit}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-muted-foreground">
                Sisa Teoritis
              </div>
              <div className="text-sm font-bold tabular-nums mt-0.5 text-foreground">
                {metrics.theoreticalLeftover} {item.unit}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-muted-foreground">
                Selisih (Variance)
              </div>
              <div
                className={cn(
                  'text-sm font-bold tabular-nums mt-0.5',
                  metrics.variance === null
                    ? 'text-muted-foreground'
                    : metrics.variance !== 0
                      ? 'text-red-600'
                      : 'text-emerald-600',
                )}
              >
                {metrics.variance === null
                  ? '-'
                  : metrics.variance > 0
                    ? `+${metrics.variance}`
                    : metrics.variance}
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="stock-notes">Catatan (Opsional)</Label>
            <Textarea
              id="stock-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Restock supplier pagi, sisa matang masuk chiller..."
              className="min-h-[56px] resize-none"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isPending}
            >
              Batal
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Menyimpan...' : 'Simpan Catatan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
