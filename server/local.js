import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { initialize, seedDemo } from './database.js'
import { createApp } from './app.js'

export async function createLocalApp() {
  const root = resolve(process.env.GATHERING_LOCAL_DIR || '.local-data')
  await mkdir(root, { recursive: true })
  const db = await initialize(new PGlite(resolve(root, 'postgres')))
  await seedDemo(db)
  return createApp({ db, local: true, mediaRoot: resolve(root, 'media') })
}
