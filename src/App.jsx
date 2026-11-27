import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Archive, ArrowLeft, CalendarDays, Check, ChevronDown, ClipboardList, Clock3, Ellipsis, ExternalLink, House, ImagePlus,
  Images, KeyRound, Link2, ListChecks, MapPin, Package, Pencil, Plus, Share2, TentTree, UserRound, UsersRound, X,
} from 'lucide-react'
import { api, assigned, dateLabel, fileUrl, itemPriorities, number, timeLabel } from './client.js'
import { Dialog, DialogContent } from './Dialogs.jsx'

function Header({ state, path, navigate, open, loading }) {
  const summary = state?.summary
  const hasOutings = summary?.upcoming.length || summary?.archive.length
  const member = summary?.admin || summary?.group || hasOutings > 0
  const home = path === '/' || path.startsWith('/group/') || path === '/manage'
  return (
    <header className="topbar">
      <div className="header-inner">
        <a href="/" className="brand" onClick={(event) => navigate(event, '/')}>
          <span className="brand-mark"><TentTree size={22} strokeWidth={1.8} /></span>
          <span>طلعتنا</span>
        </a>
        {member && <nav className="navigation" aria-label="روابط التطبيق">
          <a aria-current={home ? 'page' : undefined} href="/" onClick={(event) => navigate(event, '/')}>
            <House size={17} /> <span>الرئيسية</span>
          </a>
          <a aria-current={path === '/archive' ? 'page' : undefined} href="/archive" onClick={(event) => navigate(event, '/archive')}>
            <Archive size={17} /> <span>الأرشيف</span>
          </a>
        </nav>}
        {!home && <button type="button" className="button primary new-outing" disabled={loading} onClick={() => open({ kind: 'outing' })}>
          <Plus size={18} /> طلعة جديدة
        </button>}
      </div>
    </header>
  )
}

function OutingHeader({ details, open, share }) {
  const { outing, admin } = details
  return (
    <section className="outing-hero" aria-labelledby="outing-title">
      <div className="hero-main">
        <div className="hero-info">
          <p className={`outing-status ${outing.past ? 'past' : ''}`}><span />{outing.past ? 'طلعة سابقة' : 'الطلعة القادمة'}</p>
          <h1 id="outing-title">{outing.title}</h1>
          <div className="event-meta">
            <span><CalendarDays size={17} /> {dateLabel(outing.date)}</span>
            <span><Clock3 size={17} /> {timeLabel(outing.time)}</span>
            {outing.map_url ? <a className="event-location" href={outing.map_url} target="_blank" rel="noreferrer" aria-label={`فتح ${outing.location} على خرائط Google`}>
              <MapPin size={17} aria-hidden="true" /> {outing.location} <ExternalLink size={14} aria-hidden="true" />
            </a> : <span><MapPin size={17} /> {outing.location}</span>}
          </div>
        </div>
        <div className="hero-actions">
          {admin && <button type="button" className="icon-button" aria-label="تعديل الطلعة" title="تعديل الطلعة" onClick={() => open({ kind: 'outing', value: outing })}><Pencil size={17} /></button>}
          <button type="button" className="button outline share-button" onClick={() => share(`/outing/${outing.token}`, 'رابط الطلعة')}><Share2 size={17} /> <span>مشاركة الرابط</span></button>
        </div>
      </div>
      {outing.notes && <p className="outing-note">{outing.notes}</p>}
    </section>
  )
}

function ItemRow({ item, admin, past, open }) {
  const remaining = item.quantity - assigned(item)
  const full = remaining === 0
  const priority = itemPriorities[item.priority]
  return (
    <li className="item-row">
      <div className={`item-indicator ${full ? 'complete' : remaining < item.quantity ? 'partial' : ''}`} aria-hidden="true">
        {full ? <Check size={16} strokeWidth={2.35} /> : item.kind === 'role' ? <UserRound size={16} /> : <Package size={16} />}
      </div>
      <div className="item-info">
        <span className="item-label">
          <span className="item-name">{item.title}</span>
          {priority && <span className={`item-priority ${item.priority}`}>{priority}</span>}
        </span>
        <span className="item-caption">
          {item.assignments.map((assignment) => {
            const { id, name, quantity, mine } = assignment
            const label = item.quantity > 1 ? `${name} (${number(quantity)})` : name
            return mine && !past ? <button key={id} type="button" className="assignment-name assignment-edit"
              aria-label={`تعديل تكفّل ${name}`} onClick={() => open({ kind: 'claim', item, assignment })}>
              {label}<Pencil size={12} />
            </button> : <span key={id} className="assignment-name">{label}</span>
          })}
          {!item.assignments.length && <span>ما تكفّل فيه أحد</span>}
        </span>
      </div>
      <div className="item-actions">
        {item.quantity > 1 && <span className={`quantity ${full ? 'done' : ''}`}>{full ? `${number(item.quantity)} من ${number(item.quantity)}` : `باقي ${number(remaining)}`}</span>}
        {!past && !full && <button type="button" className="button claim" onClick={() => open({ kind: 'claim', item })}>
          <Plus size={15} /> <span>أتكفّل</span>
        </button>}
        {full && <span className="item-complete">مكتمل</span>}
        {admin && <button type="button" className="item-menu" aria-label={`إدارة ${item.title}`} title={`إدارة ${item.title}`} onClick={() => open({ kind: 'itemMenu', item })}><Ellipsis size={19} /></button>}
      </div>
    </li>
  )
}

function Checklist({ details, open }) {
  const [filter, setFilter] = useState('all')
  const { items, admin, outing } = details
  const complete = items.filter((item) => assigned(item) === item.quantity).length
  const filters = [['all', 'كل الأغراض', items.length], ['remaining', 'المتبقي', items.length - complete], ['mine', 'عليّ', items.filter((item) => item.assignments.some((assignment) => assignment.mine)).length]]
  const visible = items.filter((item) => filter === 'all' || (filter === 'remaining' ? assigned(item) < item.quantity : item.assignments.some((assignment) => assignment.mine)))
  const sections = [['supply', 'الأغراض', Package], ['role', 'الأدوار', UserRound]]
  return (
    <section className="panel checklist" aria-labelledby="list-title">
      <div className="panel-heading">
        <div className="heading-with-icon">
          <span className="section-icon"><ClipboardList size={21} /></span>
          <div><h2 id="list-title">قائمة الطلعة</h2><p>{number(complete)} من {number(items.length)} بنود مكتملة</p></div>
        </div>
        {admin && <button className="button outline compact" type="button" onClick={() => open({ kind: 'item' })}><Plus size={16} /> إضافة غرض</button>}
      </div>
      <progress aria-label="نسبة اكتمال الأغراض" max={items.length || 1} value={complete} />
      <div className="filters" aria-label="فلترة الأغراض">
        {filters.map(([id, label, count]) => <button type="button" key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} <span>{number(count)}</span></button>)}
      </div>
      {sections.map(([id, label, Icon]) => {
        const rows = visible.filter((item) => item.kind === id)
        const canAddRole = id === 'role' && admin && filter === 'all'
        if (!rows.length && !canAddRole) return null
        return <section className="item-section" key={id}>
          <div className="item-section-heading">
            <h3><Icon size={16} />{label}</h3>
            {canAddRole && <button className="button text-button role-add" type="button" onClick={() => open({ kind: 'item', itemKind: 'role' })}><Plus size={15} /> إضافة دور</button>}
          </div>
          {rows.length > 0 && <ul className="item-list">{rows.map((item) => <ItemRow key={item.id} item={item} admin={admin} past={outing.past} open={open} />)}</ul>}
        </section>
      })}
      {!visible.length && <div className="empty-inline"><ListChecks size={24} />
        <p>{!items.length ? 'القائمة فاضية حاليًا.' : filter === 'mine' ? 'الأغراض اللي تتكفّل بها من هذا الجهاز تظهر هنا.' : 'كل الأغراض مكتملة.'}</p>
      </div>}
    </section>
  )
}

function AttendanceCard({ details, open }) {
  const coming = details.attendance.filter((entry) => entry.status === 'yes')
  const mine = details.attendance.find((entry) => entry.mine)
  return (
    <section className="panel side-panel attendance-card" aria-labelledby="attendance-title">
      <div className="heading-with-icon"><span className="section-icon"><UsersRound size={21} /></span><h2 id="attendance-title">الحضور</h2></div>
      <button type="button" className="attendance-summary" onClick={() => open({ kind: 'attendees' })} aria-label={`عرض قائمة الحضور، ${number(coming.length)} أكدوا الحضور`}>
        <span className="attendance-count"><strong>{number(coming.length)}</strong><span>أكدوا الحضور</span></span>
        <span className="avatars" aria-hidden="true">{coming.slice(0, 4).map((entry, index) => <span className={`avatar color-${index}`} key={index}>{entry.name.slice(0, 1)}</span>)}</span>
        <ArrowLeft className="attendance-arrow" size={16} />
      </button>
      {!details.outing.past && <button className="button primary attendance-button" type="button" onClick={() => open({ kind: 'attendance', value: mine })}>
        {mine ? <Pencil size={16} /> : <Check size={18} />} {mine ? (mine.status === 'yes' ? 'بحضر · تعديل الرد' : 'ما أقدر · تعديل الرد') : 'تأكيد الحضور'}
      </button>}
    </section>
  )
}

function AlbumCard({ details, open }) {
  const { media, outing } = details
  return (
    <section className="panel side-panel album-card" aria-labelledby="album-title">
      <div className="heading-with-icon"><span className="section-icon album-icon"><Images size={21} /></span><h2 id="album-title">ألبوم الطلعة</h2></div>
      {media.length ? <div className="thumbnails">{media.slice(0, 4).map((file) => (
        <button type="button" key={file.id} onClick={() => open({ kind: 'gallery', selected: file.id })} aria-label={file.filename}>
          {file.mime.startsWith('image/') ? <img src={fileUrl(outing.token, file.id)} alt="" loading="lazy" /> : <span><Images size={23} /></span>}
        </button>
      ))}</div> : <p className="album-empty">صور ومقاطع الطلعة تظهر هنا.</p>}
      {media.length > 0 && <button className="button text-button gallery-link" type="button" onClick={() => open({ kind: 'gallery' })}>عرض الألبوم <ArrowLeft size={16} /></button>}
      <button className="button outline upload-button" type="button" onClick={() => open({ kind: 'upload' })}><ImagePlus size={17} /> إضافة صور أو مقاطع</button>
    </section>
  )
}

function ArchiveList({ outings, navigate, empty }) {
  if (!outings.length) return <p className="panel archive-empty">{empty}</p>
  return <ul className="panel archive-list">{outings.map((outing) => {
    const href = `/outing/${outing.token}`
    return <li key={outing.token}>
      <a className="archive-row" href={href} onClick={(event) => navigate(event, href)}>
        <time className="archive-date" dateTime={outing.date}>
          <strong>{dateLabel(outing.date, { day: 'numeric' })}</strong>{dateLabel(outing.date, { month: 'short' })}
        </time>
        <span className="archive-details">
          <strong>{outing.title}</strong>
          <span><MapPin size={15} /> {outing.location} {outing.photos > 0 && <><Images size={15} /> {number(outing.photos)}</>}</span>
        </span>
        <ArrowLeft size={18} aria-hidden="true" />
      </a>
    </li>
  })}</ul>
}

const emptyArchive = 'بتظهر هنا الطلعات بعد ما يمرّ تاريخها.'
const inviteForArchive = 'افتح رابط القروب على هذا الجهاز عشان تظهر لك الطلعات القادمة والسابقة.'

function ArchivePage({ summary, navigate }) {
  const hasAccess = summary.admin || summary.group || summary.upcoming.length > 0
  return <section className="archive-page">
    <div className="page-heading"><span className="section-icon"><Archive size={23} /></span><h1>أرشيف الطلعات</h1></div>
    <ArchiveList outings={summary.archive} navigate={navigate} empty={hasAccess ? emptyArchive : inviteForArchive} />
  </section>
}

function HomePage({ summary, navigate, open, shareGroup }) {
  const hasAccess = summary.admin || summary.group || summary.upcoming.length > 0
  const recent = summary.archive.slice(0, 5)
  return <>
    <section className="welcome-hero" aria-labelledby="welcome-title">
      <div className="welcome-content">
        <h1 id="welcome-title">حيّاكم في طلعتنا</h1>
        <p>نسّقوا طلعتكم الجاية وارجعوا لصور ومقاطع الطلعات السابقة.</p>
        <div className="welcome-actions">
          <button type="button" className="button primary welcome-create" onClick={() => open({ kind: 'outing' })}>
            <Plus size={19} /> إنشاء طلعة جديدة
          </button>
          {summary.groupToken && <button type="button" className="button outline group-share" onClick={shareGroup}>
            <Share2 size={17} /> مشاركة رابط القروب
          </button>}
        </div>
      </div>
      {summary.upcoming.length > 0 && <section className="welcome-upcoming" aria-labelledby="upcoming-title">
        <h2 id="upcoming-title"><CalendarDays size={17} /> الطلعات القادمة</h2>
        <ul className="upcoming-list">{summary.upcoming.map((outing) => {
          const href = `/outing/${outing.token}`
          return <li key={outing.token}><a href={href} onClick={(event) => navigate(event, href)}>
            <span><strong>{outing.title}</strong><time dateTime={outing.date}>{dateLabel(outing.date)}</time></span>
            <ArrowLeft size={17} aria-hidden="true" />
          </a></li>
        })}</ul>
      </section>}
    </section>
    <section className="home-archive" aria-labelledby="past-outings-title">
      <div className="home-section-heading">
        <h2 id="past-outings-title"><Archive size={20} /> الطلعات السابقة</h2>
        {summary.archive.length > recent.length && <a className="button text-button" href="/archive" onClick={(event) => navigate(event, '/archive')}>
          عرض الأرشيف <ArrowLeft size={16} aria-hidden="true" />
        </a>}
      </div>
      <ArchiveList outings={recent} navigate={navigate} empty={hasAccess ? emptyArchive : inviteForArchive} />
    </section>
  </>
}

function ManagePage({ open }) {
  return <div className="panel empty-page landing">
    <span className="section-icon"><KeyRound size={23} /></span>
    <h1>إدارة الطلعات</h1>
    <p>اكتب مفتاح الإدارة عشان تنشئ الطلعات وتديرها.</p>
    <button className="button primary" type="button" onClick={() => open({ kind: 'login' })}>دخول المنظّم</button>
  </div>
}

function routeOf(path) {
  const [type, token] = path.split('/').filter(Boolean)
  return { type: type || 'home', token }
}

export default function App() {
  const [path, setPath] = useState(window.location.pathname)
  const [page, setPage] = useState(null)
  const [problem, setProblem] = useState('')
  const [dialog, setDialog] = useState(null)
  const [notice, setNotice] = useState('')
  const requestRevision = useRef(0)
  const noticeTimer = useRef(null)

  const refresh = useCallback(async (signal, background = false) => {
    const revision = ++requestRevision.current
    const route = routeOf(path)
    try {
      const summary = await api('bootstrap', route.type === 'group' ? { group: route.token || '' } : { demo: route.type === 'home' ? '1' : '0' }, undefined, signal)
      const event = route.type === 'outing' ? await api('outing', { outing: route.token || '' }, undefined, signal) : null
      if (revision === requestRevision.current && !signal?.aborted) {
        setPage({ path, summary, event })
        setProblem('')
      }
    } catch (error) {
      if (!background && revision === requestRevision.current && !signal?.aborted) setProblem(error.message)
    }
  }, [path])

  useEffect(() => {
    const sync = () => { setPath(window.location.pathname); setDialog(null); setProblem('') }
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    refresh(controller.signal)
    const poll = () => {
      if (document.visibilityState === 'visible') refresh(controller.signal, true)
    }
    const timer = window.setInterval(poll, 20_000)
    window.addEventListener('focus', poll)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', poll)
    }
  }, [refresh])

  function go(next) {
    if (next === path) return
    window.history.pushState({}, '', next)
    setPath(next)
    setDialog(null)
    setProblem('')
    window.scrollTo(0, 0)
  }

  function navigate(event, next) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    event.preventDefault()
    go(next)
  }

  function toast(message) {
    setNotice(message)
    window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(''), 3200)
  }

  async function share(relative, title, native = false) {
    const link = new URL(relative, window.location.origin).href
    if (native && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url: link })
        return
      } catch (error) {
        if (error?.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(link)
      toast('تم نسخ الرابط')
    } catch {
      setDialog({ kind: 'share', link, title })
    }
  }

  const state = page?.path === path ? page : null
  const details = state?.event
  const summary = state?.summary
  const manageLogin = path === '/manage' && summary?.legacyLogin && !summary.admin
  const isHome = !details && path !== '/archive' && !manageLogin
  const shareGroup = () => share(`/group/${summary.groupToken}`, 'رابط القروب والأرشيف', true)

  async function submit(op, data, message) {
    const result = await api(op, {}, data)
    setDialog(null)
    const destination = op === 'saveOuting' ? `/outing/${result.token}` : op === 'login' ? '/' : path
    if (destination !== path) go(destination)
    else if (result.outing) {
      ++requestRevision.current
      setPage((current) => current?.path === path ? { ...current, event: result } : current)
    } else await refresh()
    toast(message)
  }

  return <>
    <Header state={state || page} path={path} navigate={navigate} open={setDialog} loading={!state} />
    <main className="layout" id="main">
      {problem ? <div className="panel empty-page"><p>{problem}</p><button className="button outline" type="button" onClick={() => refresh()}>إعادة المحاولة</button></div> : !state ? (
        <div className="loading" role="status">جاري التحميل…</div>
      ) : path === '/archive' ? <ArchivePage summary={summary} navigate={navigate} /> : details ? (
        <>
          {summary.upcoming.length > 1 && !details.outing.past && <label className="outing-selector">الطلعات القادمة <span><select value={details.outing.token} onChange={(event) => go(`/outing/${event.target.value}`)}>
            {summary.upcoming.map((entry) => <option key={entry.token} value={entry.token}>{entry.title} · {dateLabel(entry.date)}</option>)}
          </select><ChevronDown size={16} /></span></label>}
          <OutingHeader details={details} open={setDialog} share={share} />
          <div className="dashboard">
            <Checklist details={details} open={setDialog} key={details.outing.token} />
            <aside className="side-column"><AttendanceCard details={details} open={setDialog} /><AlbumCard details={details} open={setDialog} /></aside>
          </div>
        </>
      ) : manageLogin ? <ManagePage open={setDialog} /> : <HomePage summary={summary} navigate={navigate} open={setDialog} shareGroup={shareGroup} />}
      {(summary?.demo || (summary?.groupToken && !isHome)) && <footer className="footer">
        {summary.groupToken && !isHome && <button type="button" className="button text-button" onClick={() => share(`/group/${summary.groupToken}`, 'رابط القروب والأرشيف')}><Link2 size={17} /> نسخ رابط القروب والأرشيف</button>}
        {summary.demo && <span>معاينة · بيانات تجريبية</span>}
      </footer>}
    </main>
    {dialog && <Dialog close={() => setDialog(null)} key={`${dialog.kind}-${dialog.assignment?.id || dialog.selected || ''}`}>
      <DialogContent dialog={dialog} details={details} summary={summary} submit={submit} open={setDialog} done={async (message) => { setDialog(null); await refresh(); toast(message) }} />
    </Dialog>}
    <div className={`toast ${notice ? 'show' : ''}`} role="status">{notice && <><Check size={17} />{notice}<button type="button" aria-label="إغلاق التنبيه" onClick={() => setNotice('')}><X size={16} /></button></>}</div>
  </>
}
