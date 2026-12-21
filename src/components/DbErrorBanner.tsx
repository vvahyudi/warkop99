import { AlertTriangle, Database, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

interface DbErrorBannerProps {
  error: unknown
  onRetry?: () => void
}

export function DbErrorBanner({ error, onRetry }: DbErrorBannerProps) {
  const message =
    error instanceof Error
      ? error.message
      : 'Terjadi kesalahan saat memuat data dari database.'
  const isMissingEnv = message.includes('DATABASE_URL')

  return (
    <Card className="border-amber-200 bg-amber-50/70">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-amber-900">
          {isMissingEnv ? (
            <Database className="h-4 w-4 text-amber-700" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden="true" />
          )}
          {isMissingEnv
            ? 'Database Neon belum dikonfigurasi'
            : 'Gagal memuat data operasional'}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-xs text-amber-900/90">
        <p className="font-mono text-[11px] bg-white/80 border border-amber-200 rounded px-2.5 py-1.5 text-amber-950">
          {message}
        </p>
        {isMissingEnv && (
          <div className="space-y-1 text-amber-900/80">
            <p className="font-medium text-amber-950">Langkah cepat setup:</p>
            <ol className="list-decimal list-inside space-y-0.5">
              <li>
                Salin <code className="font-mono">.env.example</code> ke{' '}
                <code className="font-mono">.env</code> dan isi{' '}
                <code className="font-mono">DATABASE_URL</code> Neon PostgreSQL.
              </li>
              <li>
                Jalankan <code className="font-mono">bun run db:push</code>{' '}
                untuk membuat tabel.
              </li>
              <li>
                Jalankan <code className="font-mono">bun run db:seed</code>{' '}
                untuk mengisi data kru awal, template shift, dan item inventori.
              </li>
            </ol>
          </div>
        )}
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Coba Lagi
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
