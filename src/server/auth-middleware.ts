import { createMiddleware } from '@tanstack/react-start'
import { isRequestAuthenticated } from './auth-core'

export const requirePinAuth = createMiddleware({ type: 'function' }).server(
  async ({ next }) => {
    const authenticated = await isRequestAuthenticated()
    if (!authenticated) {
      throw new Error('Sesi terkunci. Silakan masukkan PIN 6 digit terlebih dahulu.')
    }
    return next()
  },
)
