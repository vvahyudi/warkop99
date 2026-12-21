import { ChevronLeft, ChevronRight } from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { MONTH_NAMES_ID } from '@/lib/domain'
import { cn } from '@/lib/utils'

interface MonthYearPickerProps {
  month: number
  year: number
  yearOptions: number[]
  onMonthChange: (month: number) => void
  onYearChange: (year: number) => void
  onPrev: () => void
  onNext: () => void
  className?: string
}

export function MonthYearPicker({
  month,
  year,
  yearOptions,
  onMonthChange,
  onYearChange,
  onPrev,
  onNext,
  className,
}: MonthYearPickerProps) {
  return (
    <div
      className={cn(
        'inline-flex h-11 md:h-8 items-stretch rounded-md border border-input bg-card shadow-xs overflow-hidden',
        className,
      )}
    >
      <button
        type="button"
        onClick={onPrev}
        aria-label="Bulan sebelumnya"
        className="inline-flex w-9 md:w-7 shrink-0 items-center justify-center border-r border-border/70 text-slate-600 hover:bg-accent hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <Select
        value={String(month)}
        onValueChange={(val) => onMonthChange(Number(val))}
      >
        <SelectTrigger
          aria-label="Pilih bulan"
          className="h-full min-w-0 flex-1 md:flex-none md:w-[116px] rounded-none border-0 bg-transparent px-2.5 shadow-none font-medium focus:ring-inset"
        >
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
        onValueChange={(val) => onYearChange(Number(val))}
      >
        <SelectTrigger
          aria-label="Pilih tahun"
          className="h-full w-[76px] md:w-[70px] shrink-0 rounded-none border-0 border-l border-border/70 bg-transparent px-2 shadow-none font-medium tabular-nums focus:ring-inset"
        >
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

      <button
        type="button"
        onClick={onNext}
        aria-label="Bulan berikutnya"
        className="inline-flex w-9 md:w-7 shrink-0 items-center justify-center border-l border-border/70 text-slate-600 hover:bg-accent hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}
