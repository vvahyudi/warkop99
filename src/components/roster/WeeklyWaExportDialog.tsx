import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  MessageSquareText,
  Share2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  addDaysToDateString,
  formatWeekRangeId,
  getMondayOfWeek,
  getTodayDateString,
  getWeekOfMonthInfo,
} from '@/lib/domain'
import {
  buildWeeklyWhatsAppText,
  copyWeeklySchedulePngToClipboard,
  downloadWeeklySchedulePng,
  renderWeeklySchedulePngBlob,
  type WeeklyWaTextMode,
} from '@/lib/export-weekly-wa'
import { getRosterWeek } from '@/server/roster'

interface WeeklyWaExportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function WeeklyWaExportDialog({
  open,
  onOpenChange,
}: WeeklyWaExportDialogProps) {
  const thisWeekMonday = useMemo(
    () => getMondayOfWeek(getTodayDateString()),
    [],
  )
  const nextWeekMonday = useMemo(
    () => addDaysToDateString(thisWeekMonday, 7),
    [thisWeekMonday],
  )

  const [selectedMonday, setSelectedMonday] = useState<string>(thisWeekMonday)
  const [activeTab, setActiveTab] = useState<'image' | 'text'>('image')
  const [textMode, setTextMode] = useState<WeeklyWaTextMode>('by-division')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [isRenderingImg, setIsRenderingImg] = useState(false)
  const [copiedText, setCopiedText] = useState(false)
  const [copiedImage, setCopiedImage] = useState(false)
  const [isDownloading, setIsDownloading] = useState(false)

  const weekEnd = useMemo(
    () => addDaysToDateString(selectedMonday, 6),
    [selectedMonday],
  )
  const weekRangeLabel = useMemo(
    () => formatWeekRangeId(selectedMonday, weekEnd),
    [selectedMonday, weekEnd],
  )
  const weekInfo = useMemo(
    () => getWeekOfMonthInfo(selectedMonday),
    [selectedMonday],
  )

  const weekQuery = useQuery({
    queryKey: ['roster-week', selectedMonday],
    queryFn: () => getRosterWeek({ data: { startDate: selectedMonday } }),
    enabled: open,
  })

  // Render live PNG preview whenever dialog is open & weekly data is ready
  useEffect(() => {
    if (!open || !weekQuery.data) {
      setPreviewUrl(null)
      return
    }

    let cancelled = false
    let objectUrl: string | null = null
    setIsRenderingImg(true)

    renderWeeklySchedulePngBlob(weekQuery.data)
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setPreviewUrl(objectUrl)
      })
      .catch(() => {
        if (!cancelled) setPreviewUrl(null)
      })
      .finally(() => {
        if (!cancelled) setIsRenderingImg(false)
      })

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [open, weekQuery.data])

  const waText = useMemo(() => {
    if (!weekQuery.data) return ''
    return buildWeeklyWhatsAppText(weekQuery.data, textMode)
  }, [weekQuery.data, textMode])

  const scheduledCount = weekQuery.data?.schedules.length ?? 0

  const handleDownloadPng = async () => {
    if (!weekQuery.data) return
    try {
      setIsDownloading(true)
      await downloadWeeklySchedulePng(weekQuery.data)
      toast.success(`Berhasil mengunduh ${weekInfo.filenameBase}.png`)
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal mengunduh gambar jadwal.',
      )
    } finally {
      setIsDownloading(false)
    }
  }

  const handleCopyImage = async () => {
    if (!weekQuery.data) return
    try {
      const ok = await copyWeeklySchedulePngToClipboard(weekQuery.data)
      if (!ok) {
        toast.info(
          'Browser ini belum mendukung salin gambar langsung. Silakan klik "Download PNG" lalu kirim ke WA.',
        )
        return
      }
      setCopiedImage(true)
      toast.success(
        'Gambar disalin ke clipboard — langsung Ctrl+V di grup WhatsApp!',
      )
      setTimeout(() => setCopiedImage(false), 2500)
    } catch {
      toast.info(
        'Gagal menyalin gambar ke clipboard. Gunakan tombol "Download PNG" untuk kirim ke WA.',
      )
    }
  }

  const handleCopyText = async () => {
    if (!waText) return
    try {
      await navigator.clipboard.writeText(waText)
      setCopiedText(true)
      toast.success('Teks jadwal disalin — siap tempel di grup WhatsApp!')
      setTimeout(() => setCopiedText(false), 2500)
    } catch {
      toast.error('Gagal menyalin teks. Silakan blok & salin manual.')
    }
  }

  const handleOpenWhatsApp = () => {
    if (!waText) return
    const url = `https://wa.me/?text=${encodeURIComponent(waText)}`
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const isThisWeek = selectedMonday === thisWeekMonday
  const isNextWeek = selectedMonday === nextWeekMonday

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col gap-3 p-4 sm:p-5">
        <DialogHeader className="space-y-1">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Share2 className="h-4 w-4 text-emerald-600" />
            Export Jadwal Mingguan (Grup WA)
          </DialogTitle>
          <DialogDescription className="text-xs">
            Pilih rentang minggu (Senin–Minggu), lalu unduh gambar PNG siap
            kirim atau salin teks terformat untuk grup WhatsApp.
          </DialogDescription>
        </DialogHeader>

        {/* Week Selector Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 p-2">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-7 w-7 bg-card"
              onClick={() =>
                setSelectedMonday((m) => addDaysToDateString(m, -7))
              }
              aria-label="Minggu sebelumnya"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <div className="px-2.5 text-center">
              <div className="text-xs font-semibold text-foreground tabular-nums">
                {weekInfo.label} · Sen–Min ({weekRangeLabel})
              </div>
              <div className="text-[10px] text-muted-foreground font-mono">
                {weekInfo.filenameBase}.png
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-7 w-7 bg-card"
              onClick={() =>
                setSelectedMonday((m) => addDaysToDateString(m, 7))
              }
              aria-label="Minggu berikutnya"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={isThisWeek ? 'default' : 'outline'}
              className="h-7 text-[11px] px-2.5"
              onClick={() => setSelectedMonday(thisWeekMonday)}
            >
              Minggu Ini
            </Button>
            <Button
              type="button"
              size="sm"
              variant={isNextWeek ? 'default' : 'outline'}
              className="h-7 text-[11px] px-2.5"
              onClick={() => setSelectedMonday(nextWeekMonday)}
            >
              Minggu Depan
            </Button>
          </div>
        </div>

        {/* Format Tabs */}
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as 'image' | 'text')}
          className="flex-1 min-h-0 flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TabsList>
              <TabsTrigger value="image" className="gap-1.5 text-xs">
                <ImageIcon className="h-3.5 w-3.5" />
                Gambar PNG (Rekomendasi WA)
              </TabsTrigger>
              <TabsTrigger value="text" className="gap-1.5 text-xs">
                <MessageSquareText className="h-3.5 w-3.5" />
                Teks WhatsApp
              </TabsTrigger>
            </TabsList>

            {weekQuery.data && scheduledCount === 0 && (
              <span className="text-[11px] font-medium text-amber-700">
                Belum ada shift terjadwal di minggu ini.
              </span>
            )}
          </div>

          {/* TAB 1: High-DPI PNG Preview */}
          <TabsContent
            value="image"
            className="flex-1 min-h-0 flex flex-col gap-3 m-0"
          >
            <div className="flex-1 min-h-[240px] max-h-[48vh] overflow-auto rounded-lg border border-border bg-slate-100/80 p-2 flex items-start justify-center">
              {weekQuery.isLoading || isRenderingImg ? (
                <div className="py-16 text-xs text-muted-foreground">
                  Menyiapkan pratinjau gambar jadwal...
                </div>
              ) : weekQuery.isError ? (
                <div className="py-16 text-xs text-destructive">
                  Gagal memuat jadwal minggu ini. Silakan coba lagi.
                </div>
              ) : previewUrl ? (
                <img
                  src={previewUrl}
                  alt={`Jadwal Shift Mingguan ${weekRangeLabel}`}
                  className="w-full h-auto rounded shadow-sm border border-border/60"
                />
              ) : (
                <div className="py-16 text-xs text-muted-foreground">
                  Pratinjau gambar tidak tersedia.
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyImage}
                disabled={!weekQuery.data || isRenderingImg}
              >
                {copiedImage ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedImage ? 'Gambar Disalin!' : 'Salin Gambar (Paste WA)'}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleDownloadPng}
                disabled={!weekQuery.data || isDownloading || isRenderingImg}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Download className="h-3.5 w-3.5" />
                {isDownloading ? 'Mengunduh...' : 'Download PNG (Siap WA)'}
              </Button>
            </div>
          </TabsContent>

          {/* TAB 2: Formatted WhatsApp Text */}
          <TabsContent
            value="text"
            className="flex-1 min-h-0 flex flex-col gap-3 m-0"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground">
                Format teks:
              </span>
              <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5">
                <button
                  type="button"
                  onClick={() => setTextMode('by-division')}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    textMode === 'by-division'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Per Divisi &amp; Kru
                </button>
                <button
                  type="button"
                  onClick={() => setTextMode('by-day')}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    textMode === 'by-day'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Per Hari (Sen–Min)
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-[220px] max-h-[44vh] overflow-hidden">
              {weekQuery.isLoading ? (
                <div className="h-full flex items-center justify-center rounded-lg border border-border bg-muted/30 text-xs text-muted-foreground">
                  Memuat jadwal minggu ini...
                </div>
              ) : (
                <textarea
                  readOnly
                  value={waText}
                  rows={14}
                  className="w-full h-full resize-none rounded-lg border border-border bg-slate-50 p-3 font-mono text-[11.5px] leading-relaxed text-foreground focus:outline-none"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpenWhatsApp}
                disabled={!waText}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka WhatsApp
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleCopyText}
                disabled={!waText}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {copiedText ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedText ? 'Teks Disalin!' : 'Salin Teks WA'}
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
