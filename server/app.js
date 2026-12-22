import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { day, reserveOutingSlug, token } from './database.js'
import { createStorage, mediaTypes } from './storage.js'

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const invalid = () => new HttpError(400, 'تأكّد من البيانات المدخلة وجرب مرة ثانية.')
const missing = () => new HttpError(404, 'الرابط أو العنصر المطلوب غير متوفر.')
const forbidden = () => new HttpError(403, 'هذا الإجراء يحتاج صلاحية الإدارة.')
const conflict = () => new HttpError(409, 'الكمية المتاحة تغيّرت. راجع القائمة وجرب مرة ثانية.')

function string(value, max, required = true) {
  if (typeof value !== 'string') throw invalid()
  const result = value.trim()
  if ((required && !result) || result.length > max) throw invalid()
  return result
}

function integer(value, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) throw invalid()
  return value
}

function oneOf(value, allowed) {
  if (!allowed.includes(value)) throw invalid()
  return value
}

function dateInput(value) {
  if (!/^20\d\d-\d\d-\d\d$/.test(value)) throw invalid()
  const date = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== value) throw invalid()
  return value
}

function timeInput(value) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) throw invalid()
  return value
}

function googleMapsUrl(value) {
  const input = string(value ?? '', 2048, false)
  if (!input) return ''

  const url = URL.parse(input)
  const badLink = new HttpError(400, 'أدخل رابط مشاركة صالح من خرائط Google.')
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port) throw badLink

  const { hostname, pathname } = url
  const mapsPath = /^\/maps(?:\/|$)/.test(pathname)
  const googleHost = /^(?:www\.)?google\.com(?:\.sa)?$/.test(hostname)
  const mapsHost = /^maps\.google\.com(?:\.sa)?$/.test(hostname)
  const shortLink = hostname === 'maps.app.goo.gl' && /^\/[\w-]+\/?$/.test(pathname)
  const legacyLink = hostname === 'goo.gl' && /^\/maps\/[\w-]+\/?$/.test(pathname)
  if (shortLink || legacyLink || (googleHost && mapsPath) || (mapsHost && (mapsPath || pathname === '/'))) return url.href
  throw badLink
}

const tokenPattern = /^[a-f0-9]{48}$/
const slugPattern = /^\d{4}-\d{2}-\d{2}-[\p{L}\p{N}-]{1,80}$/u
const idPattern = /^[a-f0-9-]{36}$/
const outingFields = 'outings.token, outing_slugs.slug, title, date::text AS date, to_char(time, \'HH24:MI\') AS time, location, notes'
const outingsWithSlug = 'outings LEFT JOIN outing_slugs ON outing_slugs.outing_token = outings.token'
const defaultSupplies = ['ماي شرب', 'ماي غسيل وصابون', 'شاي', 'قهوة', 'حلا', 'اغراض الطبخ']

async function findOuting(db, reference, allowSlug = false) {
  let match
  if (tokenPattern.test(reference)) match = 'outings.token = $1'
  else if (allowSlug && slugPattern.test(reference)) match = 'outing_slugs.slug = $1 OR outing_slugs.legacy_slug = $1'
  else if (allowSlug && /^\d{4}-\d{2}-\d{2}-?$/.test(reference)) {
    // WhatsApp sometimes linked only the date. Never guess between old links, even deleted ones.
    const { rows } = await db.query('SELECT outing_token FROM outing_slugs WHERE legacy_slug LIKE $1 LIMIT 2',
      [reference.slice(0, 10) + '-%'])
    if (rows.length !== 1 || !rows[0].outing_token) throw missing()
    return findOuting(db, rows[0].outing_token)
  } else throw missing()
  const { rows: [outing] } = await db.query(`SELECT ${outingFields}, map_url, owner_visitor FROM ${outingsWithSlug} WHERE ${match}`, [reference])
  if (!outing) throw missing()
  return { ...outing, past: outing.date < day() }
}

async function summary(db, { admin, local, legacyLogin }) {
  const today = day()
  const { rows } = await db.query(`
    SELECT ${outingFields},
      (SELECT count(*)::int FROM attendance WHERE outing_token = outings.token AND status = 'yes')
        + (SELECT count(*)::int FROM guests WHERE outing_token = outings.token) AS attendees,
      (SELECT count(*)::int FROM media WHERE outing_token = outings.token AND ready) AS photos
    FROM ${outingsWithSlug} ORDER BY date, time, created_at
  `)
  return {
    admin, demo: local, today, legacyLogin,
    upcoming: rows.filter((outing) => outing.date >= today),
    archive: rows.filter((outing) => outing.date < today).reverse(),
  }
}

async function detail(db, { owner_visitor: _owner, ...outing }, visitor, admin) {
  const { rows: items } = await db.query(`
    SELECT items.id, items.title, items.kind, items.priority, items.quantity,
      COALESCE(json_agg(json_build_object('id', assignments.id, 'name', assignments.name,
        'quantity', assignments.quantity, 'mine', COALESCE(assignments.visitor = $2, false)) ORDER BY assignments.name, assignments.id)
        FILTER (WHERE assignments.id IS NOT NULL), '[]'::json) AS assignments
    FROM items LEFT JOIN assignments ON items.id = assignments.item_id
    WHERE items.outing_token = $1 GROUP BY items.id ORDER BY items.sort_order
  `, [outing.token, visitor])
  const { rows: attendance } = await db.query(`
    SELECT name, status, visitor = $2 AS mine, NULL AS guest_id, false AS can_remove, responded_at
    FROM attendance WHERE outing_token = $1
    UNION ALL
    SELECT name, 'yes', false, id, (added_by = $2 OR $3::boolean) AND NOT $4::boolean, added_at
    FROM guests WHERE outing_token = $1
    ORDER BY responded_at ASC NULLS FIRST, name, guest_id
  `, [outing.token, visitor, admin, outing.past])
  const { rows: media } = await db.query('SELECT id, filename, mime FROM media WHERE outing_token = $1 AND ready ORDER BY created_at DESC', [outing.token])
  return { outing, items, media, attendance, admin }
}

async function saveOuting(db, data, { visitor, admin }) {
  const existing = data.outing ? await findOuting(db, data.outing) : null
  if (existing && !admin && existing.owner_visitor !== visitor) throw forbidden()

  const title = string(data.title, 90)
  const date = dateInput(data.date)
  const values = [title, date, timeInput(data.time), string(data.location, 140), string(data.notes ?? '', 500, false)]
  const mapUrl = data.map_url === undefined ? null : googleMapsUrl(data.map_url)
  if (existing) {
    await db.query('UPDATE outings SET title=$1, date=$2, time=$3, location=$4, notes=$5, map_url=COALESCE($6, map_url) WHERE token=$7', [...values, mapUrl, existing.token])
    return { token: existing.token, slug: existing.slug }
  }

  const outingToken = token()
  const slug = await db.transaction(async (tx) => {
    await tx.query('INSERT INTO outings (title, date, time, location, notes, map_url, token, owner_visitor) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [...values, mapUrl ?? '', outingToken, visitor])
    if (data.copyFrom) {
      const source = await findOuting(tx, data.copyFrom)
      await tx.query(`
        INSERT INTO items (id, outing_token, title, kind, priority, quantity)
        SELECT gen_random_uuid()::text, $1, title, kind, priority, quantity
        FROM items WHERE outing_token = $2 ORDER BY sort_order
      `, [outingToken, source.token])
    }
    await tx.query(`
      INSERT INTO items (id, outing_token, title, kind, quantity)
      SELECT gen_random_uuid()::text, $1, supply.title, 'supply', 1
      FROM unnest($2::text[]) WITH ORDINALITY AS supply(title, position)
      WHERE NOT EXISTS (
        SELECT 1 FROM items WHERE outing_token = $1 AND kind = 'supply' AND title = supply.title
      )
      ORDER BY supply.position
    `, [outingToken, defaultSupplies])
    return reserveOutingSlug(tx, { token: outingToken, title, date })
  })
  return { token: outingToken, slug }
}

async function removeOuting(db, outingToken, visitor, admin) {
  if (!tokenPattern.test(outingToken)) throw missing()
  await db.transaction(async (tx) => {
    const { rows: [outing] } = await tx.query('SELECT owner_visitor FROM outings WHERE token = $1 FOR UPDATE', [outingToken])
    if (!outing) return
    if (!admin && outing.owner_visitor !== visitor) throw forbidden()

    // Recheck after previously issued upload URLs and in-flight uploads have had time to finish.
    await tx.query(`INSERT INTO media_deletions (id, outing_token, mime, recheck_at)
      SELECT id, outing_token, mime, now() + interval '10 minutes' FROM media WHERE outing_token = $1`, [outingToken])
    await tx.query('DELETE FROM outings WHERE token = $1', [outingToken])
  })
}

async function purgeDeletedMedia(db, storage) {
  await db.transaction(async (tx) => {
    const { rows } = await tx.query(`SELECT id, outing_token, mime FROM media_deletions
      WHERE due_at <= now() ORDER BY due_at LIMIT 25 FOR UPDATE SKIP LOCKED`)
    if (!rows.length) return
    await storage.remove(rows)
    const ids = rows.map((media) => media.id)
    await tx.query('DELETE FROM media_deletions WHERE id = ANY($1::text[]) AND recheck_at IS NULL', [ids])
    await tx.query('UPDATE media_deletions SET due_at = recheck_at, recheck_at = NULL WHERE id = ANY($1::text[])', [ids])
  })
}

async function lockItem(tx, outing, id) {
  const { rows: [item] } = await tx.query('SELECT id, kind, priority, quantity FROM items WHERE outing_token = $1 AND id = $2 FOR UPDATE', [outing.token, id])
  if (!item) throw missing()
  return item
}

async function assignedQuantity(tx, id, except = '') {
  const { rows: [{ total }] } = await tx.query('SELECT COALESCE(sum(quantity), 0)::int AS total FROM assignments WHERE item_id = $1 AND id <> $2', [id, except])
  return total
}

async function saveItem(db, outing, data) {
  const title = string(data.title, 90)
  const kind = data.kind === undefined ? undefined : oneOf(data.kind, ['supply', 'role'])
  let priority = data.priority
  if (priority === '') priority = null
  if (priority != null) oneOf(priority, ['essential', 'extra'])
  const quantity = integer(data.quantity, 1, 99)
  if (!data.id) {
    await db.query('INSERT INTO items (id, outing_token, title, kind, priority, quantity) VALUES ($1,$2,$3,$4,$5,$6)',
      [randomUUID(), outing.token, title, kind ?? 'supply', priority ?? null, quantity])
    return
  }
  await db.transaction(async (tx) => {
    const item = await lockItem(tx, outing, data.id)
    if (quantity < await assignedQuantity(tx, item.id)) throw conflict()
    await tx.query('UPDATE items SET title = $1, kind = $2, priority = $3, quantity = $4 WHERE id = $5',
      [title, kind ?? item.kind, priority === undefined ? item.priority : priority, quantity, item.id])
  })
}

async function setAssignment(db, outing, data, visitor, admin) {
  const managed = data.managed === true
  if (managed && !admin) throw forbidden()
  const quantity = integer(data.quantity, 0, 99)
  const name = quantity ? string(data.name, 60) : ''

  await db.transaction(async (tx) => {
    const item = await lockItem(tx, outing, data.item)
    const { rows: [existing] } = await tx.query(`SELECT id FROM assignments
      WHERE item_id = $1 AND id = $2 AND ($3::boolean OR visitor = $4)`, [item.id, data.assignment ?? '', managed, visitor])
    if (data.assignment && !existing) throw missing()
    if (quantity && !managed) {
      const { rows: [duplicate] } = await tx.query(`SELECT 1 FROM assignments
        WHERE item_id = $1 AND visitor = $2 AND lower(name) = lower($3) AND id <> $4`, [item.id, visitor, name, existing?.id ?? ''])
      if (duplicate) throw new HttpError(409, 'هذا الاسم مسجّل على الغرض. اختر الاسم من القائمة لتعديل كميته.')
    }
    if (quantity > item.quantity - await assignedQuantity(tx, item.id, existing?.id)) throw conflict()
    if (!quantity) {
      if (existing) await tx.query('DELETE FROM assignments WHERE id = $1', [existing.id])
    } else if (existing) {
      await tx.query('UPDATE assignments SET name = $1, quantity = $2 WHERE id = $3', [name, quantity, existing.id])
    } else {
      await tx.query('INSERT INTO assignments (id, item_id, visitor, name, quantity) VALUES ($1,$2,$3,$4,$5)', [randomUUID(), item.id, managed ? null : visitor, name, quantity])
    }
  })
}

async function findMedia(db, outing, id) {
  if (!idPattern.test(id)) throw missing()
  const { rows: [media] } = await db.query('SELECT * FROM media WHERE outing_token = $1 AND id = $2', [outing.token, id])
  if (!media) throw missing()
  return media
}

const cookieMaxAge = 60 * 60 * 24 * 365

export function createApp({ db, local = false, legacyKey = local ? 'local-demo' : '', mediaRoot, blobToken }) {
  const storage = createStorage({ mediaRoot, blobToken })
  let connected
  let nextCleanup = 0
  async function cleanup(database, immediate = false) {
    if ((!local && !blobToken) || (!immediate && Date.now() < nextCleanup)) return
    nextCleanup = Date.now() + 30_000
    try {
      await purgeDeletedMedia(database, storage)
    } catch (error) {
      console.error('Gathering media cleanup failed', error.code || error.name)
    }
  }

  const connect = () => {
    connected ??= Promise.resolve().then(() => typeof db === 'function' ? db() : db).catch((error) => {
      connected = undefined
      throw error
    })
    return connected
  }
  const legacyLogin = legacyKey.length >= 24
  const adminCookie = local || legacyLogin ? createHmac('sha256', legacyKey).update('organizer').digest('hex') : ''
  const digest = (value) => createHash('sha256').update(value).digest()
  const equal = (left, right) => timingSafeEqual(digest(left), digest(right))

  return async function handle(request) {
    const headers = new Headers({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' })
    const url = new URL(request.url)
    const op = url.searchParams.get('op')
    const cookies = new Map((request.headers.get('cookie') || '').split(';').map((cookie) => cookie.trim().split('=', 2)))
    const setCookie = (name, value, maxAge = cookieMaxAge) => headers.append('Set-Cookie',
      `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${local ? '' : '; Secure'}`)
    const json = (value, status = 200) => Response.json(value, { status, headers })
    const visitor = idPattern.test(cookies.get('gathering_visitor')) ? cookies.get('gathering_visitor') : randomUUID()
    if (visitor !== cookies.get('gathering_visitor')) setCookie('gathering_visitor', visitor)

    try {
      const origin = request.headers.get('origin')
      if (request.method !== 'GET' && origin && origin !== url.origin) throw forbidden()
      const database = await connect()
      let admin = Boolean(adminCookie) && equal(cookies.get('gathering_admin') || '', adminCookie)
      const getSummary = () => summary(database, { admin, local, legacyLogin })

      if (request.method === 'GET' && op === 'bootstrap') {
        if (local && url.searchParams.get('demo') === '1' && !admin) {
          admin = true
          setCookie('gathering_admin', adminCookie)
        }
        await cleanup(database)
        return json(await getSummary())
      }

      if (request.method === 'GET' && op === 'outing') {
        const outing = await findOuting(database, url.searchParams.get('outing'), true)
        return json(await detail(database, outing, visitor, admin || outing.owner_visitor === visitor))
      }

      if ((request.method === 'GET' && op === 'file') || (local && request.method === 'PUT' && op === 'uploadFile')) {
        const outing = await findOuting(database, url.searchParams.get('outing'))
        const media = await findMedia(database, outing, url.searchParams.get('id'))
        if (op === 'file') {
          if (!media.ready) throw missing()
          const file = await storage.read(media, request.headers.get('range'))
          for (const [name, value] of headers) file.headers.set(name, value)
          return file
        }
        if (media.visitor !== visitor || media.ready) throw forbidden()
        if (Number(request.headers.get('content-length')) !== media.size || request.headers.get('content-type') !== media.mime) throw invalid()
        const bytes = Buffer.from(await request.arrayBuffer())
        if (bytes.length !== media.size) throw invalid()
        await storage.put(media, bytes)
        return json({ ok: true })
      }

      if (request.method !== 'POST') throw missing()
      const data = await request.json().catch(() => { throw invalid() })
      if (!data || typeof data !== 'object') throw invalid()

      if (op === 'login') {
        if (!legacyLogin || !equal(string(data.key, 256), legacyKey)) throw forbidden()
        admin = true
        setCookie('gathering_admin', adminCookie)
        return json(await getSummary())
      }
      if (op === 'saveOuting') {
        return json(await saveOuting(database, data, { visitor, admin }))
      }
      if (op === 'removeOuting') {
        await removeOuting(database, data.outing, visitor, admin)
        await cleanup(database, true)
        return json({ ok: true })
      }

      const outing = await findOuting(database, data.outing)
      const canManage = admin || outing.owner_visitor === visitor
      if (outing.past && ['attendance', 'addGuest', 'removeGuest'].includes(op)) {
        throw new HttpError(409, 'انتهت الطلعة وأُغلق تسجيل الحضور.')
      }
      switch (op) {
        case 'attendance': {
          const name = string(data.name, 60)
          const status = oneOf(data.status, ['yes', 'no'])
          await database.query(`INSERT INTO attendance (outing_token, visitor, name, status) VALUES ($1,$2,$3,$4)
            ON CONFLICT (outing_token, visitor) DO UPDATE SET name = excluded.name, status = excluded.status,
              responded_at = CASE WHEN attendance.status <> excluded.status THEN excluded.responded_at
                                  ELSE attendance.responded_at END`, [outing.token, visitor, name, status])
          break
        }
        case 'addGuest':
          await database.query('INSERT INTO guests (id, outing_token, added_by, name) VALUES ($1,$2,$3,$4)',
            [randomUUID(), outing.token, visitor, string(data.name, 60)])
          break
        case 'removeGuest': {
          const { rows } = await database.query(`DELETE FROM guests WHERE outing_token = $1 AND id = $2
            AND (added_by = $3 OR $4::boolean) RETURNING id`, [outing.token, data.id, visitor, canManage])
          if (!rows.length) throw missing()
          break
        }
        case 'saveItem':
          await saveItem(database, outing, data)
          break
        case 'removeItem':
          await database.query('DELETE FROM items WHERE outing_token = $1 AND id = $2', [outing.token, data.id])
          break
        case 'assignment':
          await setAssignment(database, outing, data, visitor, canManage)
          break
        case 'prepareUpload': {
          if (!local && !blobToken) throw new HttpError(503, 'تخزين الصور والمقاطع يحتاج إعداد من المنظّم.')
          const mime = oneOf(data.mime, Object.keys(mediaTypes))
          const maxSize = (mime.startsWith('image/') ? 15 : 80) * 1024 * 1024
          const size = integer(data.size, 1, maxSize)
          const filename = string(data.filename, 240)
          const id = string(data.id, 36)
          if (!idPattern.test(id)) throw invalid()
          const { rows: [inserted] } = await database.query(`
            INSERT INTO media (id, outing_token, visitor, filename, mime, size) VALUES ($1,$2,$3,$4,$5,$6)
            ON CONFLICT (id) DO NOTHING RETURNING *`, [id, outing.token, visitor, filename, mime, size])
          const media = inserted || await findMedia(database, outing, id)
          if (media.visitor !== visitor || media.filename !== filename || media.mime !== mime || media.size !== size) throw forbidden()
          const alreadyUploaded = !inserted && (media.ready || await storage.confirmed(media))
          return json({ id, uploadUrl: alreadyUploaded ? null : await storage.uploadUrl(media) })
        }
        case 'completeUpload': {
          const media = await findMedia(database, outing, data.id)
          if (media.visitor !== visitor) throw forbidden()
          if (!media.ready) {
            if (!await storage.confirmed(media)) throw new HttpError(400, 'الملف ما اكتمل رفعه. جرّب رفعه مرة ثانية.')
            await database.query('UPDATE media SET ready = true WHERE id = $1', [media.id])
          }
          break
        }
        default:
          throw missing()
      }
      return json(await detail(database, outing, visitor, canManage))
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status)
      console.error('Gathering request failed', op, error.code || error.name)
      return json({ error: 'صار خطأ مؤقت. جرب مرة ثانية.' }, 500)
    }
  }
}
