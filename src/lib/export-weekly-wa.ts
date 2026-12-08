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
    bg: '#FBBF24',
    border: '#D97706',
    text: '#451A03',
    subText: '#78350F',
  },
  MIDDLE: {
    bg: '#0EA5E9',
    border: '#0284C7',
    text: '#FFFFFF',
    subText: '#E0F2FE',
  },
  MALAM: {
    bg: '#4338CA',
    border: '#312E81',
    text: '#FFFFFF',
    subText: '#C7D2FE',
  },
  OFF: {
    bg: '#E2E8F0',
    border: '#CBD5E1',
    text: '#475569',
    subText: '#64748B',
  },
  SAKIT: {
    bg: '#E11D48',
    border: '#BE123C',
    text: '#FFFFFF',
    subText: '#FFE4E6',
  },
  IZIN: {
    bg: '#F97316',
    border: '#EA580C',
    text: '#FFFFFF',
    subText: '#FFEDD5',
  },
}

const CANVAS_DIVISION_STYLES: Record<
  Division,
  { bg: string; accent: string; text: string }
> = {
  BAR: { bg: '#FEF3C7', accent: '#D97706', text: '#92400E' },
  DAPUR: { bg: '#FFE4E6', accent: '#E11D48', text: '#9F1239' },
  WAITERS: { bg: '#D1FAE5', accent: '#059669', text: '#065F46' },
  KASIR: { bg: '#E0F2FE', accent: '#0284C7', text: '#075985' },
  MULTI: { bg: '#EDE9FE', accent: '#7C3AED', text: '#5B21B6' },
}

const FONT_STACK =
  '"Inter", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif'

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

// ============================================================
// CRISP 2× HIGH-DPI PNG GENERATOR (FOR WHATSAPP GROUP)
// ============================================================

export async function renderWeeklySchedulePngBlob(
  data: WeeklyRosterData,
): Promise<Blob> {
  const weekDates = getWeekDates(data.startDate)
  const groups = groupByDivision(data.employees)
  const scheduleMap = new Map<string, ShiftSchedule>()
  for (const s of data.schedules) {
    scheduleMap.set(`${s.employeeId}:${s.workDate}`, s)
  }

  // Collect concise notes/cover highlights for footer callout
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
          parts.push(s.notes)
        }
        if (parts.length > 0) {
          noteItems.push(
            `${d.shortDay} ${d.shortDate} · ${emp.name}: ${parts.join(' — ')}`,
          )
        }
      }
    }
  }

  const displayedNotes = noteItems.slice(0, 8)
  const extraNotesCount = Math.max(0, noteItems.length - displayedNotes.length)

  // Layout geometry (logical pixels, rendered at 2× DPR)
  const SCALE = 2
  const WIDTH = 1140
  const PAD = 26
  const CARD_W = WIDTH - PAD * 2
  const CREW_COL_W = 224
  const DAY_COL_W = (CARD_W - CREW_COL_W) / 7

  const HEADER_H = 104
  const THEAD_H = 54
  const DIV_ROW_H = 32
  const EMP_ROW_H = 52
  const TFOOT_H = 48
  const NOTE_LINE_H = 20
  const NOTES_BLOCK_H =
    displayedNotes.length > 0
      ? 36 +
        Math.ceil(displayedNotes.length / 2) * NOTE_LINE_H +
        (extraNotesCount > 0 ? 18 : 0) +
        14
      : 0
  const FOOTER_H = 38

  const totalEmpRows = groups.reduce((acc, g) => acc + g.employees.length, 0)
  const CARD_H =
    HEADER_H +
    THEAD_H +
    groups.length * DIV_ROW_H +
    totalEmpRows * EMP_ROW_H +
    TFOOT_H +
    NOTES_BLOCK_H +
    FOOTER_H
  const HEIGHT = CARD_H + PAD * 2

  const canvas = document.createElement('canvas')
  canvas.width = WIDTH * SCALE
  canvas.height = HEIGHT * SCALE
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Browser tidak mendukung Canvas 2D untuk membuat gambar.')
  }
  ctx.scale(SCALE, SCALE)

  // Outer canvas background
  ctx.fillStyle = '#F1F5F9'
  ctx.fillRect(0, 0, WIDTH, HEIGHT)

  // Main rounded card with subtle border
  ctx.save()
  drawRoundedRect(ctx, PAD, PAD, CARD_W, CARD_H, 14)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill()
  ctx.clip()

  let y = PAD

  // 1) Dark Slate Header Banner
  ctx.fillStyle = '#0F172A'
  ctx.fillRect(PAD, y, CARD_W, HEADER_H)

  // Brand tag pill
  drawRoundedRect(ctx, PAD + 22, y + 18, 96, 24, 6)
  ctx.fillStyle = '#F59E0B'
  ctx.fill()
  ctx.font = `800 11px ${FONT_STACK}`
  ctx.fillStyle = '#0F172A'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('WARKOP99', PAD + 22 + 48, y + 30)

  // Title
  ctx.font = `700 20px ${FONT_STACK}`
  ctx.fillStyle = '#FFFFFF'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText('JADWAL SHIFT MINGGUAN', PAD + 130, y + 30)

  // Date range subtitle
  const weekInfo = getWeekOfMonthInfo(data.startDate)
  const weekRangeLabel = `${weekInfo.label} · Senin–Minggu, ${formatWeekRangeId(data.startDate, data.endDate)}`
  ctx.font = `500 13px ${FONT_STACK}`
  ctx.fillStyle = '#CBD5E1'
  ctx.fillText(weekRangeLabel, PAD + 22, y + 70)

  // Shift hours legend pills on right side of header
  const legendItems: Array<{ code: ShiftCode; text: string }> = [
    { code: 'PAGI', text: `PGI  ${SHIFT_META.PAGI.timeRange}` },
    { code: 'MIDDLE', text: `MDL  ${SHIFT_META.MIDDLE.timeRange}` },
    { code: 'MALAM', text: `MLM  ${SHIFT_META.MALAM.timeRange}` },
  ]
  ctx.font = `700 11px ${FONT_STACK}`
  const pillH = 26
  const pillGap = 8
  const pillWidths = legendItems.map(
    (item) => Math.ceil(ctx.measureText(item.text).width) + 22,
  )
  const totalLegendW =
    pillWidths.reduce((a, b) => a + b, 0) + pillGap * (legendItems.length - 1)
  let lx = PAD + CARD_W - 22 - totalLegendW
  const ly = y + 20

  legendItems.forEach((item, idx) => {
    const pw = pillWidths[idx]
    const style = CANVAS_SHIFT_STYLES[item.code]
    drawRoundedRect(ctx, lx, ly, pw, pillH, 6)
    ctx.fillStyle = style.bg
    ctx.fill()
    ctx.fillStyle = style.text
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(item.text, lx + pw / 2, ly + pillH / 2)
    lx += pw + pillGap
  })

  // Secondary legend (OFF / Sakit / Izin / 2x) underneath on right
  ctx.font = `500 11px ${FONT_STACK}`
  ctx.fillStyle = '#94A3B8'
  ctx.textAlign = 'right'
  ctx.fillText(
    'OFF = Libur  ·  SKT = Sakit  ·  IZN = Izin  ·  2× = Double Shift',
    PAD + CARD_W - 22,
    y + 70,
  )

  y += HEADER_H

  // 2) Table Header Row
  ctx.fillStyle = '#F8FAFC'
  ctx.fillRect(PAD, y, CARD_W, THEAD_H)

  ctx.strokeStyle = '#CBD5E1'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(PAD, y + THEAD_H)
  ctx.lineTo(PAD + CARD_W, y + THEAD_H)
  ctx.stroke()

  // Crew header text
  ctx.font = `700 12px ${FONT_STACK}`
  ctx.fillStyle = '#334155'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText('KRU & DIVISI', PAD + 18, y + THEAD_H / 2)

  // Vertical divider after crew column
  ctx.beginPath()
  ctx.moveTo(PAD + CREW_COL_W, y)
  ctx.lineTo(PAD + CREW_COL_W, y + THEAD_H)
  ctx.stroke()

  weekDates.forEach((d, idx) => {
    const cx = PAD + CREW_COL_W + idx * DAY_COL_W
    if (d.isWeekend) {
      ctx.fillStyle = '#FFFBEB'
      ctx.fillRect(cx + 0.5, y, DAY_COL_W - 1, THEAD_H - 1)
    }

    ctx.font = `700 13px ${FONT_STACK}`
    ctx.fillStyle = d.isWeekend ? '#B45309' : '#0F172A'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(d.label, cx + DAY_COL_W / 2, y + 19)

    ctx.font = `600 11.5px ${FONT_STACK}`
    ctx.fillStyle = d.isWeekend ? '#D97706' : '#64748B'
    ctx.fillText(d.shortDate, cx + DAY_COL_W / 2, y + 38)

    if (idx > 0) {
      ctx.strokeStyle = '#E2E8F0'
      ctx.beginPath()
      ctx.moveTo(cx, y)
      ctx.lineTo(cx, y + THEAD_H)
      ctx.stroke()
    }
  })

  y += THEAD_H

  // Track daily work headcount for footer
  const dailyWorkCounts = weekDates.map(() => ({
    PAGI: 0,
    MIDDLE: 0,
    MALAM: 0,
    OFF: 0,
  }))

  // 3) Division Groups + Employee Rows
  let globalRowIndex = 0
  for (const group of groups) {
    const divMeta = DIVISION_META[group.division]
    const divStyle = CANVAS_DIVISION_STYLES[group.division]

    // Division header bar
    ctx.fillStyle = divStyle.bg
    ctx.fillRect(PAD, y, CARD_W, DIV_ROW_H)
    ctx.fillStyle = divStyle.accent
    ctx.fillRect(PAD, y, 5, DIV_ROW_H)

    ctx.font = `800 11.5px ${FONT_STACK}`
    ctx.fillStyle = divStyle.text
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(
      `${divMeta.label.toUpperCase()}  ·  ${group.employees.length} KRU`,
      PAD + 18,
      y + DIV_ROW_H / 2,
    )

    ctx.strokeStyle = '#CBD5E1'
    ctx.beginPath()
    ctx.moveTo(PAD, y + DIV_ROW_H)
    ctx.lineTo(PAD + CARD_W, y + DIV_ROW_H)
    ctx.stroke()

    y += DIV_ROW_H

    for (const emp of group.employees) {
      const rowBg = globalRowIndex % 2 === 1 ? '#F8FAFC' : '#FFFFFF'
      globalRowIndex++

      ctx.fillStyle = rowBg
      ctx.fillRect(PAD, y, CARD_W, EMP_ROW_H)

      // Crew name + role hint
      ctx.font = `700 13.5px ${FONT_STACK}`
      ctx.fillStyle = '#0F172A'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      const roleLabel =
        emp.employmentType === 'PART_TIME_WEEKEND'
          ? 'Sekolah · Jum–Min / Cover'
          : emp.employmentType === 'STUDENT_EVENING'
            ? 'Kuliah · Malam Sen–Kam'
            : 'Reguler'

      ctx.fillText(
        truncateText(ctx, emp.name, CREW_COL_W - 28),
        PAD + 18,
        y + 19,
      )
      ctx.font = `500 10.5px ${FONT_STACK}`
      ctx.fillStyle =
        emp.employmentType === 'PART_TIME_WEEKEND'
          ? '#6D28D9'
          : emp.employmentType === 'STUDENT_EVENING'
            ? '#4338CA'
            : '#64748B'
      ctx.fillText(roleLabel, PAD + 18, y + 36)

      // Vertical border after crew column
      ctx.strokeStyle = '#CBD5E1'
      ctx.beginPath()
      ctx.moveTo(PAD + CREW_COL_W, y)
      ctx.lineTo(PAD + CREW_COL_W, y + EMP_ROW_H)
      ctx.stroke()

      // 7 Day Shift Pills
      weekDates.forEach((d, idx) => {
        const cx = PAD + CREW_COL_W + idx * DAY_COL_W
        if (idx > 0) {
          ctx.strokeStyle = '#E2E8F0'
          ctx.beginPath()
          ctx.moveTo(cx, y)
          ctx.lineTo(cx, y + EMP_ROW_H)
          ctx.stroke()
        }

        const sched = scheduleMap.get(`${emp.id}:${d.dateStr}`)
        if (!sched) {
          ctx.font = `500 13px ${FONT_STACK}`
          ctx.fillStyle = '#CBD5E1'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText('—', cx + DAY_COL_W / 2, y + EMP_ROW_H / 2)
          return
        }

        // Accumulate daily counts
        const bucket = dailyWorkCounts[idx]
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

        const style = CANVAS_SHIFT_STYLES[sched.shiftCode]
        const px = cx + 6
        const py = y + 7
        const pw = DAY_COL_W - 12
        const ph = EMP_ROW_H - 14

        drawRoundedRect(ctx, px, py, pw, ph, 7)
        ctx.fillStyle = style.bg
        ctx.fill()
        ctx.strokeStyle = style.border
        ctx.lineWidth = 1
        ctx.stroke()

        const mainText =
          hasDouble && sched.secondShiftCode
            ? `${SHIFT_META[sched.shiftCode].short}+${SHIFT_META[sched.secondShiftCode].short} (2×)`
            : SHIFT_META[sched.shiftCode].short

        const subText = sched.assignedDivision
          ? `→ ${DIVISION_META[sched.assignedDivision].label}`
          : sched.notes
            ? shortenNoteForCell(sched.notes)
            : null

        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'

        if (subText) {
          ctx.font = `800 12px ${FONT_STACK}`
          ctx.fillStyle = style.text
          ctx.fillText(mainText, px + pw / 2, py + 13)

          ctx.font = `600 9.5px ${FONT_STACK}`
          ctx.fillStyle = style.subText
          ctx.fillText(
            truncateText(ctx, subText, pw - 10),
            px + pw / 2,
            py + 28,
          )
        } else {
          ctx.font = `800 13px ${FONT_STACK}`
          ctx.fillStyle = style.text
          ctx.fillText(mainText, px + pw / 2, py + ph / 2)
        }
      })

      // Row bottom divider
      ctx.strokeStyle = '#E2E8F0'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(PAD, y + EMP_ROW_H)
      ctx.lineTo(PAD + CARD_W, y + EMP_ROW_H)
      ctx.stroke()

      y += EMP_ROW_H
    }
  }

  // 4) Daily Headcount Summary Footer
  ctx.fillStyle = '#F1F5F9'
  ctx.fillRect(PAD, y, CARD_W, TFOOT_H)
  ctx.strokeStyle = '#CBD5E1'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(PAD, y)
  ctx.lineTo(PAD + CARD_W, y)
  ctx.stroke()

  ctx.font = `700 11.5px ${FONT_STACK}`
  ctx.fillStyle = '#0F172A'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText('TOTAL MASUK / HARI', PAD + 18, y + 17)
  ctx.font = `500 10px ${FONT_STACK}`
  ctx.fillStyle = '#64748B'
  ctx.fillText('PGI · MDL · MLM', PAD + 18, y + 34)

  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(PAD + CREW_COL_W, y)
  ctx.lineTo(PAD + CREW_COL_W, y + TFOOT_H)
  ctx.stroke()

  weekDates.forEach((_, idx) => {
    const cx = PAD + CREW_COL_W + idx * DAY_COL_W
    if (idx > 0) {
      ctx.strokeStyle = '#CBD5E1'
      ctx.beginPath()
      ctx.moveTo(cx, y)
      ctx.lineTo(cx, y + TFOOT_H)
      ctx.stroke()
    }
    const c = dailyWorkCounts[idx]
    const totalActive = c.PAGI + c.MIDDLE + c.MALAM
    ctx.font = `800 12px ${FONT_STACK}`
    ctx.fillStyle = '#0F172A'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(`${totalActive} shift`, cx + DAY_COL_W / 2, y + 16)

    ctx.font = `600 9.5px ${FONT_STACK}`
    ctx.fillStyle = '#475569'
    ctx.fillText(
      `${c.PAGI} PGI · ${c.MIDDLE} MDL · ${c.MALAM} MLM`,
      cx + DAY_COL_W / 2,
      y + 34,
    )
  })

  y += TFOOT_H

  // 5) Optional Cover / Notes Summary Section
  if (displayedNotes.length > 0) {
    ctx.fillStyle = '#FFFBEB'
    ctx.fillRect(PAD, y, CARD_W, NOTES_BLOCK_H)
    ctx.strokeStyle = '#FDE68A'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(PAD, y)
    ctx.lineTo(PAD + CARD_W, y)
    ctx.stroke()

    ctx.font = `700 11.5px ${FONT_STACK}`
    ctx.fillStyle = '#92400E'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText('CATATAN & COVER MINGGU INI', PAD + 18, y + 20)

    const colW = (CARD_W - 44) / 2
    ctx.font = `500 11.5px ${FONT_STACK}`
    ctx.fillStyle = '#78350F'
    displayedNotes.forEach((line, idx) => {
      const col = idx % 2
      const row = Math.floor(idx / 2)
      const nx = PAD + 18 + col * (colW + 12)
      const ny = y + 40 + row * NOTE_LINE_H
      ctx.fillText(truncateText(ctx, `• ${line}`, colW - 6), nx, ny)
    })

    if (extraNotesCount > 0) {
      const rowsUsed = Math.ceil(displayedNotes.length / 2)
      ctx.font = `600 10.5px ${FONT_STACK}`
      ctx.fillStyle = '#B45309'
      ctx.fillText(
        `+${extraNotesCount} catatan lainnya`,
        PAD + 18,
        y + 40 + rowsUsed * NOTE_LINE_H,
      )
    }

    y += NOTES_BLOCK_H
  }

  // 6) Footer Strip
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(PAD, y, CARD_W, FOOTER_H)
  ctx.strokeStyle = '#E2E8F0'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(PAD, y)
  ctx.lineTo(PAD + CARD_W, y)
  ctx.stroke()

  ctx.font = `600 11px ${FONT_STACK}`
  ctx.fillStyle = '#64748B'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(
    'Warkop99 Operations · Jadwal berlaku sesuai roster terbaru',
    PAD + 18,
    y + FOOTER_H / 2,
  )

  ctx.textAlign = 'right'
  ctx.fillText(
    `Dicetak: ${formatWibTimestamp()} WIB`,
    PAD + CARD_W - 18,
    y + FOOTER_H / 2,
  )

  ctx.restore()

  // Crisp outer card stroke
  drawRoundedRect(ctx, PAD, PAD, CARD_W, CARD_H, 14)
  ctx.strokeStyle = '#CBD5E1'
  ctx.lineWidth = 1.5
  ctx.stroke()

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

// ============================================================
// WHATSAPP FORMATTED TEXT GENERATOR
// ============================================================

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
    `*JADWAL SHIFT WARKOP99 — ${weekInfo.label.toUpperCase()}*`,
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
