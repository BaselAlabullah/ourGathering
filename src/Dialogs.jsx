import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Check, ChevronLeft, ChevronRight, ImagePlus, Pencil, Play, Plus, Trash2, UserRound, UserRoundPlus, X } from 'lucide-react'
import { assigned, dateLabel, fileUrl, itemPriorities, number, responseTimeLabel, upload } from './client.js'

export function Dialog({ children, close }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => { if (dialog.open) dialog.close() }
  }, [])
  return <dialog className="dialog" ref={ref} aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); close() }} onClick={(event) => { if (event.target === ref.current) close() }}>
    <div className="dialog-inner">
      <button type="button" className="icon-button dialog-close" aria-label="إغلاق" onClick={close}><X size={20} /></button>
      {children}
    </div>
  </dialog>
}

function Form({ title, button = 'حفظ', action, children, danger }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setError('')
    setBusy(true)
    try { await action(fields) }
    catch (problem) { setError(problem.message) }
    finally { setBusy(false) }
  }
  return <form className="form" onSubmit={submit}>
    <h2 id="dialog-title">{title}</h2>
    {children}
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className={`button ${danger ? 'danger' : 'primary'} form-submit`} type="submit" disabled={busy}>{busy ? 'جاري الحفظ…' : button}</button>
  </form>
}

function OutingForm({ value, summary, submit }) {
  const templates = [...summary.archive, ...summary.upcoming]
  return <Form title={value ? 'تعديل الطلعة' : 'طلعة جديدة'} button={value ? 'حفظ التعديل' : 'إنشاء الطلعة'} action={(fields) => submit('saveOuting', {
    ...Object.fromEntries(fields), outing: value?.token,
  }, value ? 'تم تعديل الطلعة' : 'تم إنشاء الطلعة')}>
    <label>اسم الطلعة<input name="title" maxLength="90" defaultValue={value?.title} placeholder="مثل طلعة الخميس" required /></label>
    <div className="form-row">
      <label>التاريخ<input name="date" type="date" defaultValue={value?.date || summary.today} required /></label>
      <label>الوقت<input name="time" type="time" defaultValue={value?.time || '17:00'} required /></label>
    </div>
    <label>المكان<input name="location" maxLength="140" defaultValue={value?.location} required /></label>
    <label>رابط خرائط Google <small>اختياري</small>
      <input name="map_url" type="url" dir="ltr" maxLength="2048" autoComplete="off" defaultValue={value?.map_url} placeholder="https://maps.app.goo.gl/…" />
    </label>
    <label>ملاحظات <small>اختياري</small><textarea name="notes" rows="2" maxLength="500" defaultValue={value?.notes} /></label>
    {!value && templates.length > 0 && <label>نسخ قائمة الأغراض والأدوار<select name="copyFrom" defaultValue="">
      <option value="">ابدأ بالأغراض الأساسية فقط</option>
      {templates.map((entry) => <option value={entry.token} key={entry.token}>{entry.title} · {dateLabel(entry.date)}</option>)}
    </select></label>}
  </Form>
}

function AttendanceForm({ value, outing, submit }) {
  const [status, setStatus] = useState(value?.status || 'yes')
  return <Form title="تأكيد الحضور" button="حفظ الرد" action={(fields) => submit('attendance', { outing, name: fields.get('name'), status }, 'تم حفظ ردّك')}>
    <label>اسمك<input name="name" defaultValue={value?.name} autoComplete="name" maxLength="60" required /></label>
    <fieldset className="choices"><legend>بتحضر الطلعة؟</legend>
      <label><input type="radio" name="status" value="yes" checked={status === 'yes'} onChange={() => setStatus('yes')} /><span><Check size={18} /> بحضر</span></label>
      <label><input type="radio" name="status" value="no" checked={status === 'no'} onChange={() => setStatus('no')} /><span><X size={18} /> ما أقدر</span></label>
    </fieldset>
  </Form>
}

function QuantityField({ label, value = '' }) {
  return <label>{label}<input name="quantity" type="text" inputMode="numeric" pattern="[0-9٠-٩۰-۹]{1,2}"
    maxLength="2" autoComplete="off" defaultValue={value} required /></label>
}

function parseQuantity(input, min, max) {
  const digits = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'
  const normalized = String(input).replace(/[٠-٩۰-۹]/g, (digit) => String(digits.indexOf(digit) % 10))
  const quantity = Number(normalized)
  if (!/^[0-9]{1,2}$/.test(normalized) || quantity < min || quantity > max) {
    throw new Error(`أدخل كمية من ${number(min)} إلى ${number(max)}.`)
  }
  return quantity
}

function ItemForm({ item, itemKind, outing, submit }) {
  const kind = item?.kind || itemKind || 'supply'
  const role = kind === 'role'
  const noun = role ? 'الدور' : 'الغرض'
  const addLabel = role ? 'إضافة دور' : 'إضافة غرض'
  const min = Math.max(1, item ? assigned(item) : 1)
  return <Form title={item ? `تعديل ${noun}` : addLabel} button={item ? 'حفظ التعديل' : addLabel} action={(fields) => submit('saveItem', {
    id: item?.id, outing, title: fields.get('title'), kind, priority: fields.get('priority'), quantity: parseQuantity(fields.get('quantity'), min, 99),
  }, item ? `تم تعديل ${noun}` : `تمت إضافة ${noun}`)}>
    <label>مسمى {noun}<input name="title" maxLength="90" defaultValue={item?.title} required /></label>
    <div className="form-row">
      <label>النوع <small>اختياري</small><select name="priority" defaultValue={item?.priority || ''}>
        <option value="">بدون تحديد</option>
        {Object.entries(itemPriorities).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <QuantityField label="الكمية المطلوبة" value={item?.quantity} />
    </div>
  </Form>
}

function AssignmentNameField({ label, defaultName, confirmedNames }) {
  const [names] = useState(confirmedNames)
  const listed = names.includes(defaultName)
  const [choice, setChoice] = useState(() => {
    if (listed) return `attendee:${defaultName}`
    return defaultName ? 'manual' : ''
  })
  const [manualName, setManualName] = useState(listed ? '' : defaultName)
  const manual = !names.length || choice === 'manual'

  return <>
    {names.length > 0 && <label>{label}
      <select value={choice} onChange={(event) => setChoice(event.target.value)} required>
        <option value="" disabled>اختر من الحضور</option>
        {names.map((name) => <option key={name} value={`attendee:${name}`}>{name}</option>)}
        <option value="manual">اكتب اسمًا آخر</option>
      </select>
    </label>}
    {manual ? <label>{names.length ? 'الاسم' : label}
      <input name="name" maxLength="60" value={manualName} onChange={(event) => setManualName(event.target.value)} autoComplete="name" required />
    </label> : <input type="hidden" name="name" value={choice.slice('attendee:'.length)} />}
  </>
}

function ClaimForm({ item, assignment, outing, managed, attendance, submit, open }) {
  const max = item.quantity - assigned(item) + (assignment?.quantity || 0)
  const payload = { outing, item: item.id, assignment: assignment?.id, managed }
  const noun = item.kind === 'role' ? 'الدور' : 'الغرض'
  const title = managed ? `توزيع ${noun}` : assignment ? 'تعديل التكفّل' : `التكفّل ب${noun}`
  const myName = attendance.find((entry) => entry.mine)?.name || ''
  const suggestedName = !managed && !item.assignments.some((entry) => entry.mine && entry.name === myName) ? myName : ''
  const confirmedNames = [...new Set(attendance.filter((entry) => entry.status === 'yes').map((entry) => entry.name))]
  return <Form title={title} button={assignment || managed ? 'حفظ التوزيع' : 'تأكيد التكفّل'} action={(fields) => submit('assignment', {
    ...payload, name: fields.get('name'), quantity: item.quantity > 1 ? parseQuantity(fields.get('quantity'), 1, max) : 1,
  }, 'تم حفظ التوزيع')}>
    <p className="form-description">{item.title}{item.quantity > 1 && ` · المتاح لك ${number(max)}`}</p>
    <AssignmentNameField label={managed ? 'اسم المسؤول' : 'اسمك'} defaultName={assignment?.name || suggestedName} confirmedNames={confirmedNames} />
    {item.quantity > 1 && <QuantityField label="الكمية" value={assignment?.quantity} />}
    {assignment && <button type="button" className="button text-button destructive" onClick={() => open({ kind: 'removeClaim', payload })}><Trash2 size={16} /> إلغاء التكفّل</button>}
  </Form>
}

function ItemMenu({ item, open, admin }) {
  const noun = item.kind === 'role' ? 'الدور' : 'الغرض'
  return <section className="form">
    <h2 id="dialog-title">{item.title}</h2>
    <div className="dialog-list">
      <button type="button" className="button outline" onClick={() => open({ kind: 'item', item })}><Pencil size={16} /> تعديل {noun}</button>
      {admin && assigned(item) < item.quantity && <button type="button" className="button outline" onClick={() => open({ kind: 'managedClaim', item })}><Plus size={17} /> تعيين مسؤول</button>}
      {admin && item.assignments.map((assignment) => <button key={assignment.id} type="button" className="button outline" onClick={() => open({ kind: 'managedClaim', item, assignment })}>
        <UserRound size={16} /> {assignment.name}{item.quantity > 1 && ` (${number(assignment.quantity)})`} <Pencil size={14} className="list-tail" />
      </button>)}
      <button type="button" className="button text-button destructive" onClick={() => open({ kind: 'removeItem', item })}><Trash2 size={16} /> حذف {noun}</button>
    </div>
  </section>
}

function ResponseList({ entries, open }) {
  return <ul className="name-list">{entries.map((entry, index) => <li key={entry.guest_id || index}>
    <UserRound size={16} />
    <div className="response-details">
      <span><bdi>{entry.name}</bdi> {entry.guest_id && <span className="guest-label">ضيف</span>}</span>
      {entry.responded_at
        ? <time dateTime={entry.responded_at}>{responseTimeLabel(entry.responded_at)}</time>
        : <small>الوقت غير مسجّل</small>}
    </div>
    {entry.can_remove && <button type="button" className="button text-button destructive"
      aria-label={`حذف الضيف ${entry.name}`} onClick={() => open({ kind: 'removeGuest', value: entry })}><Trash2 size={16} /></button>}
  </li>)}</ul>
}

function Attendees({ details, open }) {
  const coming = details.attendance.filter((entry) => entry.status === 'yes')
  const absent = details.attendance.filter((entry) => entry.status === 'no')
  return <section className="form">
    <h2 id="dialog-title">الحضور</h2>
    {details.outing.past ? <p className="form-description">انتهت الطلعة وأُغلق تسجيل الحضور.</p> :
      <button type="button" className="button outline" onClick={() => open({ kind: 'addGuest' })}><UserRoundPlus size={16} /> إضافة ضيف</button>}
    {details.attendance.length > 0 && <p className="form-description">حسب وقت الرد أو إضافة الضيف بتوقيت الرياض</p>}
    <h3>أكدوا الحضور <span>{number(coming.length)}</span></h3>
    {coming.length ? <ResponseList entries={coming} open={open} /> : <p className="form-description">ما أحد أكّد حضوره إلى الآن.</p>}
    {absent.length > 0 && <><h3>اعتذروا <span>{number(absent.length)}</span></h3>
      <ResponseList entries={absent} open={open} />
    </>}
  </section>
}

function UploadForm({ outing, done }) {
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const input = useRef(null)
  async function handle(event) {
    event.preventDefault()
    if (!files.length) return
    setBusy(true)
    setError('')
    let completed = 0
    try {
      for (const file of files) {
        setStatus(`جاري رفع ${number(completed + 1)} من ${number(files.length)}…`)
        await upload(outing, file)
        completed++
      }
      await done('تمت إضافة الملفات للألبوم')
    } catch (problem) {
      setFiles(files.slice(completed))
      setError(completed ? `تم رفع ${number(completed)}. ${problem.message}` : problem.message)
    } finally {
      setBusy(false)
      setStatus('')
    }
  }
  return <form className="form" onSubmit={handle}>
    <h2 id="dialog-title">إضافة صور أو مقاطع</h2>
    <p className="form-description">حتى ١٥ ميغابايت للصورة، و٨٠ ميغابايت للمقطع.</p>
    <input ref={input} type="file" className="visually-hidden" tabIndex="-1" multiple aria-label="ملفات الألبوم"
      accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime"
      onChange={(event) => {
        setFiles(Array.from(event.target.files, (file) => ({ id: crypto.randomUUID(), file })))
        event.target.value = ''
      }} />
    <button type="button" className="button outline file-picker" onClick={() => input.current.click()} disabled={busy}><ImagePlus size={21} /> اختيار الملفات</button>
    {files.length > 0 && <ul className="file-list">{files.map(({ id, file }) => <li key={id}><bdi>{file.name}</bdi></li>)}</ul>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="button primary form-submit" type="submit" disabled={!files.length || busy}>{busy ? status || 'جاري الرفع…' : 'رفع الملفات'}</button>
  </form>
}

function MediaPreview({ file, src, active }) {
  const video = useRef(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const player = video.current
    return () => player?.pause()
  }, [active])

  if (failed) return <p>تعذّرت معاينة الملف. تقدر تحمّله من زر التحميل.</p>
  if (file.mime.startsWith('video/')) {
    return <video ref={video} src={src} aria-label={file.filename} controls playsInline preload="metadata" onError={() => setFailed(true)} />
  }
  return <img src={src} alt={file.filename} draggable="false" onError={() => setFailed(true)} />
}

function Gallery({ details, selected }) {
  // Keep the swipe order stable if a background refresh brings in new uploads.
  const [media] = useState(details.media)
  const start = Math.max(0, media.findIndex(file => file.id === selected))
  const [index, setIndex] = useState(start)
  const track = useRef(null)
  const strip = useRef(null)
  const current = media[index]
  const url = file => fileUrl(details.outing.token, file.id)

  // The first slide is at the right edge in the Arabic layout.
  function goTo(position, behavior = 'auto') {
    const viewport = track.current
    viewport.scrollTo({ left: -position * viewport.clientWidth, behavior })
  }

  useEffect(() => {
    goTo(start, 'instant')
  }, [start])

  useEffect(() => {
    strip.current?.children[index].scrollIntoView({ block: 'nearest', inline: 'center' })
    function navigate(event) {
      if (event.target.tagName === 'VIDEO' || event.altKey || event.metaKey || event.ctrlKey) return
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      event.preventDefault()
      goTo(index + (event.key === 'ArrowLeft' ? 1 : -1))
    }
    window.addEventListener('keydown', navigate)
    return () => window.removeEventListener('keydown', navigate)
  }, [index])

  function onScroll(event) {
    const { scrollLeft, clientWidth } = event.currentTarget
    if (clientWidth) setIndex(Math.max(0, Math.min(media.length - 1, Math.round(-scrollLeft / clientWidth))))
  }

  return <section className="gallery" aria-labelledby="dialog-title">
    <div className="gallery-header">
      <a href={url(current)} download={current.filename} target="_blank" rel="noreferrer" className="icon-button" aria-label="تحميل الملف" title="تحميل الملف"><ArrowDownToLine size={20} /></a>
      <h2 id="dialog-title">ألبوم الطلعة <span aria-live="polite">{number(index + 1)} من {number(media.length)}</span></h2>
    </div>
    <div className="gallery-track" ref={track} onScroll={onScroll}>
      {media.map((file, i) => <div key={file.id} className="gallery-slide" inert={i !== index}>
        {Math.abs(i - index) <= 1 && <MediaPreview file={file} src={url(file)} active={i === index} />}
      </div>)}
    </div>
    {media.length > 1 && <div className="gallery-nav">
      <button type="button" className="icon-button" aria-label="السابق" disabled={index === 0} onClick={() => goTo(index - 1)}><ChevronRight /></button>
      <div className="gallery-strip" ref={strip}>{media.map((file, i) => {
        const video = file.mime.startsWith('video/')
        return <button type="button" key={file.id} aria-pressed={i === index} aria-label={`${video ? 'مقطع' : 'صورة'} ${number(i + 1)}`} onClick={() => goTo(i, 'instant')}>
          {video ? <Play size={17} /> : <img src={url(file)} alt="" loading="lazy" />}
        </button>
      })}</div>
      <button type="button" className="icon-button" aria-label="التالي" disabled={index === media.length - 1} onClick={() => goTo(index + 1)}><ChevronLeft /></button>
    </div>}
  </section>
}

export function DialogContent({ dialog, details, summary, submit, open, done }) {
  const outing = details?.outing.token
  const { kind, value, item, assignment, payload } = dialog
  if (details?.outing.past && ['attendance', 'addGuest', 'removeGuest'].includes(kind)) {
    return <Attendees details={details} open={open} />
  }
  switch (kind) {
    case 'outing': return <OutingForm value={value} summary={summary} submit={submit} />
    case 'login': return <Form title="دخول المنظّم" button="دخول" action={(fields) => submit('login', { key: fields.get('key') }, 'تم فتح الإدارة')}>
      <label>مفتاح الإدارة<input type="password" name="key" autoComplete="current-password" required /></label>
    </Form>
    case 'attendance': return <AttendanceForm value={value} outing={outing} submit={submit} />
    case 'addGuest': return <Form title="إضافة ضيف" button="إضافة ضيف" action={(fields) => submit('addGuest', { outing, name: fields.get('name') }, 'تمت إضافة الضيف للحضور')}>
      <label>اسم الضيف<input name="name" maxLength="60" autoComplete="off" required /></label>
      <p className="form-description">ينضاف الضيف مباشرة لقائمة الحضور بدون ما يحتاج يؤكّد بنفسه.</p>
    </Form>
    case 'removeGuest': return <Form danger title="حذف الضيف" button="حذف الضيف" action={() => submit('removeGuest', { outing, id: value.guest_id }, 'تم حذف الضيف')}>
      <p className="form-description">تبي تحذف «{value.name}» من قائمة الحضور؟</p>
    </Form>
    case 'attendees': return <Attendees details={details} open={open} />
    case 'item': return <ItemForm item={item} itemKind={dialog.itemKind} outing={outing} submit={submit} />
    case 'itemMenu': return <ItemMenu item={item} open={open} admin={details.admin} />
    case 'claim':
    case 'managedClaim': return <ClaimForm item={item} assignment={assignment} outing={outing} managed={kind === 'managedClaim'} attendance={details.attendance} submit={submit} open={open} />
    case 'removeClaim': return <Form danger title="إلغاء التكفّل" button="تأكيد الإلغاء" action={() => submit('assignment', { ...payload, quantity: 0 }, 'تم إلغاء التكفّل')}>
      <p className="form-description">ترجع الكمية للقائمة وتكون متاحة للتكفّل.</p>
    </Form>
    case 'removeOuting': return <Form danger title="حذف الطلعة" button="حذف الطلعة نهائيًا" action={() => submit('removeOuting', { outing }, 'تم حذف الطلعة')}>
      <p className="form-description">بتنحذف «{details.outing.title}» مع قائمة الأغراض والحضور والألبوم.</p>
    </Form>
    case 'removeItem': {
      const noun = item.kind === 'role' ? 'الدور' : 'الغرض'
      return <Form danger title={`حذف ${noun}`} button={`حذف ${noun}`} action={() => submit('removeItem', { id: item.id, outing }, `تم حذف ${noun}`)}>
        <p className="form-description">ينحذف «{item.title}» وأي تكفّل مسجّل عليه من القائمة.</p>
      </Form>
    }
    case 'share': return <section className="form"><h2 id="dialog-title">{dialog.title}</h2><label>انسخ الرابط وشاركه<input dir="ltr" value={dialog.link} readOnly onFocus={(event) => event.target.select()} /></label></section>
    case 'upload': return <UploadForm outing={outing} done={done} />
    case 'gallery': return <Gallery details={details} selected={dialog.selected} />
    default: return null
  }
}
