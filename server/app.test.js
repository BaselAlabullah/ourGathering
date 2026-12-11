import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { createApp } from './app.js'
import { initialize } from './database.js'

const db = await initialize(new PGlite())
after(() => db.close())
const handle = createApp({ db })
const organizer = randomUUID()
const guest = randomUUID()
const outingFields = { title: 'طلعة الخميس', date: '2030-01-03', time: '17:00', location: 'البر' }
const supplies = ['ماي شرب', 'ماي غسيل وصابون', 'شاي', 'قهوة', 'حلا', 'اغراض الطبخ']

async function request(visitor, op, data, expectedStatus = 200) {
  const url = new URL('https://example.test/api/app')
  url.searchParams.set('op', op)
  const options = { headers: { cookie: `gathering_visitor=${visitor}` } }
  if (op === 'outing') url.searchParams.set('outing', data.outing)
  else Object.assign(options, { method: 'POST', body: JSON.stringify(data) })
  const response = await handle(new Request(url, options))
  const result = await response.json()
  assert.equal(response.status, expectedStatus, `${op} returned ${response.status}: ${result.error}`)
  return result
}

test('new outings start with six unassigned supplies and edits do not reset the list', async () => {
  const { token: outing } = await request(organizer, 'saveOuting', outingFields)
  const { items } = await request(guest, 'outing', { outing })
  assert.deepEqual(items.map(item => item.title), supplies)
  assert.ok(items.every(item => item.kind === 'supply' && item.quantity === 1 && !item.assignments.length))
  await request(organizer, 'removeItem', { outing, id: items[0].id })
  await request(organizer, 'saveOuting', { ...outingFields, outing, location: 'استراحة' })
  assert.deepEqual((await request(guest, 'outing', { outing })).items, items.slice(1))
})

test('copying keeps quantities and roles, fills missing supplies and resets assignments', async () => {
  const { token: outing } = await request(organizer, 'saveOuting', outingFields)
  const { items } = await request(organizer, 'outing', { outing })
  await request(organizer, 'saveItem', { outing, id: items[0].id, title: supplies[0], quantity: 3, priority: 'essential' })
  await request(guest, 'assignment', { outing, item: items[0].id, name: 'سعد', quantity: 1 })
  await request(organizer, 'removeItem', { outing, id: items[5].id })
  await request(guest, 'saveItem', { outing, kind: 'role', title: 'ترتيب الجلسة', quantity: 2 })
  const copy = await request(guest, 'saveOuting', { ...outingFields, copyFrom: outing })
  const { items: copied } = await request(guest, 'outing', { outing: copy.token })
  assert.deepEqual(copied.filter(item => item.kind === 'supply').map(item => item.title), supplies)
  assert.equal(copied[0].quantity, 3)
  assert.equal(copied[0].priority, 'essential')
  assert.equal(copied.find(item => item.kind === 'role').title, 'ترتيب الجلسة')
  assert.ok(copied.every(item => !item.assignments.length))
})

test('visitors can add items without getting management rights', async () => {
  const { token: outing } = await request(organizer, 'saveOuting', outingFields)
  const data = { outing, title: 'فرش', quantity: 4 }
  const { admin, items } = await request(guest, 'saveItem', data)
  assert.equal(admin, false)
  const { id } = items.find(item => item.title === data.title)
  await request(guest, 'saveItem', { ...data, id, quantity: 2 }, 403)
  await request(guest, 'removeItem', { outing, id }, 403)
  await request(guest, 'assignment', { outing, item: id, managed: true, name: 'محمد', quantity: 1 }, 403)
  const result = await request(organizer, 'removeItem', { outing, id })
  assert.equal(result.items.length, supplies.length)
})
