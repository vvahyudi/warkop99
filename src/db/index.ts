import { neon } from '@neondatabase/serverless'
import { drizzle, type NeonHttpDatabase } from 'drizzle-orm/neon-http'
import * as schema from './schema'

/**
 * Creates a stateless Neon HTTP Drizzle client per call using per-request
 * process.env.DATABASE_URL (populated via nodejs_compat on Cloudflare Workers
 * and via .env in local Bun CLI scripts). Avoids module-level mutable state.
 */
export function getDb(): NeonHttpDatabase<typeof schema> {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) {
    throw new Error(
      'DATABASE_URL environment variable is not set. Configure your Neon PostgreSQL connection string in .env (local) or via `wrangler secret put DATABASE_URL` (Cloudflare Workers).',
    )
  }

  const sql = neon(databaseUrl)
  return drizzle(sql, { schema })
}

export const db = new Proxy({} as NeonHttpDatabase<typeof schema>, {
  get(_target, prop, receiver) {
    const instance = getDb()
    const value = Reflect.get(instance, prop, receiver)
    return typeof value === 'function' ? value.bind(instance) : value
  },
})
