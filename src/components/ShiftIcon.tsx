import type { ComponentType } from 'react'
import {
  CalendarClock,
  Coffee,
  Moon,
  Stethoscope,
  Sun,
  Sunrise,
} from 'lucide-react'
import type { ShiftCode } from '@/db/schema'
import { cn } from '@/lib/utils'

const SHIFT_ICONS: Record<ShiftCode, ComponentType<{ className?: string }>> = {
  PAGI: Sunrise,
  MIDDLE: Sun,
  MALAM: Moon,
  OFF: Coffee,
  SAKIT: Stethoscope,
  IZIN: CalendarClock,
}

const SHIFT_ICON_COLORS: Record<ShiftCode, string> = {
  PAGI: 'text-amber-600',
  MIDDLE: 'text-blue-600',
  MALAM: 'text-indigo-600',
  OFF: 'text-slate-500',
  SAKIT: 'text-rose-600',
  IZIN: 'text-orange-600',
}

export function ShiftIcon({
  code,
  className,
  colored = false,
}: {
  code: ShiftCode
  className?: string
  colored?: boolean
}) {
  const Icon = SHIFT_ICONS[code]
  return (
    <Icon
      className={cn(
        'h-3 w-3 shrink-0',
        colored && SHIFT_ICON_COLORS[code],
        className,
      )}
      aria-hidden="true"
    />
  )
}
