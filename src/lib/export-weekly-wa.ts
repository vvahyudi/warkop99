import type { Division, ShiftCode, ShiftSchedule } from '@/db/schema'
import {
  DIVISION_META,
  SHIFT_META,
  formatWeekRangeId,
  getWeekDates,
  getWeekOfMonthInfo,
  isWorkShiftCode,
  sortEmployeesByDivision,
} from '@/lib/domain'
import type { getRosterWeek } from '@/server/roster'

export type WeeklyRosterData = Awaited<ReturnType<typeof getRosterWeek>>
export type WeeklyWaTextMode = 'by-division' | 'by-day'

interface CanvasShiftStyle {
  bg: string
  border: string
  text: string
  subText: string
}

const CANVAS_SHIFT_STYLES: Record<ShiftCode, CanvasShiftStyle> = {
  PAGI: {
    bg: '#F59E0B',
    border: '#D97706',
    text: '#1C1408',
    subText: '#451A03',
  },
  MIDDLE: {
    bg: '#0369A1',
    border: '#075985',
    text: '#FFFFFF',
    subText: '#E0F2FE',
  },
  MALAM: {
    bg: '#312E81',
    border: '#1E1B4B',
    text: '#FFFFFF',
    subText: '#C7D2FE',
  },
  OFF: {
    bg: '#ECEAE5',
    border: '#D1CEC7',
    text: '#57534E',
    subText: '#57534E',
  },
  SAKIT: {
    bg: '#DC2626',
    border: '#B91C1C',
    text: '#FFFFFF',
    subText: '#FEE2E2',
  },
  IZIN: {
    bg: '#C2410C',
    border: '#9A3412',
    text: '#FFFFFF',
    subText: '#FFEDD5',
  },
}

const CANVAS_DIVISION_STYLES: Record<
  Division,
  { bg: string; accent: string; text: string }
> = {
  BAR: {
    bg: '#FFFBEB',
    accent: '#F59E0B',
    text: '#B45309',
  },
  DAPUR: {
    bg: '#FEF5F3',
    accent: '#E05A3F',
    text: '#B83D24',
  },
  WAITERS: {
    bg: '#F1FBF8',
    accent: '#0F9D7A',
    text: '#0B7A5E',
  },
  KASIR: {
    bg: '#F0F9FF',
    accent: '#0369A1',
    text: '#0369A1',
  },
  MULTI: {
    bg: '#F8FAFC',
    accent: '#475569',
    text: '#334155',
  },
}

const FONT_SANS =
  '"Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif'
const FONT_DISPLAY = '"Roboto Slab", Georgia, serif'

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let trimmed = text
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1)
  }
  return `${trimmed}…`
}

function shortenNoteForCell(note: string): string {
  // e.g. "Cover Risna (Off)" -> "Cover Risna"
  const coverMatch = note.match(/^Cover\s+([^(]+)/i)
  if (coverMatch) {
    return `Cover ${coverMatch[1].trim()}`
  }
  return note.length > 16 ? `${note.slice(0, 15)}…` : note
}

function groupByDivision(employees: WeeklyRosterData['employees']) {
  const sorted = sortEmployeesByDivision(employees)
  const groups: Array<{
    division: Division
    employees: WeeklyRosterData['employees']
  }> = []
  for (const emp of sorted) {
    const last = groups[groups.length - 1]
    if (last && last.division === emp.primaryDivision) {
      last.employees.push(emp)
    } else {
      groups.push({ division: emp.primaryDivision, employees: [emp] })
    }
  }
  return groups
}

function formatWibTimestamp(): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date())
}

async function ensurePosterFontsLoaded() {
  if (typeof document === 'undefined' || !('fonts' in document)) return
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load(`800 30px ${FONT_DISPLAY}`),
        document.fonts.load(`700 14px ${FONT_SANS}`),
        document.fonts.load(`800 14px ${FONT_SANS}`),
        document.fonts.ready,
      ]),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ])
  } catch {
    // Proceed cleanly with system fallback fonts if font loading fails
  }
}

export async function renderWeeklySchedulePngBlob(
  data: WeeklyRosterData,
): Promise<Blob> {
  await ensurePosterFontsLoaded()

  const weekDates = getWeekDates(data.startDate)
  const groups = groupByDivision(data.employees)
  const scheduleMap = new Map<string, ShiftSchedule>()
  for (const s of data.schedules) {
    scheduleMap.set(`${s.employeeId}:${s.workDate}`, s)
  }

  // Collect concise cover / note callouts for footer
  const noteItems: string[] = []
  for (const group of groups) {
    for (const emp of group.employees) {
      for (const d of weekDates) {
        const s = scheduleMap.get(`${emp.id}:${d.dateStr}`)
        if (!s) continue
        const parts: string[] = []
        if (s.assignedDivision) {
          parts.push(`Cover ${DIVISION_META[s.assignedDivision].label}`)
        }
        if (s.notes) {
          parts.push(shortenNoteForCell(s.notes))
        }
        if (parts.length > 0) {
          noteItems.push(
            `${d.shortDay} ${d.day}: ${emp.name} (${parts.join(' · ')})`,
          )
        }
      }
    }
  }

  // Exact 920px card layout (rendered at 2x DPR for crisp WhatsApp readability)
  const SCALE = 2
  const OUTER_PAD = 14
  const CARD_W = 920
  const WIDTH = CARD_W + OUTER_PAD * 2 // 948px logical -> 1896px @ 2x
  const CARD_X = OUTER_PAD
  const CARD_Y = OUTER_PAD
  const CARD_RADIUS = 14

  const CARD_PAD_X = 18
  const CARD_PAD_Y = 16
  const INNER_X = CARD_X + CARD_PAD_X
  const INNER_W = CARD_W - CARD_PAD_X * 2 // 884px

  const HEADER_H = 74
  const HEADER_GAP = 14
  const THEAD_H = 42
  const EMP_ROW_H = 38 // 5px top + 28px pill + 5px bottom
  const TFOOT_H = 44
  const FOOTER_GAP = 12
  const CARD_FOOTER_H = 26

  const totalEmpRows = Math.max(
    1,
    groups.reduce((acc, g) => acc + g.employees.length, 0),
  )
  const TABLE_H = THEAD_H + totalEmpRows * EMP_ROW_H + TFOOT_H
  const CARD_H =
    CARD_PAD_Y +
    HEADER_H +
    HEADER_GAP +
    TABLE_H +
    FOOTER_GAP +
    CARD_FOOTER_H +
    CARD_PAD_Y
  const HEIGHT = CARD_H + OUTER_PAD * 2

  const DIV_COL_W = 76
  const NAME_COL_W = 90
  const DAY_COL_W = (INNER_W - DIV_COL_W - NAME_COL_W) / 7 // ~102.57px

  const canvas = document.createElement('canvas')
  canvas.width = Math.round(WIDTH * SCALE)
  canvas.height = Math.round(HEIGHT * SCALE)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Browser tidak mendukung Canvas 2D untuk membuat gambar.')
  }
  ctx.scale(SCALE, SCALE)

  ctx.fillStyle = '#F5F1EA'
  ctx.fillRect(0, 0, WIDTH, HEIGHT)

  ctx.save()
  ctx.shadowColor = 'rgba(28, 25, 23, 0.05)'
  ctx.shadowBlur = 20
  ctx.shadowOffsetY = 4
  drawRoundedRect(ctx, CARD_X, CARD_Y, CARD_W, CARD_H, CARD_RADIUS)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill()
  ctx.restore()

  drawRoundedRect(ctx, CARD_X, CARD_Y, CARD_W, CARD_H, CARD_RADIUS)
  ctx.strokeStyle = '#E6E0D6'
  ctx.lineWidth = 1
  ctx.stroke()

  const HEADER_Y = CARD_Y + CARD_PAD_Y

  drawRoundedRect(ctx, INNER_X, HEADER_Y + 5, 16, 2.5, 1.25)
  ctx.fillStyle = '#E05A3F'
  ctx.fill()

  ctx.font = `800 10.5px ${FONT_SANS}`
  ctx.fillStyle = '#B84A27'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText('WARKOP99 · OPERASIONAL OUTLET', INNER_X + 24, HEADER_Y + 6.5)

  ctx.font = `800 25px ${FONT_DISPLAY}`
  ctx.fillStyle = '#1C1917'
  ctx.fillText('Jadwal Shift Mingguan', INNER_X, HEADER_Y + 32)

  const weekInfo = getWeekOfMonthInfo(data.startDate)
  const weekPillText = weekInfo.label
  ctx.font = `700 11px ${FONT_SANS}`
  const weekPillW = Math.ceil(ctx.measureText(weekPillText).width) + 20
  const weekPillH = 20
  const weekPillY = HEADER_Y + 52

  drawRoundedRect(ctx, INNER_X, weekPillY, weekPillW, weekPillH, 10)
  ctx.fillStyle = '#1C1917'
  ctx.fill()
  ctx.fillStyle = '#FFFFFF'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(weekPillText, INNER_X + weekPillW / 2, weekPillY + weekPillH / 2)

  ctx.font = `600 12px ${FONT_SANS}`
  ctx.fillStyle = '#57534E'
  ctx.textAlign = 'left'
  ctx.fillText(
    `Senin – Minggu, ${formatWeekRangeId(data.startDate, data.endDate)}`,
    INNER_X + weekPillW + 8,
    weekPillY + weekPillH / 2,
  )

  const shiftLegend: Array<{
    code: ShiftCode
    short: string
    name: string
    time: string
  }> = [
    {
      code: 'PAGI',
      short: 'PGI',
      name: 'Pagi',
      time: SHIFT_META.PAGI.timeRange,
    },
    {
      code: 'MIDDLE',
      short: 'MDL',
      name: 'Middle',
      time: SHIFT_META.MIDDLE.timeRange,
    },
    {
      code: 'MALAM',
      short: 'MLM',
      name: 'Malam',
      time: SHIFT_META.MALAM.timeRange,
    },
  ]

  const chipW = 114
  const chipH = 34
  const chipGap = 6
  const totalChipsW =
    chipW * shiftLegend.length + chipGap * (shiftLegend.length - 1)
  let chipX = INNER_X + INNER_W - totalChipsW
  const chipY = HEADER_Y + 12

  for (const item of shiftLegend) {
    const st = CANVAS_SHIFT_STYLES[item.code]
    drawRoundedRect(ctx, chipX, chipY, chipW, chipH, 8)
    ctx.fillStyle = '#FAF8F5'
    ctx.fill()
    ctx.strokeStyle = '#E6E0D6'
    ctx.lineWidth = 1
    ctx.stroke()

    // Colored short code badge inside chip
    drawRoundedRect(ctx, chipX + 7, chipY + 8, 33, 18, 4)
    ctx.fillStyle = st.bg
    ctx.fill()
    ctx.font = `800 10px ${FONT_SANS}`
    ctx.fillStyle = st.text
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(item.short, chipX + 7 + 16.5, chipY + 17.5)

    ctx.textAlign = 'left'
    ctx.font = `700 10.5px ${FONT_SANS}`
    ctx.fillStyle = '#1C1917'
    ctx.fillText(item.name, chipX + 46, chipY + 12)

    ctx.font = `500 9.5px ${FONT_SANS}`
    ctx.fillStyle = '#6E6A63'
    ctx.fillText(item.time, chipX + 46, chipY + 24)

    chipX += chipW + chipGap
  }

  // Secondary legend aligned under the 3 chips
  ctx.font = `500 10.5px ${FONT_SANS}`
  ctx.fillStyle = '#6E6A63'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.fillText(
    'OFF = Libur · SKT = Sakit · IZN = Izin · 2× = Double Shift',
    INNER_X + INNER_W,
    weekPillY + weekPillH / 2,
  )

  const tableTopY = HEADER_Y + HEADER_H + HEADER_GAP
  const cellPx = 5
  const cellPy = 5

  ctx.save()
  drawRoundedRect(ctx, INNER_X, tableTopY, INNER_W, TABLE_H, 10)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill()
  ctx.clip()

  ctx.fillStyle = '#FAF8F5'
  ctx.fillRect(INNER_X, tableTopY, INNER_W, THEAD_H)

  ctx.font = `700 10.5px ${FONT_SANS}`
  ctx.fillStyle = '#6E6A63'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText('DIVISI', INNER_X + 10, tableTopY + THEAD_H / 2)
  ctx.fillText('NAMA KRU', INNER_X + DIV_COL_W + 10, tableTopY + THEAD_H / 2)

  weekDates.forEach((d, idx) => {
    const cx = INNER_X + DIV_COL_W + NAME_COL_W + idx * DAY_COL_W
    if (d.isWeekend) {
      ctx.fillStyle = '#FBEBD8'
      ctx.fillRect(cx, tableTopY, DAY_COL_W, THEAD_H)
    }

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `700 12px ${FONT_SANS}`
    ctx.fillStyle = d.isWeekend ? '#B44C1E' : '#1C1917'
    ctx.fillText(d.label, cx + DAY_COL_W / 2, tableTopY + 15)

    ctx.font = d.isWeekend
      ? `600 10.5px ${FONT_SANS}`
      : `500 10.5px ${FONT_SANS}`
    ctx.fillStyle = d.isWeekend ? 'rgba(180, 76, 30, 0.85)' : '#6E6A63'
    ctx.fillText(d.shortDate, cx + DAY_COL_W / 2, tableTopY + 29)
  })

  // Header bottom border (1.5px solid #D5CEC2)
  ctx.strokeStyle = '#D5CEC2'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(INNER_X, tableTopY + THEAD_H)
  ctx.lineTo(INNER_X + INNER_W, tableTopY + THEAD_H)
  ctx.stroke()

  // Track daily active headcount for TFOOT
  const dailyWorkCounts = weekDates.map(() => ({
    PAGI: 0,
    MIDDLE: 0,
    MALAM: 0,
    OFF: 0,
  }))

  let currentY = tableTopY + THEAD_H

  groups.forEach((group, gIdx) => {
    const isLastGroup = gIdx === groups.length - 1
    const divMeta = DIVISION_META[group.division]
    const divStyle = CANVAS_DIVISION_STYLES[group.division]
    const groupH = group.employees.length * EMP_ROW_H

    ctx.fillStyle = divStyle.bg
    ctx.fillRect(INNER_X, currentY, DIV_COL_W, groupH)

    ctx.fillStyle = divStyle.accent
    ctx.fillRect(INNER_X, currentY, 4, groupH)

    const divTextX = INNER_X + 10
    const divMidY = currentY + groupH / 2
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.font = `800 11px ${FONT_SANS}`
    ctx.fillStyle = divStyle.text
    ctx.fillText(divMeta.label.toUpperCase(), divTextX, divMidY - 6)

    ctx.font = `500 10px ${FONT_SANS}`
    ctx.fillStyle = '#6E6A63'
    ctx.fillText(`${group.employees.length} kru`, divTextX, divMidY + 7)

    group.employees.forEach((emp, eIdx) => {
      const rowY = currentY + eIdx * EMP_ROW_H
      const isLastInGroup = eIdx === group.employees.length - 1

      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(INNER_X + DIV_COL_W, rowY, NAME_COL_W, EMP_ROW_H)

      ctx.font = `700 13.5px ${FONT_SANS}`
      ctx.fillStyle = '#1C1917'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(
        truncateText(ctx, emp.name, NAME_COL_W - 18),
        INNER_X + DIV_COL_W + 10,
        rowY + EMP_ROW_H / 2,
      )

      weekDates.forEach((d, dIdx) => {
        const cx = INNER_X + DIV_COL_W + NAME_COL_W + dIdx * DAY_COL_W

        if (d.isWeekend) {
          ctx.fillStyle = '#FDF7EF'
          ctx.fillRect(cx, rowY, DAY_COL_W, EMP_ROW_H)
        }

        const sched = scheduleMap.get(`${emp.id}:${d.dateStr}`)
        if (!sched) {
          ctx.font = `500 12px ${FONT_SANS}`
          ctx.fillStyle = '#D1CEC7'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText('-', cx + DAY_COL_W / 2, rowY + EMP_ROW_H / 2)
          return
        }

        // Accumulate daily counts
        const bucket = dailyWorkCounts[dIdx]
        if (sched.shiftCode === 'PAGI') bucket.PAGI++
        else if (sched.shiftCode === 'MIDDLE') bucket.MIDDLE++
        else if (sched.shiftCode === 'MALAM') bucket.MALAM++
        else if (sched.shiftCode === 'OFF') bucket.OFF++

        const hasDouble = Boolean(
          sched.secondShiftCode &&
            isWorkShiftCode(sched.secondShiftCode) &&
            sched.secondShiftCode !== sched.shiftCode,
        )
        if (hasDouble && sched.secondShiftCode) {
          if (sched.secondShiftCode === 'PAGI') bucket.PAGI++
          else if (sched.secondShiftCode === 'MIDDLE') bucket.MIDDLE++
          else if (sched.secondShiftCode === 'MALAM') bucket.MALAM++
        }

        const extraNote = sched.assignedDivision
          ? `→ ${DIVISION_META[sched.assignedDivision].label}`
          : sched.notes
            ? shortenNoteForCell(sched.notes)
            : null

        const subText = hasDouble
          ? extraNote
            ? `2× · ${extraNote}`
            : 'Double (2×)'
          : extraNote

        const style = CANVAS_SHIFT_STYLES[sched.shiftCode]
        const localPy = subText ? 3 : cellPy
        const px = cx + cellPx
        const py = rowY + localPy
        const pw = DAY_COL_W - cellPx * 2
        const ph = EMP_ROW_H - localPy * 2

        drawRoundedRect(ctx, px, py, pw, ph, 7)
        ctx.fillStyle = style.bg
        ctx.fill()

        // Dashed border on OFF pill matching .pill-OFF
        if (sched.shiftCode === 'OFF') {
          ctx.save()
          ctx.setLineDash([4, 3])
          ctx.strokeStyle = style.border
          ctx.lineWidth = 1
          drawRoundedRect(ctx, px + 0.5, py + 0.5, pw - 1, ph - 1, 7)
          ctx.stroke()
          ctx.restore()
        }

        const mainText =
          hasDouble && sched.secondShiftCode
            ? `${SHIFT_META[sched.shiftCode].short}+${SHIFT_META[sched.secondShiftCode].short}`
            : SHIFT_META[sched.shiftCode].short

        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'

        if (subText) {
          ctx.font = `800 10.5px ${FONT_SANS}`
          ctx.fillStyle = style.text
          ctx.fillText(mainText, px + pw / 2, py + ph * 0.34)

          ctx.font = `600 8.5px ${FONT_SANS}`
          ctx.fillStyle = style.subText
          ctx.fillText(
            truncateText(ctx, subText, pw - 10),
            px + pw / 2,
            py + ph * 0.74,
          )
        } else {
          ctx.font = `${sched.shiftCode === 'OFF' ? '700' : '800'} 12.5px ${FONT_SANS}`
          ctx.fillStyle = style.text
          ctx.fillText(
            truncateText(ctx, mainText, pw - 8),
            px + pw / 2,
            py + ph / 2 + 0.5,
          )
        }
      })

      // Subtle row separator between employees within the same division (#EFECE6)
      if (!isLastInGroup) {
        ctx.strokeStyle = '#EFECE6'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(INNER_X + DIV_COL_W, rowY + EMP_ROW_H)
        ctx.lineTo(INNER_X + INNER_W, rowY + EMP_ROW_H)
        ctx.stroke()
      }
    })

    // Vertical divider right of Division column (#ECE7DF)
    ctx.strokeStyle = '#ECE7DF'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(INNER_X + DIV_COL_W, currentY)
    ctx.lineTo(INNER_X + DIV_COL_W, currentY + groupH)
    ctx.stroke()

    // Vertical divider right of Crew Name column (#F0ECE5)
    ctx.strokeStyle = '#F0ECE5'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(INNER_X + DIV_COL_W + NAME_COL_W, currentY)
    ctx.lineTo(INNER_X + DIV_COL_W + NAME_COL_W, currentY + groupH)
    ctx.stroke()

    // Stronger 2px divider between divisions (#D5CEC2)
    if (!isLastGroup) {
      ctx.strokeStyle = '#D5CEC2'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(INNER_X, currentY + groupH)
      ctx.lineTo(INNER_X + INNER_W, currentY + groupH)
      ctx.stroke()
    }

    currentY += groupH
  })

  const tfootY = currentY
  ctx.fillStyle = '#FAF8F5'
  ctx.fillRect(INNER_X, tfootY, INNER_W, TFOOT_H)

  ctx.font = `800 10.5px ${FONT_SANS}`
  ctx.fillStyle = '#44403C'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText('TOTAL SHIFT / HARI', INNER_X + 10, tfootY + TFOOT_H / 2)

  // Vertical divider right of label
  ctx.strokeStyle = '#ECE7DF'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(INNER_X + DIV_COL_W + NAME_COL_W, tfootY)
  ctx.lineTo(INNER_X + DIV_COL_W + NAME_COL_W, tfootY + TFOOT_H)
  ctx.stroke()

  weekDates.forEach((d, idx) => {
    const cx = INNER_X + DIV_COL_W + NAME_COL_W + idx * DAY_COL_W
    if (d.isWeekend) {
      ctx.fillStyle = '#FDF7EF'
      ctx.fillRect(cx, tfootY, DAY_COL_W, TFOOT_H)
    }

    const c = dailyWorkCounts[idx]
    const totalActive = c.PAGI + c.MIDDLE + c.MALAM

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `800 12px ${FONT_SANS}`
    ctx.fillStyle = '#1C1917'
    ctx.fillText(`${totalActive} shift`, cx + DAY_COL_W / 2, tfootY + 15)

    ctx.font = `600 9.5px ${FONT_SANS}`
    ctx.fillStyle = '#57534E'
    ctx.fillText(
      `${c.PAGI} PGI · ${c.MIDDLE} MDL · ${c.MALAM} MLM`,
      cx + DAY_COL_W / 2,
      tfootY + 30,
    )
  })

  // Footer top border (1.5px solid #D5CEC2)
  ctx.strokeStyle = '#D5CEC2'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(INNER_X, tfootY)
  ctx.lineTo(INNER_X + INNER_W, tfootY)
  ctx.stroke()

  ctx.restore()

  // Crisp 1px outer border on .table-wrap (#E6E0D6)
  drawRoundedRect(ctx, INNER_X, tableTopY, INNER_W, TABLE_H, 10)
  ctx.strokeStyle = '#E6E0D6'
  ctx.lineWidth = 1
  ctx.stroke()

  const footerLineY = tableTopY + TABLE_H + FOOTER_GAP
  const footerTextY = footerLineY + CARD_FOOTER_H / 2 + 2

  ctx.strokeStyle = '#EFECE6'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(INNER_X, footerLineY)
  ctx.lineTo(INNER_X + INNER_W, footerLineY)
  ctx.stroke()

  const maxLeftFooterW = INNER_W - 235
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'

  if (noteItems.length > 0) {
    const label = 'Catatan: '
    ctx.font = `700 11px ${FONT_SANS}`
    ctx.fillStyle = '#B84A27'
    ctx.fillText(label, INNER_X, footerTextY)
    const labelW = ctx.measureText(label).width

    const summaryLine = noteItems.slice(0, 4).join(' · ')
    const suffix =
      noteItems.length > 4 ? ` (+${noteItems.length - 4} lainnya)` : ''
    ctx.font = `500 11px ${FONT_SANS}`
    ctx.fillStyle = '#6E6A63'
    ctx.fillText(
      truncateText(ctx, `${summaryLine}${suffix}`, maxLeftFooterW - labelW),
      INNER_X + labelW,
      footerTextY,
    )
  } else {
    ctx.font = `500 11px ${FONT_SANS}`
    ctx.fillStyle = '#6E6A63'
    ctx.fillText(
      'Harap hadir 15 menit sebelum jam shift dimulai · Konfirmasi tukar shift minimal H-1',
      INNER_X,
      footerTextY,
    )
  }

  ctx.font = `600 11px ${FONT_SANS}`
  ctx.fillStyle = '#57534E'
  ctx.textAlign = 'right'
  ctx.fillText(
    `Warkop99 · Update ${formatWibTimestamp()} WIB`,
    INNER_X + INNER_W,
    footerTextY,
  )

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Gagal membuat file gambar PNG.'))
      },
      'image/png',
      1,
    )
  })
}

export async function downloadWeeklySchedulePng(data: WeeklyRosterData) {
  const blob = await renderWeeklySchedulePngBlob(data)
  const weekInfo = getWeekOfMonthInfo(data.startDate)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${weekInfo.filenameBase}.png`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export async function copyWeeklySchedulePngToClipboard(
  data: WeeklyRosterData,
): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false
  }
  const blob = await renderWeeklySchedulePngBlob(data)
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
  return true
}

export function buildWeeklyWhatsAppText(
  data: WeeklyRosterData,
  mode: WeeklyWaTextMode = 'by-division',
): string {
  const weekDates = getWeekDates(data.startDate)
  const groups = groupByDivision(data.employees)
  const scheduleMap = new Map<string, ShiftSchedule>()
  for (const s of data.schedules) {
    scheduleMap.set(`${s.employeeId}:${s.workDate}`, s)
  }

  const weekInfo = getWeekOfMonthInfo(data.startDate)
  const lines: string[] = [
    `*JADWAL SHIFT WARKOP99 · ${weekInfo.label.toUpperCase()}*`,
    `Periode: Senin–Minggu, ${formatWeekRangeId(data.startDate, data.endDate)}`,
    `Jam Shift: PGI (${SHIFT_META.PAGI.timeRange}) | MDL (${SHIFT_META.MIDDLE.timeRange}) | MLM (${SHIFT_META.MALAM.timeRange})`,
    '',
  ]

  if (mode === 'by-division') {
    for (const group of groups) {
      const divLabel = DIVISION_META[group.division].label.toUpperCase()
      lines.push(`*▸ ${divLabel}*`)
      for (const emp of group.employees) {
        const dayParts = weekDates.map((d) => {
          const s = scheduleMap.get(`${emp.id}:${d.dateStr}`)
          if (!s) return `${d.shortDay}: -`
          const hasDouble = Boolean(
            s.secondShiftCode &&
              isWorkShiftCode(s.secondShiftCode) &&
              s.secondShiftCode !== s.shiftCode,
          )
          const shiftText =
            hasDouble && s.secondShiftCode
              ? `${SHIFT_META[s.shiftCode].short}+${SHIFT_META[s.secondShiftCode].short}(2×)`
              : SHIFT_META[s.shiftCode].short
          const extraParts: string[] = []
          if (s.assignedDivision) {
            extraParts.push(`→${DIVISION_META[s.assignedDivision].label}`)
          }
          if (s.notes) {
            extraParts.push(shortenNoteForCell(s.notes))
          }
          return extraParts.length > 0
            ? `${d.shortDay}: ${shiftText} _(${extraParts.join(', ')})_`
            : `${d.shortDay}: ${shiftText}`
        })

        const roleTag =
          emp.employmentType === 'PART_TIME_WEEKEND' ? ' _(Sekolah/Cover)_' : ''
        lines.push(`• *${emp.name}*${roleTag}`)
        lines.push(`  ${dayParts.join(' | ')}`)
      }
      lines.push('')
    }
    lines.push(
      '_Ket: PGI = Pagi, MDL = Middle, MLM = Malam, OFF = Libur, SKT = Sakit, IZN = Izin_',
    )
  } else {
    // Grouped day-by-day (Senin .. Minggu)
    for (const d of weekDates) {
      lines.push(`*▸ ${d.label}, ${d.shortDate}*`)
      const buckets: Record<ShiftCode, string[]> = {
        PAGI: [],
        MIDDLE: [],
        MALAM: [],
        OFF: [],
        SAKIT: [],
        IZIN: [],
      }

      for (const group of groups) {
        for (const emp of group.employees) {
          const s = scheduleMap.get(`${emp.id}:${d.dateStr}`)
          if (!s) continue
          const divShort = DIVISION_META[emp.primaryDivision].label
          const coverTag = s.assignedDivision
            ? ` → ${DIVISION_META[s.assignedDivision].label}`
            : s.notes
              ? ` (${shortenNoteForCell(s.notes)})`
              : ''
          const hasDouble = Boolean(
            s.secondShiftCode &&
              isWorkShiftCode(s.secondShiftCode) &&
              s.secondShiftCode !== s.shiftCode,
          )

          const entry =
            s.shiftCode === 'OFF' ||
            s.shiftCode === 'SAKIT' ||
            s.shiftCode === 'IZIN'
              ? `${emp.name} (${divShort})`
              : `${emp.name} (${divShort}${coverTag})${hasDouble ? ' [2×]' : ''}`

          buckets[s.shiftCode].push(entry)
          if (hasDouble && s.secondShiftCode) {
            buckets[s.secondShiftCode].push(
              `${emp.name} (${divShort}${coverTag}) [2×]`,
            )
          }
        }
      }

      if (buckets.PAGI.length > 0) lines.push(`• PGI: ${buckets.PAGI.join(', ')}`)
      if (buckets.MIDDLE.length > 0)
        lines.push(`• MDL: ${buckets.MIDDLE.join(', ')}`)
      if (buckets.MALAM.length > 0)
        lines.push(`• MLM: ${buckets.MALAM.join(', ')}`)
      if (buckets.OFF.length > 0) lines.push(`• OFF: ${buckets.OFF.join(', ')}`)
      if (buckets.SAKIT.length > 0)
        lines.push(`• SKT: ${buckets.SAKIT.join(', ')}`)
      if (buckets.IZIN.length > 0)
        lines.push(`• IZN: ${buckets.IZIN.join(', ')}`)
      lines.push('')
    }
  }

  return lines.join('\n').trim()
}
