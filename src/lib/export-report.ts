import {
  DIVISION_META,
  EMPLOYMENT_TYPE_META,
  MONTH_NAMES_ID,
  PAY_TYPE_META,
  SHIFT_META,
  formatDateString,
  formatRupiah,
  getMonthDates,
} from '@/lib/domain'
import type { getMonthlyReport } from '@/server/reports'

export type MonthlyReportData = Awaited<ReturnType<typeof getMonthlyReport>>

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  const str = String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function buildCsvContent(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ]
  // UTF-8 BOM so Microsoft Excel opens Indonesian characters cleanly
  return `\uFEFF${lines.join('\r\n')}`
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

function monthTag(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`
}

function scopeTag(report: MonthlyReportData): string {
  if (report.effectiveScope === 'realized' && report.isCurrentMonth) {
    return report.effectiveEndDate
      ? `selesai-sd-${report.effectiveEndDate}`
      : `selesai-${monthTag(report.year, report.month)}`
  }
  return monthTag(report.year, report.month)
}

function scopeDescription(report: MonthlyReportData): string {
  const monthName = `${MONTH_NAMES_ID[report.month - 1]} ${report.year}`
  if (report.effectiveScope === 'realized' && report.isCurrentMonth) {
    if (report.effectiveDaysCount === 0) {
      return `${monthName} (Belum ada hari selesai)`
    }
    return `${monthName} (Selesai Tgl 1–${report.effectiveDaysCount})`
  }
  return `${monthName} (Bulan Penuh Tgl 1–${report.daysCount})`
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function formatPrintTimestamp(): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date())
}

// ============================================================
// CSV EXPORTS
// ============================================================

export function exportShiftSummaryCsv(report: MonthlyReportData) {
  const headers = [
    'No',
    'Nama Kru',
    'Divisi',
    'Pola Kerja',
    'Skema Gaji',
    'Pagi (9j)',
    'Middle (8j)',
    'Malam (8j)',
    'Hari Hadir',
    'Double Shift',
    'Total Shift',
    'Jam Kerja',
    'Kehadiran (%)',
    'Sakit',
    'Izin',
    'OFF',
    'Gaji Pokok / Tarif (Rp)',
    'Potongan Sakit/Izin (Rp)',
    'Bonus Double Shift (Rp)',
    'Total Gaji (Rp)',
    'Jatah OFF (P1 / P2)',
  ]

  const rows: Array<Array<string | number>> = report.employeeRows.map(
    (row, idx) => [
      idx + 1,
      row.name,
      DIVISION_META[row.primaryDivision].label,
      EMPLOYMENT_TYPE_META[row.employmentType].shortLabel,
      PAY_TYPE_META[row.payType].shortLabel,
      row.pagi,
      row.middle,
      row.malam,
      row.daysWorked,
      row.doubleShiftDays,
      row.totalShifts,
      row.workHours,
      row.attendanceRate !== null ? `${row.attendanceRate}%` : '-',
      row.sakit,
      row.izin,
      row.off,
      row.shiftRate,
      row.absenceDeduction,
      row.doubleShiftBonus,
      row.estimatedPay,
      row.offSummaryText,
    ],
  )

  rows.push([
    '',
    'TOTAL',
    '',
    '',
    '',
    report.shiftTotals.pagi,
    report.shiftTotals.middle,
    report.shiftTotals.malam,
    report.shiftTotals.daysWorked,
    report.shiftTotals.doubleShiftDays,
    report.shiftTotals.totalShifts,
    report.shiftTotals.workHours,
    report.shiftTotals.attendanceRate !== null
      ? `${report.shiftTotals.attendanceRate}%`
      : '-',
    report.shiftTotals.sakit,
    report.shiftTotals.izin,
    report.shiftTotals.off,
    '',
    '',
    '',
    report.shiftTotals.totalPayroll,
    '',
  ])

  const csv = buildCsvContent(headers, rows)
  triggerDownload(
    new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
    `warkop99-rekap-gaji-kehadiran-${scopeTag(report)}.csv`,
  )
}

export function exportShiftMatrixCsv(report: MonthlyReportData) {
  const dates = getMonthDates(report.year, report.month).slice(
    0,
    report.effectiveDaysCount,
  )
  const headers = [
    'No',
    'Nama Kru',
    'Divisi',
    'Pola Kerja',
    ...dates.map((d) => `${d.day} (${d.shortDay})`),
    'Hari Hadir',
    'Double Shift',
    'Total Shift',
    'Jam Kerja',
    'Sakit',
    'Izin',
    'OFF',
    'Tarif/Shift',
    'Total Gaji (Rp)',
  ]

  const rows: Array<Array<string | number>> = report.employeeRows.map(
    (row, idx) => [
      idx + 1,
      row.name,
      DIVISION_META[row.primaryDivision].label,
      EMPLOYMENT_TYPE_META[row.employmentType].shortLabel,
      ...dates.map((d) => row.dailyCodes[d.dateStr] ?? ''),
      row.daysWorked,
      row.doubleShiftDays,
      row.totalShifts,
      row.workHours,
      row.sakit,
      row.izin,
      row.off,
      row.shiftRate,
      row.estimatedPay,
    ],
  )

  const csv = buildCsvContent(headers, rows)
  triggerDownload(
    new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
    `warkop99-matriks-shift-${scopeTag(report)}.csv`,
  )
}

export function exportStockCsv(report: MonthlyReportData) {
  const itemName = report.selectedItem?.name ?? 'stok'
  const unit = report.selectedItem?.unit ?? 'pcs'

  const headers = [
    'Tanggal',
    'Hari',
    `Opening Freezer (${unit})`,
    `Restock (${unit})`,
    `Digoreng / Masak (${unit})`,
    `Closing Freezer (${unit})`,
    `Terjual (${unit})`,
    `Waste (${unit})`,
    `Sisa Teoritis (${unit})`,
    `Sisa Aktual (${unit})`,
    `Selisih / Variance (${unit})`,
    'Catatan',
  ]

  const rows: Array<Array<string | number | null>> = report.stockRows.map(
    (row) => [
      row.logDate,
      row.shortDay,
      row.openingFreezerQty,
      row.restockQty,
      row.cookedQty,
      row.closingFreezer,
      row.soldQty,
      row.wasteQty,
      row.theoreticalLeftover,
      row.actualLeftoverQty,
      row.variance,
      row.notes,
    ],
  )

  rows.push([
    'TOTAL',
    `${report.stockTotals.daysLogged} hari`,
    '',
    report.stockTotals.totalRestock,
    report.stockTotals.totalCooked,
    '',
    report.stockTotals.totalSold,
    report.stockTotals.totalWaste,
    '',
    '',
    report.stockTotals.varianceCount > 0 ? report.stockTotals.totalVariance : '',
    '',
  ])

  const csv = buildCsvContent(headers, rows)
  triggerDownload(
    new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
    `warkop99-laporan-stok-${slugify(itemName)}-${scopeTag(report)}.csv`,
  )
}

// ============================================================
// PDF EXPORTS (Dynamic import to stay SSR-safe)
// ============================================================

export async function exportShiftPdf(report: MonthlyReportData) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  })

  const periodTitle = scopeDescription(report)
  const printedAt = formatPrintTimestamp()

  // Header
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.setTextColor(15, 23, 42)
  doc.text('WARKOP99 — LAPORAN KEHADIRAN, SHIFT & ESTIMASI GAJI', 14, 15)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(71, 85, 105)
  doc.text(
    `Periode: ${periodTitle}   |   Jam Shift: Pagi 08–17 (9j), Mid 14–22 (8j), Malam 17–01 (8j)   |   Dicetak: ${printedAt} WIB`,
    14,
    21,
  )

  // Actionable KPI Summary Strip
  const attText =
    report.shiftTotals.attendanceRate !== null
      ? `${report.shiftTotals.attendanceRate}%`
      : '-'
  const payrollText =
    report.shiftTotals.totalPayroll > 0
      ? formatRupiah(report.shiftTotals.totalPayroll)
      : 'Belum ada tarif'
  const offGapText =
    report.offCompliance.incompleteCrewCount > 0
      ? `${report.offCompliance.incompleteCrewCount} kru belum lengkap OFF (P1: ${report.offCompliance.p1MissingCount}, P2: ${report.offCompliance.p2MissingCount})`
      : 'Semua kru reguler/kuliah lengkap OFF'
  const covText = `Sen-Kam ${report.coverage.avgWeekdayOnDuty} kru · Jum-Min ${report.coverage.avgWeekendOnDuty} kru · Shift kosong: ${report.coverage.emptyShiftSlots}`

  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(226, 232, 240)
  doc.roundedRect(14, 24.5, 269, 14, 1.5, 1.5, 'FD')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.2)
  doc.setTextColor(15, 23, 42)
  doc.text(
    `Estimasi Gaji: ${payrollText}   |   Total Shift: ${report.shiftTotals.totalShifts} (${report.shiftTotals.doubleShiftDays} double · ${report.shiftTotals.workHours} jam)   |   Kehadiran: ${attText}   |   Sakit/Izin: ${report.shiftTotals.sakit}/${report.shiftTotals.izin}`,
    18,
    30,
  )
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(51, 65, 85)
  doc.text(
    `Kepatuhan Jatah OFF: ${offGapText}   |   Coverage Harian: ${covText}`,
    18,
    35.5,
  )

  // Table 1: Employee Payroll & Attendance Summary
  autoTable(doc, {
    startY: 42,
    head: [
      [
        'No',
        'Nama Kru',
        'Divisi',
        'Pola',
        'PGI',
        'MDL',
        'MLM',
        '2×',
        'Total Shift',
        'Jam',
        'Hadir',
        'Skt/Izn',
        'Gaji/Tarif',
        'Total Gaji',
        'Jatah OFF',
      ],
    ],
    body: report.employeeRows.map((row, idx) => [
      idx + 1,
      row.name,
      DIVISION_META[row.primaryDivision].short,
      EMPLOYMENT_TYPE_META[row.employmentType].shortLabel,
      row.pagi,
      row.middle,
      row.malam,
      row.doubleShiftDays,
      row.totalShifts,
      `${row.workHours}j`,
      row.attendanceRate !== null ? `${row.attendanceRate}%` : '-',
      `${row.sakit}/${row.izin}`,
      row.shiftRate > 0
        ? `${formatRupiah(row.shiftRate)}${PAY_TYPE_META[row.payType].unitSuffix}`
        : '-',
      row.shiftRate > 0 ? formatRupiah(row.estimatedPay) : '-',
      row.offSummaryText,
    ]),
    foot: [
      [
        '',
        'TOTAL',
        '',
        '',
        report.shiftTotals.pagi,
        report.shiftTotals.middle,
        report.shiftTotals.malam,
        report.shiftTotals.doubleShiftDays,
        report.shiftTotals.totalShifts,
        `${report.shiftTotals.workHours}j`,
        attText,
        `${report.shiftTotals.sakit}/${report.shiftTotals.izin}`,
        '',
        report.shiftTotals.totalPayroll > 0
          ? formatRupiah(report.shiftTotals.totalPayroll)
          : '-',
        '',
      ],
    ],
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 1.8,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { fontStyle: 'bold', cellWidth: 24 },
      2: { halign: 'center', cellWidth: 13 },
      3: { cellWidth: 17 },
      4: { halign: 'center', cellWidth: 10 },
      5: { halign: 'center', cellWidth: 10 },
      6: { halign: 'center', cellWidth: 10 },
      7: { halign: 'center', cellWidth: 10 },
      8: { halign: 'center', cellWidth: 16, fontStyle: 'bold' },
      9: { halign: 'center', cellWidth: 14 },
      10: { halign: 'center', cellWidth: 14 },
      11: { halign: 'center', cellWidth: 15 },
      12: { halign: 'right', cellWidth: 23 },
      13: { halign: 'right', cellWidth: 27, fontStyle: 'bold' },
      14: { cellWidth: 'auto' },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  })

  // Table 2: Exceptions (Sakit, Izin, Double Shift, Cover, Notes)
  if (report.exceptionLogs.length > 0) {
    const lastY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
        ?.finalY ?? 125
    const nextY = lastY + 8
    if (nextY > 175) {
      doc.addPage()
    }
    const sectionY = nextY > 175 ? 16 : nextY

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5)
    doc.setTextColor(15, 23, 42)
    doc.text(
      `Rincian Double Shift, Sakit, Izin, Cover & Catatan (${report.exceptionLogs.length})`,
      14,
      sectionY,
    )

    autoTable(doc, {
      startY: sectionY + 3,
      head: [['Tanggal', 'Nama Kru', 'Divisi', 'Status Shift', 'Cover', 'Catatan']],
      body: report.exceptionLogs.map((item) => [
        item.workDate,
        item.employeeName,
        DIVISION_META[item.primaryDivision].label,
        item.secondShiftCode
          ? `${SHIFT_META[item.shiftCode].label} + ${SHIFT_META[item.secondShiftCode].label} (2×)`
          : SHIFT_META[item.shiftCode].label,
        item.assignedDivision
          ? DIVISION_META[item.assignedDivision].label
          : '-',
        item.notes ?? '-',
      ]),
      theme: 'grid',
      styles: {
        fontSize: 8,
        cellPadding: 2,
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [51, 65, 85],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 26 },
        1: { cellWidth: 30, fontStyle: 'bold' },
        2: { cellWidth: 22 },
        3: { cellWidth: 36 },
        4: { cellWidth: 22 },
        5: { cellWidth: 'auto' },
      },
    })
  }

  // Page for Daily Matrix (1..effectiveDaysCount)
  if (report.effectiveDaysCount > 0) {
    doc.addPage('a4', 'landscape')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11.5)
    doc.setTextColor(15, 23, 42)
    doc.text(`Matriks Jadwal Harian — ${periodTitle}`, 14, 14)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(71, 85, 105)
    doc.text(
      'Keterangan: PGI = Pagi (08-17), MDL = Middle (14-22), MLM = Malam (17-01), PGI+MLM = Double Shift, OFF = Libur, SKT = Sakit, IZN = Izin',
      14,
      19,
    )

    const dates = getMonthDates(report.year, report.month).slice(
      0,
      report.effectiveDaysCount,
    )
    autoTable(doc, {
      startY: 22,
      head: [['Kru', ...dates.map((d) => String(d.day))]],
      body: report.employeeRows.map((row) => [
        row.name,
        ...dates.map(
          (d) =>
            row.dailyCodes[formatDateString(report.year, report.month, d.day)] ??
            '',
        ),
      ]),
      theme: 'grid',
      styles: {
        fontSize: 6.2,
        cellPadding: 1,
        halign: 'center',
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { halign: 'left', fontStyle: 'bold', cellWidth: 22 },
      },
      margin: { left: 10, right: 10 },
    })
  }

  // Page numbers
  const totalPages = doc.getNumberOfPages()
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(100, 116, 139)
    doc.text(
      `Warkop99 Outlet Operations  ·  Halaman ${i} dari ${totalPages}`,
      283,
      204,
      { align: 'right' },
    )
  }

  doc.save(`warkop99-laporan-gaji-kehadiran-${scopeTag(report)}.pdf`)
}

export async function exportStockPdf(report: MonthlyReportData) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  })

  const itemName = report.selectedItem?.name ?? 'Item'
  const unit = report.selectedItem?.unit ?? 'pcs'
  const periodTitle = scopeDescription(report)
  const printedAt = formatPrintTimestamp()

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.setTextColor(15, 23, 42)
  doc.text(
    `WARKOP99 — LAPORAN STOK HARIAN (${itemName.toUpperCase()})`,
    14,
    15,
  )

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(71, 85, 105)
  doc.text(
    `Periode: ${periodTitle}   |   Satuan: ${unit}   |   Dicetak: ${printedAt} WIB`,
    14,
    21,
  )

  const varLabel =
    report.stockTotals.varianceCount > 0
      ? `${report.stockTotals.totalVariance > 0 ? '+' : ''}${report.stockTotals.totalVariance} ${unit}`
      : '-'
  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(226, 232, 240)
  doc.roundedRect(14, 24.5, 269, 10, 1.5, 1.5, 'FD')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.setTextColor(15, 23, 42)
  doc.text(
    `Hari Tercatat: ${report.stockTotals.daysLogged}   ·   Restock: +${report.stockTotals.totalRestock} ${unit}   ·   Masak: ${report.stockTotals.totalCooked} ${unit}   ·   Terjual: ${report.stockTotals.totalSold} ${unit}   ·   Waste: ${report.stockTotals.totalWaste} ${unit}   ·   Total Selisih: ${varLabel}`,
    18,
    30.8,
  )

  autoTable(doc, {
    startY: 38,
    head: [
      [
        'Tanggal',
        'Hari',
        'Opening',
        'Restock',
        'Masak',
        'Closing',
        'Terjual',
        'Waste',
        'Sisa Teoritis',
        'Sisa Aktual',
        'Selisih',
        'Catatan',
      ],
    ],
    body:
      report.stockRows.length > 0
        ? report.stockRows.map((r) => [
            r.logDate,
            r.shortDay,
            r.openingFreezerQty,
            r.restockQty,
            r.cookedQty,
            r.closingFreezer,
            r.soldQty,
            r.wasteQty,
            r.theoreticalLeftover,
            r.actualLeftoverQty ?? '-',
            r.variance === null
              ? '-'
              : r.variance > 0
                ? `+${r.variance}`
                : String(r.variance),
            r.notes ?? '-',
          ])
        : [
            [
              'Belum ada catatan stok pada periode ini',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
            ],
          ],
    foot:
      report.stockRows.length > 0
        ? [
            [
              'TOTAL',
              `${report.stockTotals.daysLogged} hr`,
              '-',
              report.stockTotals.totalRestock,
              report.stockTotals.totalCooked,
              '-',
              report.stockTotals.totalSold,
              report.stockTotals.totalWaste,
              '-',
              '-',
              varLabel,
              '',
            ],
          ]
        : undefined,
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 24, halign: 'center' },
      1: { cellWidth: 14, halign: 'center' },
      2: { cellWidth: 18, halign: 'right' },
      3: { cellWidth: 18, halign: 'right' },
      4: { cellWidth: 18, halign: 'right' },
      5: { cellWidth: 18, halign: 'right' },
      6: { cellWidth: 18, halign: 'right' },
      7: { cellWidth: 16, halign: 'right' },
      8: { cellWidth: 22, halign: 'right' },
      9: { cellWidth: 20, halign: 'right' },
      10: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
      11: { cellWidth: 'auto' },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  })

  const totalPages = doc.getNumberOfPages()
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(100, 116, 139)
    doc.text(
      `Warkop99 Outlet Operations  ·  Halaman ${i} dari ${totalPages}`,
      283,
      204,
      { align: 'right' },
    )
  }

  doc.save(
    `warkop99-laporan-stok-${slugify(itemName)}-${scopeTag(report)}.pdf`,
  )
}
