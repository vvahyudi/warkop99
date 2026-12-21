import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import {
  AlertCircle,
  ChefHat,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { verifyPinLogin } from '@/server/auth'

const PIN_LENGTH = 6

function sanitizeRedirectPath(raw?: unknown): string {
  if (typeof raw !== 'string') return '/'
  if (!raw.startsWith('/') || raw.startsWith('//') || raw === '/login') {
    return '/'
  }
  return raw
}

export const Route = createFileRoute('/login')({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => {
    const clean =
      typeof search.redirect === 'string'
        ? sanitizeRedirectPath(search.redirect)
        : undefined
    return clean && clean !== '/' ? { redirect: clean } : {}
  },
  component: PinLoginPage,
})

function PinLoginPage() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { auth } = Route.useRouteContext()
  const { redirect: redirectTarget } = Route.useSearch()

  const [digits, setDigits] = useState<string[]>(() =>
    Array.from({ length: PIN_LENGTH }, () => ''),
  )
  const [showPin, setShowPin] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const inputRefs = useRef<Array<HTMLInputElement | null>>([])

  useEffect(() => {
    inputRefs.current[0]?.focus()
  }, [])

  const loginMutation = useMutation({
    mutationFn: (pin: string) => verifyPinLogin({ data: { pin } }),
    onSuccess: async () => {
      setErrorMsg(null)
      queryClient.clear()
      toast.success('Akses dibuka. Selamat bertugas.')
      await router.invalidate()
      await router.navigate({ to: sanitizeRedirectPath(redirectTarget) })
    },
    onError: (err) => {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal memverifikasi PIN. Silakan coba lagi.'
      setErrorMsg(msg)
      setDigits(Array.from({ length: PIN_LENGTH }, () => ''))
      requestAnimationFrame(() => {
        inputRefs.current[0]?.focus()
      })
    },
  })

  const submitPin = (pinValue: string) => {
    if (pinValue.length !== PIN_LENGTH || loginMutation.isPending) return
    setErrorMsg(null)
    loginMutation.mutate(pinValue)
  }

  const handleDigitChange = (index: number, rawValue: string) => {
    const cleaned = rawValue.replace(/\D/g, '')
    setErrorMsg(null)

    if (!cleaned) {
      const next = [...digits]
      next[index] = ''
      setDigits(next)
      return
    }

    // Handle paste or autofill of multiple digits
    if (cleaned.length > 1) {
      const next = [...digits]
      for (let i = 0; i < PIN_LENGTH; i++) {
        next[i] = cleaned[i] ?? ''
      }
      setDigits(next)
      const joined = next.join('')
      if (joined.length === PIN_LENGTH) {
        submitPin(joined)
      } else {
        inputRefs.current[Math.min(cleaned.length, PIN_LENGTH - 1)]?.focus()
      }
      return
    }

    const next = [...digits]
    next[index] = cleaned
    setDigits(next)

    if (index < PIN_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus()
    }

    const joined = next.join('')
    if (joined.length === PIN_LENGTH) {
      submitPin(joined)
    }
  }

  const handleKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits]
        next[index] = ''
        setDigits(next)
      } else if (index > 0) {
        const next = [...digits]
        next[index - 1] = ''
        setDigits(next)
        inputRefs.current[index - 1]?.focus()
      }
      e.preventDefault()
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus()
    } else if (e.key === 'ArrowRight' && index < PIN_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus()
    }
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text').replace(/\D/g, '')
    if (!text) return
    e.preventDefault()
    const next = Array.from({ length: PIN_LENGTH }, (_, i) => text[i] ?? '')
    setDigits(next)
    const joined = next.join('')
    if (joined.length === PIN_LENGTH) {
      submitPin(joined)
    } else {
      inputRefs.current[Math.min(text.length, PIN_LENGTH - 1)]?.focus()
    }
  }

  const joinedPin = digits.join('')
  const pinConfigured = auth?.pinConfigured ?? true

  return (
    <main className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="h-12 w-12 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center shadow-sm">
            <ChefHat className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-foreground">
              Warkop99
            </h1>
            <p className="text-xs text-muted-foreground">
              Outlet Operations · Akses Terbatas
            </p>
          </div>
        </div>

        <Card className="shadow-sm">
          <CardHeader className="p-5 pb-3 text-center">
            <div className="mx-auto mb-1 inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-700">
              <Lock className="h-4 w-4" aria-hidden="true" />
            </div>
            <CardTitle className="text-sm font-semibold">
              Masukkan PIN 6 Digit
            </CardTitle>
            <CardDescription className="text-xs">
              Area operasional hanya untuk pengelola Warkop99.
            </CardDescription>
          </CardHeader>

          <CardContent className="p-5 pt-2">
            {!pinConfigured && (
              <div className="mb-4 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <code>APP_PIN</code> 6 digit belum dikonfigurasi di server.
                  Set via <code>wrangler secret put APP_PIN</code>.
                </span>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault()
                submitPin(joinedPin)
              }}
              className="space-y-4"
            >
              {/* 6-digit PIN boxes */}
              <div className="flex items-center justify-center gap-2">
                {digits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      inputRefs.current[idx] = el
                    }}
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={PIN_LENGTH}
                    autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                    aria-label={`Digit PIN ke-${idx + 1}`}
                    value={digit}
                    disabled={loginMutation.isPending || !pinConfigured}
                    onChange={(e) => handleDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(idx, e)}
                    onPaste={handlePaste}
                    className={cn(
                      'h-12 w-11 rounded-lg border bg-card text-center text-lg font-bold tabular-nums shadow-xs transition-all outline-none',
                      'focus-visible:border-slate-900 focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1',
                      errorMsg
                        ? 'border-rose-400 bg-rose-50/40'
                        : digit
                          ? 'border-slate-400'
                          : 'border-border',
                      'disabled:opacity-50',
                    )}
                  />
                ))}
              </div>

              <div className="flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  className="inline-flex min-h-[44px] md:min-h-0 items-center gap-1.5 rounded-md px-3 py-2 md:py-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  {showPin ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Sembunyikan PIN
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Tampilkan PIN
                    </>
                  )}
                </button>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
                >
                  <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <Button
                type="submit"
                className="w-full"
                disabled={
                  joinedPin.length !== PIN_LENGTH ||
                  loginMutation.isPending ||
                  !pinConfigured
                }
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {loginMutation.isPending ? 'Memverifikasi...' : 'Masuk'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-[11px] text-muted-foreground">
          Sesi aktif selama 7 hari · Maks. 5 kali percobaan salah
        </p>
      </div>
    </main>
  )
}
