export const number = (value) => new Intl.NumberFormat('ar-SA').format(value)
export const itemPriorities = { essential: 'ضروري', extra: 'كماليات' }

export function dateLabel(value, options = { weekday: 'long', day: 'numeric', month: 'long' }) {
  return new Intl.DateTimeFormat('ar-SA', { calendar: 'gregory', timeZone: 'UTC', ...options }).format(new Date(`${value}T12:00:00Z`))
}

export function timeLabel(value) {
  return new Intl.DateTimeFormat('ar-SA', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(`2000-01-01T${value}:00Z`))
}

const responseTime = new Intl.DateTimeFormat('ar-SA', {
  calendar: 'gregory', timeZone: 'Asia/Riyadh', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
})

export function responseTimeLabel(value) {
  return responseTime.format(new Date(value))
}

export function outingPath({ slug, token }) {
  // Older API responses may still contain a title that chat apps truncate.
  const reference = slug && /^[a-z0-9-]+$/.test(slug) ? slug : token
  return `/outing/${encodeURIComponent(reference)}`
}

export function fileUrl(outing, id) {
  return `/api/app?${new URLSearchParams({ op: 'file', outing, id })}`
}

export async function api(op, params = {}, body, signal) {
  const response = await fetch(`/api/app?${new URLSearchParams({ op, ...params })}`, {
    signal,
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) throw new Error(result?.error || 'تعذّر الاتصال. جرّب مرة ثانية.')
  return result
}

export async function upload(outing, { id, file }) {
  const { uploadUrl } = await api('prepareUpload', {}, { outing, id, filename: file.name, mime: file.type, size: file.size })
  if (uploadUrl) {
    const response = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file })
    if (!response.ok) throw new Error('تعذّر رفع الملف. جرّب مرة ثانية.')
  }
  return api('completeUpload', {}, { outing, id })
}

export function assigned(item) {
  return item.assignments.reduce((total, assignment) => total + assignment.quantity, 0)
}
