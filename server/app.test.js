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
  else if (op !== 'bootstrap') Object.assign(options, { method: 'POST', body: JSON.stringify(data) })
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
  await request(guest, 'attendance', { outing, name: 'Zed', status: 'yes' })
  await request(organizer, 'addGuest', { outing, name: 'Sam' })
  // Space out the timestamps independently of the test machine's clock resolution.
  await db.query("UPDATE attendance SET responded_at = now() - interval '2 hours' WHERE outing_token = $1", [outing])
  await db.query("UPDATE guests SET added_at = now() - interval '1 hour' WHERE outing_token = $1", [outing])
  await request(organizer, 'attendance', { outing, name: 'Ali', status: 'yes' })
  const renamed = await request(guest, 'attendance', { outing, name: 'Zaid', status: 'yes' })
  assert.deepEqual(renamed.attendance.map(entry => entry.name), ['Zaid', 'Sam', 'Ali'])

  await request(guest, 'attendance', { outing, name: 'Zaid', status: 'no' })
  await request(guest, 'attendance', { outing, name: 'Zaid', status: 'yes' })
  const refreshed = await request(organizer, 'outing', { outing })
  assert.deepEqual(refreshed.attendance.map(entry => entry.name), ['Sam', 'Ali', 'Zaid'])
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
