import type { Division } from '@/db/schema'
import { DIVISION_META } from '@/lib/domain'
import { cn } from '@/lib/utils'

interface DivisionBadgeProps {
  division: Division
  assignedDivision?: Division | null
  compact?: boolean
  className?: string
}

export function DivisionBadge({
  division,
  assignedDivision,
  compact = false,
  className,
}: DivisionBadgeProps) {
  const meta = DIVISION_META[division]
  const coverMeta = assignedDivision ? DIVISION_META[assignedDivision] : null

  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      <span
        className={cn(
          'inline-flex items-center rounded border font-medium uppercase tracking-wide',
          compact
            ? 'px-1 py-0.5 text-[10px] leading-none'
            : 'px-1.5 py-0.5 text-[10px] leading-tight',
          meta.badgeClass,
        )}
      >
        {compact ? meta.short : meta.label}
      </span>
      {coverMeta && assignedDivision !== division && (
        <span
          title={`Cover divisi ${coverMeta.label}`}
          className={cn(
            'inline-flex items-center rounded border px-1 py-0.5 text-[10px] font-semibold leading-none uppercase',
            coverMeta.badgeClass,
          )}
        >
          → {coverMeta.short}
        </span>
      )}
    </span>
  )
}
