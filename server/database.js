import { randomBytes, randomUUID } from 'node:crypto'
import pg from 'pg'

const schema = `
  CREATE TABLE IF NOT EXISTS outings (
    token text PRIMARY KEY,
    title text NOT NULL,
    date date NOT NULL,
    time time NOT NULL,
    location text NOT NULL,
    notes text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  );
  ALTER TABLE outings ADD COLUMN IF NOT EXISTS map_url text NOT NULL DEFAULT '';
  ALTER TABLE outings ADD COLUMN IF NOT EXISTS owner_visitor text;
  CREATE TABLE IF NOT EXISTS outing_slugs (
    slug text PRIMARY KEY,
    outing_token text UNIQUE REFERENCES outings(token) ON DELETE SET NULL
  );
  ALTER TABLE outing_slugs ADD COLUMN IF NOT EXISTS legacy_slug text UNIQUE;
  CREATE TABLE IF NOT EXISTS items (
    id text PRIMARY KEY,
    outing_token text NOT NULL REFERENCES outings(token) ON DELETE CASCADE,
    title text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('supply', 'role')),
    quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
    sort_order bigint GENERATED ALWAYS AS IDENTITY
  );
  ALTER TABLE items ADD COLUMN IF NOT EXISTS priority text CHECK (priority IN ('essential', 'extra'));
  CREATE TABLE IF NOT EXISTS assignments (
    id text PRIMARY KEY,
    item_id text NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    visitor text,
    name text NOT NULL,
    quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99)
  );
  ALTER TABLE assignments DROP CONSTRAINT IF EXISTS assignments_item_id_visitor_key;
  CREATE TABLE IF NOT EXISTS attendance (
    outing_token text NOT NULL REFERENCES outings(token) ON DELETE CASCADE,
    visitor text NOT NULL,
    name text NOT NULL,
    status text NOT NULL CHECK (status IN ('yes', 'no')),
    PRIMARY KEY (outing_token, visitor)
  );
  CREATE TABLE IF NOT EXISTS guests (
    id text PRIMARY KEY,
    outing_token text NOT NULL REFERENCES outings(token) ON DELETE CASCADE,
    added_by text NOT NULL,
    name text NOT NULL
  );
  -- Leave earlier responses undated and timestamp only new entries.
  ALTER TABLE attendance ADD COLUMN IF NOT EXISTS responded_at timestamptz;
  ALTER TABLE attendance ALTER COLUMN responded_at SET DEFAULT now();
  ALTER TABLE guests ADD COLUMN IF NOT EXISTS added_at timestamptz;
  ALTER TABLE guests ALTER COLUMN added_at SET DEFAULT now();
  CREATE INDEX IF NOT EXISTS guests_outing_idx ON guests (outing_token);
  CREATE TABLE IF NOT EXISTS media (
    id text PRIMARY KEY,
    outing_token text NOT NULL REFERENCES outings(token) ON DELETE CASCADE,
    visitor text NOT NULL,
    filename text NOT NULL,
    mime text NOT NULL,
    size integer NOT NULL,
    ready boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS media_deletions (
    id text PRIMARY KEY,
    outing_token text NOT NULL,
    mime text NOT NULL,
    due_at timestamptz NOT NULL DEFAULT now(),
    recheck_at timestamptz
  );
  CREATE INDEX IF NOT EXISTS items_outing_idx ON items (outing_token);
  CREATE INDEX IF NOT EXISTS assignments_item_visitor_idx ON assignments (item_id, visitor);
  CREATE INDEX IF NOT EXISTS media_outing_idx ON media (outing_token);
  CREATE INDEX IF NOT EXISTS media_deletions_due_idx ON media_deletions (due_at);
  CREATE INDEX IF NOT EXISTS outings_owner_idx ON outings (owner_visitor);
`

export const token = () => randomBytes(24).toString('hex')

export async function reserveOutingSlug(tx, { token, title = '', date, legacySlug }) {
  const words = title.normalize('NFKC').toLowerCase().replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
  const shortTitle = /^[a-z0-9-]+$/.test(words) ? words.slice(0, 60).replace(/-$/, '') : ''
  const base = shortTitle ? `${date}-${shortTitle}` : date
  let slug = shortTitle ? base : `${base}-1`
  let suffix = 2

  while (true) {
    const { rows } = legacySlug
      ? await tx.query(`UPDATE outing_slugs SET legacy_slug = slug, slug = $1
          WHERE slug = $2 AND NOT EXISTS (SELECT 1 FROM outing_slugs WHERE slug = $1) RETURNING slug`, [slug, legacySlug])
      : await tx.query(`INSERT INTO outing_slugs (slug, outing_token) VALUES ($1, $2)
          ON CONFLICT (slug) DO NOTHING RETURNING slug`, [slug, token])
    if (rows.length) return slug
    slug = `${base}-${suffix++}`
  }
}

export function day(offset = 0) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date())
  const date = new Date(`${parts}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

export function connectPostgres(connectionString) {
  const pool = new pg.Pool({ connectionString, max: 4, connectionTimeoutMillis: 8_000 })
  pool.on('error', (error) => console.error('Idle database connection failed', error.code))
  return {
    query: (statement, values) => pool.query(statement, values),
    exec: (statement) => pool.query(statement),
    async transaction(work) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const result = await work(client)
        await client.query('COMMIT')
        return result
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {})
        throw error
      } finally {
        client.release()
      }
    },
  }
}

export async function initialize(db, shared = false) {
  await db.transaction(async (tx) => {
    if (shared) await tx.query('SELECT pg_advisory_xact_lock(561275031)')
    if (shared) await tx.query(schema)
    else await tx.exec(schema)
    // Keep the original date and full link, even if the outing has since been rescheduled.
    const { rows: legacy } = await tx.query(`SELECT slug FROM outing_slugs
      WHERE slug COLLATE "C" ~ '[^a-z0-9-]' AND legacy_slug IS NULL ORDER BY slug`)
    for (const { slug } of legacy) await reserveOutingSlug(tx, { date: slug.slice(0, 10), legacySlug: slug })
    const { rows } = await tx.query(`SELECT o.token, o.title, o.date::text AS date FROM outings o
      LEFT JOIN outing_slugs s ON s.outing_token = o.token WHERE s.slug IS NULL ORDER BY o.created_at, o.token`)
    for (const outing of rows) await reserveOutingSlug(tx, outing)
  })
  return db
}

export async function seedDemo(db) {
  const existing = await db.query('SELECT token FROM outings LIMIT 1')
  if (existing.rows.length) return

  const weekday = new Date(`${day()}T12:00:00Z`).getUTCDay()
  const nextThursday = (4 - weekday + 7) % 7 || 7
  const outings = [
    [token(), 'طلعة الخميس', day(nextThursday), '17:00', 'استراحة النخيل', 'اللي يقدر يجي بدري يساعدنا في ترتيب الجلسة.'],
    [token(), 'طلعة الخميس', day(nextThursday - 14), '17:00', 'استراحة النخيل', ''],
    [token(), 'طلعة البر', day(nextThursday - 21), '16:00', 'الثمامة', ''],
  ]
  const list = [
    ['مويه الشرب', 'supply', 3, [['محمد', 1]]],
    ['فرش الجلسة', 'supply', 4, [['راشد', 2], ['سعد', 1]]],
    ['فحم وحطب', 'supply', 1, []],
    ['شاي وقهوة', 'supply', 1, [['عبدالله', 1]]],
    ['رز ودجاج', 'supply', 1, [['خالد', 1]]],
    ['مستلزمات السفرة', 'supply', 1, []],
    ['تجهيز القهوة', 'role', 1, [['سعد', 1]]],
    ['ترتيب الجلسة', 'role', 1, []],
  ]

  await db.transaction(async (tx) => {
    for (const outing of outings) {
      await tx.query('INSERT INTO outings (token, title, date, time, location, notes) VALUES ($1, $2, $3, $4, $5, $6)', outing)
      const [outingToken, title, date] = outing
      await reserveOutingSlug(tx, { token: outingToken, title, date })
    }
    for (const [title, kind, quantity, assignments] of list) {
      const item = randomUUID()
      await tx.query('INSERT INTO items (id, outing_token, title, kind, quantity) VALUES ($1, $2, $3, $4, $5)', [item, outings[0][0], title, kind, quantity])
      for (const [name, amount] of assignments) {
        await tx.query('INSERT INTO assignments (id, item_id, name, quantity) VALUES ($1, $2, $3, $4)', [randomUUID(), item, name, amount])
      }
    }
    for (const name of ['راشد', 'سعد', 'عبدالله', 'خالد', 'محمد']) {
      await tx.query("INSERT INTO attendance (outing_token, visitor, name, status) VALUES ($1, $2, $3, 'yes')", [outings[0][0], randomUUID(), name])
    }
  })
}
