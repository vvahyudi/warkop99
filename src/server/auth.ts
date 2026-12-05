import { createServerFn } from '@tanstack/react-start'
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { pinLoginAttempts } from '@/db/schema'
import { pinLoginSchema } from '@/lib/schemas'
import {
  assertSameOriginPost,
  clearPinSessionCookie,
  createSessionToken,
  getClientIp,
  getConfiguredPin,
  isRequestAuthenticated,
  setPinSessionCookie,
  sha256Hex,
  verifySecretTimingSafe,
} from './auth-core'

const MAX_FAILED_ATTEMPTS = 5
const LOCKOUT_DURATION_MS = 15 * 60 * 1000 // 15 minutes

export const getAuthStatus = createServerFn({ method: 'GET' }).handler(
  async () => {
    const pin = getConfiguredPin()
    const authenticated = pin ? await isRequestAuthenticated() : false
    return {
      authenticated,
      pinConfigured: pin !== null,
    }
  },
)

export const verifyPinLogin = createServerFn({ method: 'POST' })
  .validator(pinLoginSchema)
  .handler(async ({ data }) => {
    assertSameOriginPost()

    const expectedPin = getConfiguredPin()
    if (!expectedPin) {
      console.error(
        JSON.stringify({
          event: 'pin_login_misconfigured',
          reason: 'APP_PIN secret missing or not 6 digits',
        }),
      )
      throw new Error(
        'APP_PIN 6 digit belum dikonfigurasi pada server. Jalankan `wrangler secret put APP_PIN` atau isi di `.env`.',
      )
    }

    const clientIp = getClientIp()
    const ipHash = await sha256Hex(`warkop99-ip|${clientIp}`)
    const now = new Date()

    // Check rate-limit lockout state
    const [attempt] = await db
      .select()
      .from(pinLoginAttempts)
      .where(eq(pinLoginAttempts.ipHash, ipHash))
      .limit(1)

    if (attempt?.lockedUntil && attempt.lockedUntil.getTime() > now.getTime()) {
      const remainingMinutes = Math.max(
        1,
        Math.ceil((attempt.lockedUntil.getTime() - now.getTime()) / 60_000),
      )
      console.warn(
        JSON.stringify({
          event: 'pin_login_locked',
          ipHashPrefix: ipHash.slice(0, 12),
          remainingMinutes,
        }),
      )
      throw new Error(
        `Terlalu banyak percobaan PIN salah. Silakan coba lagi dalam ${remainingMinutes} menit.`,
      )
    }

    const isMatch = await verifySecretTimingSafe(data.pin, expectedPin)

    if (!isMatch) {
      const prevCount =
        attempt?.lockedUntil && attempt.lockedUntil.getTime() <= now.getTime()
          ? 0
          : (attempt?.failedCount ?? 0)
      const nextCount = prevCount + 1
      const lockedUntil =
        nextCount >= MAX_FAILED_ATTEMPTS
          ? new Date(now.getTime() + LOCKOUT_DURATION_MS)
          : null

      await db
        .insert(pinLoginAttempts)
        .values({
          ipHash,
          failedCount: nextCount,
          lockedUntil,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: pinLoginAttempts.ipHash,
          set: {
            failedCount: nextCount,
            lockedUntil,
            updatedAt: now,
          },
        })

      console.warn(
        JSON.stringify({
          event: 'pin_login_failed',
          ipHashPrefix: ipHash.slice(0, 12),
          failedCount: nextCount,
          locked: lockedUntil !== null,
        }),
      )

      if (lockedUntil) {
        throw new Error(
          'PIN salah 5 kali berturut-turut. Akses dikunci sementara selama 15 menit.',
        )
      }

      const remaining = MAX_FAILED_ATTEMPTS - nextCount
      throw new Error(
        `PIN salah. Sisa ${remaining} percobaan sebelum dikunci sementara.`,
      )
    }

    // Success: clear rate-limit record, rotate session cookie, log event
    if (attempt) {
      await db
        .delete(pinLoginAttempts)
        .where(eq(pinLoginAttempts.ipHash, ipHash))
    }

    clearPinSessionCookie()
    const token = await createSessionToken(expectedPin)
    setPinSessionCookie(token)

    console.log(
      JSON.stringify({
        event: 'pin_login_success',
        ipHashPrefix: ipHash.slice(0, 12),
      }),
    )

    return { authenticated: true }
  })

export const logoutPin = createServerFn({ method: 'POST' }).handler(
  async () => {
    assertSameOriginPost()
    clearPinSessionCookie()
    console.log(JSON.stringify({ event: 'pin_logout' }))
    return { authenticated: false }
  },
)
