import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { createApp } from './app.js'
import { initialize } from './database.js'
import { outingPath, responseTimeLabel } from '../src/client.js'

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
  else if (op !== 'bootstrap') Object.assign(options, { method: 'POST', body: JSON.stringify(data) })
  const response = await handle(new Request(url, options))
  const result = await response.json()
  assert.equal(response.status, expectedStatus, `${op} returned ${response.status}: ${result.error}`)
  return result
}

test('Arabic outing links are unique, shareable and stable across edits and deletion', async () => {
  const fields = { ...outingFields, title: '٢٢ ديسمبر ٢٠٢٦', date: '2031-12-22' }
  const first = await request(organizer, 'saveOuting', fields)
  const second = await request(organizer, 'saveOuting', fields)
  assert.equal(outingPath(first), '/outing/2031-12-22-1')
  assert.equal(outingPath(second), '/outing/2031-12-22-2')
  const edited = await request(organizer, 'saveOuting', { ...outingFields, outing: first.token })
  assert.equal(outingPath(edited), outingPath(first))
  assert.equal((await request(guest, 'outing', { outing: first.slug })).outing.token, first.token)
  await request(organizer, 'removeOuting', { outing: first.token })
  const third = await request(organizer, 'saveOuting', fields)
  assert.notEqual(third.slug, first.slug)
  await request(guest, 'outing', { outing: first.slug }, 404)
})

test('old Arabic links survive migration and a truncated date only opens an unambiguous link', async () => {
  const date = '2026-12-22'
  const legacy = `${date}-٢٢-ديسمبر-٢٠٢٦`
  const existing = await request(organizer, 'saveOuting', { ...outingFields, date, title: '1' })
  const first = await request(organizer, 'saveOuting', outingFields)
  await db.query('UPDATE outing_slugs SET slug = $1 WHERE outing_token = $2', [legacy, first.token])
  await initialize(db)
  await initialize(db)
  for (const outing of [legacy, date, date + '-', first.token, date + '-2']) {
    const result = await request(guest, 'outing', { outing })
    assert.equal(result.outing.token, first.token)
    assert.equal(outingPath(result.outing), '/outing/2026-12-22-2')
  }
  assert.equal((await request(guest, 'outing', { outing: existing.slug })).outing.token, existing.token)
  const second = await request(organizer, 'saveOuting', outingFields)
  await db.query('UPDATE outing_slugs SET slug = $1 WHERE outing_token = $2', [legacy + '-2', second.token])
  await initialize(db)
  await request(guest, 'outing', { outing: date }, 404)
  await request(organizer, 'removeOuting', { outing: second.token })
  await request(guest, 'outing', { outing: date }, 404)
  await request(guest, 'outing', { outing: legacy + '-2' }, 404)
})

test('every archived and upcoming gathering opens from its share link across titles and dates', async () => {
  const oldLinks = [
    ['2005-01-09', 'طلعة البر', 'طلعة-البر'],
    ['2095-03-14', 'Friday مع الشباب', 'friday-مع-الشباب'],
  ]
  for (const [date, title, suffix] of oldLinks) {
    const { token } = await request(organizer, 'saveOuting', { ...outingFields, date, title })
    const slug = `${date}-${suffix}`
    await db.query('UPDATE outing_slugs SET slug = $1 WHERE outing_token = $2', [slug, token])
    assert.equal(outingPath({ slug, token }), `/outing/${token}`)
  }
  await initialize(db)
  for (const title of ['الجمعة', 'Picnic', '🎉', 'رحلة 42', 'Café & BBQ']) {
    await request(organizer, 'saveOuting', { ...outingFields, date: '2095-03-14', title })
  }

  const { archive, upcoming } = await request(guest, 'bootstrap')
  assert.ok(archive.some(entry => entry.title === 'طلعة البر'))
  assert.ok(upcoming.some(entry => entry.title === 'Friday مع الشباب'))
  for (const entry of [...archive, ...upcoming]) {
    const path = outingPath(entry)
    assert.match(path, /^\/outing\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/)
    const { outing } = await request(guest, 'outing', { outing: path.split('/').at(-1) })
    assert.equal(outing.token, entry.token)
    assert.equal(outingPath(outing), path)
  }
})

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

test('visitors can edit and delete other people’s items without gaining organizer rights', async () => {
  const { token: outing } = await request(organizer, 'saveOuting', outingFields)
  const data = { outing, title: 'فرش', quantity: 4 }
  const { admin, items } = await request(guest, 'saveItem', data)
  assert.equal(admin, false)
  const { id } = items.find(item => item.title === data.title)
  const other = randomUUID()
  await request(guest, 'assignment', { outing, item: id, name: 'محمد', quantity: 2 })
  await request(other, 'saveItem', { ...data, id, quantity: 1 }, 409)
  const updated = await request(other, 'saveItem', { ...data, id, title: 'فرش كبيرة', quantity: 2 })
  const item = updated.items.find(item => item.id === id)
  assert.equal(item.title, 'فرش كبيرة')
  assert.equal(item.quantity, 2)
  assert.equal(item.assignments[0].mine, false)
  await request(other, 'assignment', { outing, item: id, managed: true, assignment: item.assignments[0].id, quantity: 0 }, 403)
  await request(other, 'saveOuting', { ...outingFields, outing }, 403)
  await request(other, 'removeOuting', { outing }, 403)
  const result = await request(other, 'removeItem', { outing, id })
  assert.equal(result.items.length, supplies.length)
})

test('guests count immediately and stay independent from personal responses', async () => {
  const { token: outing } = await request(organizer, 'saveOuting', { ...outingFields, date: '2099-01-01' })
  const other = randomUUID()
  await request(guest, 'addGuest', { outing, name: '   ' }, 400)
  const first = await request(guest, 'addGuest', { outing, name: '  سعد  ' })
  assert.equal(first.attendance[0].mine, false)
  assert.equal(first.attendance[0].name, 'سعد')
  await request(guest, 'attendance', { outing, name: 'خالد', status: 'no' })
  const { attendance } = await request(guest, 'addGuest', { outing, name: 'محمد' })
  assert.equal(attendance.length, 3)
  assert.equal(attendance.find(entry => entry.mine).status, 'no')
  const guests = attendance.filter(entry => entry.guest_id)
  assert.equal(guests.length, 2)
  assert.ok(guests.every(entry => entry.status === 'yes' && entry.can_remove && !entry.mine))
  const { upcoming } = await request(other, 'bootstrap')
  assert.equal(upcoming.find(entry => entry.token === outing).attendees, 2)
  const visible = await request(other, 'outing', { outing })
  assert.ok(visible.attendance.every(entry => !entry.mine && !entry.can_remove))
  await request(other, 'removeGuest', { outing, id: guests[0].guest_id }, 404)
  await request(guest, 'removeGuest', { outing, id: guests[0].guest_id })
  const result = await request(organizer, 'removeGuest', { outing, id: guests[1].guest_id })
  assert.equal(result.attendance.length, 1)
  assert.equal(result.attendance[0].name, 'خالد')
})

test('attendance follows confirmation time across guests, name edits and renewed confirmations', async () => {
  const { token: outing } = await request(organizer, 'saveOuting', outingFields)
  const initial = await request(guest, 'attendance', { outing, name: 'Zed', status: 'yes' })
  assert.ok(Number.isFinite(Date.parse(initial.attendance[0].responded_at)))
  const added = await request(organizer, 'addGuest', { outing, name: 'Sam' })
  assert.ok(Number.isFinite(Date.parse(added.attendance.find(entry => entry.guest_id).responded_at)))
  // Space out the timestamps independently of the test machine's clock resolution.
  await db.query("UPDATE attendance SET responded_at = '2025-12-21T21:56:00Z' WHERE outing_token = $1", [outing])
  await db.query("UPDATE guests SET added_at = '2025-12-22T03:00:00Z' WHERE outing_token = $1", [outing])
  await request(organizer, 'attendance', { outing, name: 'Ali', status: 'yes' })
  const renamed = await request(guest, 'attendance', { outing, name: 'Zaid', status: 'yes' })
  assert.deepEqual(renamed.attendance.map(entry => entry.name), ['Zaid', 'Sam', 'Ali'])
  assert.equal(renamed.attendance[0].responded_at, '2025-12-21T21:56:00.000Z')
  assert.equal(renamed.attendance[1].responded_at, '2025-12-22T03:00:00.000Z')
  assert.match(responseTimeLabel(renamed.attendance[0].responded_at), /٢٢ ديسمبر.*١٢:٥٦ ص/)

  const declined = await request(guest, 'attendance', { outing, name: 'Zaid', status: 'no' })
  assert.ok(declined.attendance.find(entry => entry.mine).responded_at > renamed.attendance[0].responded_at)
  await request(guest, 'attendance', { outing, name: 'Zaid', status: 'yes' })
  const refreshed = await request(organizer, 'outing', { outing })
  assert.deepEqual(refreshed.attendance.map(entry => entry.name), ['Sam', 'Ali', 'Zaid'])
})

test('legacy attendance without a recorded time stays undated', async () => {
  const { token: outing } = await request(organizer, 'saveOuting', outingFields)
  await request(guest, 'attendance', { outing, name: 'خالد', status: 'yes' })
  await db.query('UPDATE attendance SET responded_at = NULL WHERE outing_token = $1', [outing])
  const result = await request(organizer, 'outing', { outing })
  assert.equal(result.attendance[0].responded_at, null)
})

test('personal and guest attendance lock at midnight in Riyadh while the sheet stays visible', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-18T20:59:59Z') })
  const { token: outing } = await request(organizer, 'saveOuting', { ...outingFields, date: '2026-12-18' })
  await request(guest, 'attendance', { outing, name: 'خالد', status: 'yes' })
  const before = await request(guest, 'addGuest', { outing, name: 'سعد' })
  assert.equal(before.outing.past, false)
  t.mock.timers.tick(1000)
  await request(guest, 'attendance', { outing, name: 'خالد', status: 'no' }, 409)
  await request(organizer, 'attendance', { outing, name: 'محمد', status: 'yes' }, 409)
  await request(guest, 'addGuest', { outing, name: 'راشد' }, 409)
  await request(organizer, 'removeGuest', { outing, id: before.attendance.find(entry => entry.guest_id).guest_id }, 409)
  const after = await request(guest, 'outing', { outing })
  assert.equal(after.outing.past, true)
  assert.deepEqual(after.attendance, before.attendance.map(entry => ({ ...entry, can_remove: false })))
})
