import { createApp } from '../server/app.js'
import { connectPostgres, initialize } from '../server/database.js'

let handler

export default {
  async fetch(request) {
    const { DATABASE_URL, GATHERING_ADMIN_KEY, BLOB_READ_WRITE_TOKEN } = process.env
    if (!DATABASE_URL) {
      return Response.json({ error: 'يلزم إعداد اتصال قاعدة البيانات لتشغيل التطبيق.' }, { status: 503 })
    }

    if (!handler) {
      const db = connectPostgres(DATABASE_URL)
      handler = createApp({ db: () => initialize(db, true), legacyKey: GATHERING_ADMIN_KEY, blobToken: BLOB_READ_WRITE_TOKEN })
    }
    return handler(request)
  },
}
