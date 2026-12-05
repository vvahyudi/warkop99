import {
  deleteCookie,
  getCookie,
  getRequest,
  getRequestHeader,
  getRequestUrl,
  setCookie,
} from '@tanstack/react-start/server'

const HTTPS_COOKIE_NAME = '__Host-warkop99_pin'
const LOCAL_COOKIE_NAME = 'warkop99_pin'
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7 // 7 days

interface SessionPayload {
  v: 1
  sid: string
  iat: number
  exp: number
}

function toBytes(text: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(text)
  const buf = new Uint8Array(new ArrayBuffer(encoded.byteLength))
  buf.set(encoded)
  return buf
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded =
      input.replace(/-/g, '+').replace(/_/g, '/') +
      '='.repeat((4 - (input.length % 4)) % 4)
    const binary = atob(padded)
    const out = new Uint8Array(new ArrayBuffer(binary.length))
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i)
    }
    return out
  } catch {
    return null
  }
}

export function getConfiguredPin(): string | null {
  const raw = process.env.APP_PIN?.trim()
  if (!raw || !/^\d{6}$/.test(raw)) {
    return null
  }
  return raw
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', toBytes(input))
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Constant-time secret comparison using SHA-256 fixed-length digests +
 * Web Crypto timingSafeEqual (with constant-time XOR fallback for runtimes without it).
 */
export async function verifySecretTimingSafe(
  provided: string,
  expected: string,
): Promise<boolean> {
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', toBytes(provided)),
    crypto.subtle.digest('SHA-256', toBytes(expected)),
  ])

  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (a: ArrayBuffer, b: ArrayBuffer) => boolean
  }

  if (typeof subtle.timingSafeEqual === 'function') {
    return subtle.timingSafeEqual(providedHash, expectedHash)
  }

  const a = new Uint8Array(providedHash)
  const b = new Uint8Array(expectedHash)
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i]
  }
  return diff === 0
}

async function getSigningKey(pin: string): Promise<CryptoKey> {
  // Rotating APP_PIN automatically invalidates all existing session cookies.
  const secretMaterial = [
    process.env.AUTH_SECRET ?? '',
    'warkop99-pin-session-v1',
    pin,
    process.env.DATABASE_URL ?? '',
  ].join('|')

  const keyDigest = await crypto.subtle.digest('SHA-256', toBytes(secretMaterial))
  return crypto.subtle.importKey(
    'raw',
    keyDigest,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

export async function createSessionToken(pin: string): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000)
  const payload: SessionPayload = {
    v: 1,
    sid: crypto.randomUUID(),
    iat: nowSec,
    exp: nowSec + SESSION_MAX_AGE_SECONDS,
  }
  const payloadB64 = bytesToBase64Url(toBytes(JSON.stringify(payload)))
  const key = await getSigningKey(pin)
  const signature = await crypto.subtle.sign('HMAC', key, toBytes(payloadB64))
  const sigB64 = bytesToBase64Url(new Uint8Array(signature))
  return `${payloadB64}.${sigB64}`
}

export async function verifySessionToken(
  token: string,
  pin: string,
): Promise<SessionPayload | null> {
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [payloadB64, sigB64] = parts
  if (!payloadB64 || !sigB64) return null

  const sigBytes = base64UrlToBytes(sigB64)
  if (!sigBytes) return null

  const key = await getSigningKey(pin)
  const validSig = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes,
    toBytes(payloadB64),
  )
  if (!validSig) return null

  const payloadBytes = base64UrlToBytes(payloadB64)
  if (!payloadBytes) return null

  try {
    const parsed = JSON.parse(
      new TextDecoder().decode(payloadBytes),
    ) as Partial<SessionPayload>
    const nowSec = Math.floor(Date.now() / 1000)
    if (
      parsed.v !== 1 ||
      typeof parsed.sid !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= nowSec
    ) {
      return null
    }
    return parsed as SessionPayload
  } catch {
    return null
  }
}

function isHttpsRequest(): boolean {
  try {
    const forwardedProto = getRequestHeader('x-forwarded-proto')
    if (forwardedProto?.split(',')[0]?.trim().toLowerCase() === 'https') {
      return true
    }
    return getRequestUrl().protocol === 'https:'
  } catch {
    return true
  }
}

export function setPinSessionCookie(token: string) {
  const secure = isHttpsRequest()
  const name = secure ? HTTPS_COOKIE_NAME : LOCAL_COOKIE_NAME
  setCookie(name, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  })
}

export function clearPinSessionCookie() {
  deleteCookie(HTTPS_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
  })
  deleteCookie(LOCAL_COOKIE_NAME, {
    httpOnly: true,
    secure: false,
    sameSite: 'lax',
    path: '/',
  })
}

export function readPinSessionCookie(): string | null {
  const httpsCookie = getCookie(HTTPS_COOKIE_NAME)
  if (httpsCookie) return httpsCookie
  if (!isHttpsRequest()) {
    return getCookie(LOCAL_COOKIE_NAME) ?? null
  }
  return null
}

export async function isRequestAuthenticated(): Promise<boolean> {
  const pin = getConfiguredPin()
  if (!pin) return false
  const token = readPinSessionCookie()
  if (!token) return false
  const payload = await verifySessionToken(token, pin)
  return payload !== null
}

export function assertSameOriginPost() {
  const req = getRequest()
  if (req.method === 'GET' || req.method === 'HEAD') return
  const origin = req.headers.get('origin')
  if (!origin) return
  try {
    const expectedOrigin = getRequestUrl().origin
    if (new URL(origin).origin !== expectedOrigin) {
      throw new Error('Permintaan ditolak (Origin tidak valid).')
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('Origin tidak valid')) {
      throw err
    }
    throw new Error('Permintaan ditolak (Origin tidak valid).')
  }
}

export function getClientIp(): string {
  const cfIp = getRequestHeader('cf-connecting-ip')?.trim()
  if (cfIp) return cfIp
  const xff = getRequestHeader('x-forwarded-for')?.split(',')[0]?.trim()
  if (xff) return xff
  return 'local-client'
}
