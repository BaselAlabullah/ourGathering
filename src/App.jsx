import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Archive, ArrowLeft, CalendarDays, Check, ChevronDown, ClipboardList, Clock3, Ellipsis, ExternalLink, House, ImagePlus,
  Images, KeyRound, LockKeyhole, MapPin, Pencil, Play, Plus, Share2, TentTree, Trash2, UserRoundPlus, UsersRound, X,
} from 'lucide-react'
import { api, assigned, dateLabel, fileUrl, itemPriorities, number, outingPath, timeLabel } from './client.js'
import { Dialog, DialogContent } from './Dialogs.jsx'

function Header({ path, navigate, open, loading }) {
  const home = path === '/' || path.startsWith('/group/') || path === '/manage'
  return (
    <header className="topbar">
      <div className="header-inner">
        <a href="/" className="brand" onClick={(event) => navigate(event, '/')}>
          <span className="brand-mark"><TentTree size={22} strokeWidth={1.8} /></span>
          <span>طلعتنا</span>
        </a>
        <nav className="navigation" aria-label="روابط التطبيق">
          <a aria-current={home ? 'page' : undefined} href="/" onClick={(event) => navigate(event, '/')}>
            <House size={17} /> <span>الرئيسية</span>
          </a>
          <a aria-current={path === '/archive' ? 'page' : undefined} href="/archive" onClick={(event) => navigate(event, '/archive')}>
            <Archive size={17} /> <span>الأرشيف</span>
          </a>
        </nav>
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
          {admin && <button type="button" className="icon-button destructive" aria-label="حذف الطلعة" title="حذف الطلعة" onClick={() => open({ kind: 'removeOuting' })}><Trash2 size={17} /></button>}
          {admin && <button type="button" className="icon-button" aria-label="تعديل الطلعة" title="تعديل الطلعة" onClick={() => open({ kind: 'outing', value: outing })}><Pencil size={17} /></button>}
          <button type="button" className="button outline share-button" onClick={() => share(outingPath(outing), 'رابط الطلعة')}><Share2 size={17} /> <span>مشاركة الرابط</span></button>
        </div>
      </div>
      {outing.notes && <p className="outing-note">{outing.notes}</p>}
    </section>
  )
}

function ItemRow({ item, open }) {
  const remaining = item.quantity - assigned(item)
  const full = remaining === 0
  const priority = itemPriorities[item.priority]
  const showRemaining = !full && item.quantity > 1
  return (
    <li className="item-row">
      <div className="item-info">
        <span className="item-label">
          <span className="item-name">{item.title}</span>
          {priority && <span className={`item-priority ${item.priority}`}>{priority}</span>}
        </span>
        {(showRemaining || item.assignments.length > 0) && <span className="item-caption">
          {showRemaining && <span className="item-remaining">باقي {number(remaining)}</span>}
          {item.assignments.map((assignment) => {
            const { id, name, quantity, mine } = assignment
            const label = item.quantity > 1 ? `${name} (${number(quantity)})` : name
            return mine ? <button key={id} type="button" className="assignment-name assignment-edit"
              aria-label={`تعديل تكفّل ${name}`} onClick={() => open({ kind: 'claim', item, assignment })}>
              <span>{label}</span><Pencil size={12} aria-hidden="true" />
            </button> : <span key={id} className="assignment-name">{label}</span>
          })}
        </span>}
      </div>
      <div className="item-actions">
        {full ? <span className="item-complete"><Check size={15} aria-hidden="true" /> مكتمل</span> :
          <button type="button" className="button claim" onClick={() => open({ kind: 'claim', item })}>أتكفّل</button>}
        <button type="button" className="item-menu" aria-label={`إدارة ${item.title}`} title={`إدارة ${item.title}`} onClick={() => open({ kind: 'itemMenu', item })}><Ellipsis size={19} /></button>
      </div>
    </li>
  )
}

function Checklist({ details, open }) {
  const [filter, setFilter] = useState('remaining')
  const { items } = details
  const completed = items.filter((item) => assigned(item) === item.quantity)
  const filters = [
    { id: 'remaining', label: 'المتبقي', results: items.filter((item) => assigned(item) < item.quantity), empty: 'كل الأغراض مكتملة.' },
    { id: 'completed', label: 'المكتملة', results: completed, empty: 'ما فيه أغراض مكتملة للحين.' },
    { id: 'mine', label: 'عليّ', results: items.filter((item) => item.assignments.some((assignment) => assignment.mine)), empty: 'الأغراض اللي تتكفّل بها من هذا الجهاز تظهر هنا.' },
    { id: 'all', label: 'الكل', results: items },
  ]
  const { results: visible, empty } = filters.find(({ id }) => id === filter)
  const sections = [['supply', 'الأغراض'], ['role', 'الأدوار']]
  return (
    <section className="panel checklist" aria-labelledby="list-title">
      <div className="panel-heading">
        <div className="heading-with-icon">
          <span className="section-icon"><ClipboardList size={21} /></span>
          <div><h2 id="list-title">قائمة الطلعة</h2><p>{number(completed.length)} من {number(items.length)} أغراض مكتملة</p></div>
        </div>
        <button className="button outline compact" type="button" onClick={() => open({ kind: 'item' })}><Plus size={16} /> إضافة غرض</button>
      </div>
      <progress aria-label="نسبة اكتمال الأغراض" max={items.length || 1} value={completed.length} />
      <div className="filters" role="group" aria-label="فلترة الأغراض">
        {filters.map(({ id, label, results }) => <button type="button" key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} <span>{number(results.length)}</span></button>)}
      </div>
      {sections.map(([id, label]) => {
        const rows = visible.filter((item) => item.kind === id)
        if (!rows.length) return null
        return <section className="item-section" key={id}>
          <h3>{label}</h3>
          <ul className="item-list">{rows.map((item) => <ItemRow key={item.id} item={item} open={open} />)}</ul>
        </section>
      })}
      {!visible.length && <p className="empty-inline">{items.length ? empty : 'القائمة فاضية حاليًا.'}</p>}
      {(filter === 'remaining' || filter === 'all') && <button className="button text-button role-add" type="button" onClick={() => open({ kind: 'item', itemKind: 'role' })}><Plus size={15} /> إضافة دور</button>}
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
      <div className="attendance-actions">
        {details.outing.past ? <p className="attendance-closed"><LockKeyhole size={15} /> أُغلق تسجيل الحضور</p> : <>
          <button className="button primary" type="button" onClick={() => open({ kind: 'attendance', value: mine })}>
            {mine ? <Pencil size={16} /> : <Check size={18} />} {mine ? (mine.status === 'yes' ? 'بحضر · تعديل الرد' : 'ما أقدر · تعديل الرد') : 'تأكيد الحضور'}
          </button>
          <button className="button outline" type="button" onClick={() => open({ kind: 'addGuest' })}><UserRoundPlus size={16} /> إضافة ضيف</button>
        </>}
      </div>
    </section>
  )
}

function AlbumCard({ details, open }) {
  const { media, outing } = details
  return (
    <section className="panel side-panel album-card" aria-labelledby="album-title">
      <div className="heading-with-icon"><span className="section-icon album-icon"><Images size={21} /></span><h2 id="album-title">ألبوم الطلعة</h2></div>
      {media.length ? <div className="thumbnails">{media.slice(0, 4).map((file) => {
        const src = fileUrl(outing.token, file.id)
        return <button type="button" key={file.id} onClick={() => open({ kind: 'gallery', selected: file.id })} aria-label={file.filename}>
          {file.mime.startsWith('video/') ? <>
            <video src={src} preload="metadata" muted playsInline aria-hidden="true"
              onLoadedMetadata={event => { event.currentTarget.currentTime = 0.1 }} />
            <span className="thumbnail-play"><Play size={17} aria-hidden="true" /></span>
          </> : <img src={src} alt="" loading="lazy" />}
        </button>
      })}</div> : <p className="album-empty">صور ومقاطع الطلعة تظهر هنا.</p>}
      {media.length > 0 && <button className="button text-button gallery-link" type="button" onClick={() => open({ kind: 'gallery' })}>عرض الألبوم <ArrowLeft size={16} /></button>}
      <button className="button outline upload-button" type="button" onClick={() => open({ kind: 'upload' })}><ImagePlus size={17} /> إضافة صور أو مقاطع</button>
    </section>
  )
}

function ArchiveList({ outings, navigate }) {
  if (!outings.length) return <p className="panel archive-empty">بتظهر هنا الطلعات بعد ما يمرّ تاريخها.</p>
  return <ul className="panel archive-list">{outings.map((outing) => {
    const href = outingPath(outing)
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

function ArchivePage({ summary, navigate }) {
  return <section className="archive-page">
    <div className="page-heading"><span className="section-icon"><Archive size={23} /></span><h1>أرشيف الطلعات</h1></div>
    <ArchiveList outings={summary.archive} navigate={navigate} />
  </section>
}

function HomePage({ summary, navigate, open }) {
  const recent = summary.archive.slice(0, 5)
  return <>
    <section className="welcome-hero" aria-labelledby="welcome-title">
      <div className="welcome-content">
        <h1 id="welcome-title">حيّاكم في طلعتنا</h1>
        <p>نسّقوا طلعتكم الجاية وارجعوا لصور ومقاطع الطلعات السابقة.</p>
        <button type="button" className="button primary welcome-create" onClick={() => open({ kind: 'outing' })}>
          <Plus size={19} /> إنشاء طلعة جديدة
        </button>
      </div>
      {summary.upcoming.length > 0 && <section className="welcome-upcoming" aria-labelledby="upcoming-title">
        <h2 id="upcoming-title"><CalendarDays size={17} /> الطلعات القادمة</h2>
        <ul className="upcoming-list">{summary.upcoming.map((outing) => {
          const href = outingPath(outing)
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
      <ArchiveList outings={recent} navigate={navigate} />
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
      const summary = await api('bootstrap', { demo: route.type === 'home' ? '1' : '0' }, undefined, signal)
      const event = route.type === 'outing' ? await api('outing', { outing: decodeURIComponent(route.token || '') }, undefined, signal) : null
      if (revision === requestRevision.current && !signal?.aborted && window.location.pathname === path) {
        const nextPath = event ? outingPath(event.outing) : path
        if (nextPath !== path) {
          window.history.replaceState(window.history.state, '', nextPath + window.location.search + window.location.hash)
          setPath(nextPath)
        }
        setPage({ path: nextPath, summary, event })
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

  async function share(relative, title) {
    const link = decodeURI(new URL(relative, window.location.origin).href)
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

  async function submit(op, data, message) {
    const result = await api(op, {}, data)
    setDialog(null)
    let destination = path
    if (op === 'saveOuting') destination = outingPath(result)
    if (op === 'login' || op === 'removeOuting') destination = '/'
    if (destination !== path) go(destination)
    else if (result.outing) {
      ++requestRevision.current
      setPage((current) => current?.path === path ? { ...current, event: result } : current)
    } else await refresh()
    toast(message)
  }

  return <>
    <Header path={path} navigate={navigate} open={setDialog} loading={!state} />
    <main className="layout" id="main">
      {problem ? <div className="panel empty-page"><p>{problem}</p><button className="button outline" type="button" onClick={() => refresh()}>إعادة المحاولة</button></div> : !state ? (
        <div className="loading" role="status">جاري التحميل…</div>
      ) : path === '/archive' ? <ArchivePage summary={summary} navigate={navigate} /> : details ? (
        <>
          {summary.upcoming.length > 1 && !details.outing.past && <label className="outing-selector">الطلعات القادمة <span><select value={outingPath(details.outing)} onChange={(event) => go(event.target.value)}>
            {summary.upcoming.map((entry) => <option key={entry.token} value={outingPath(entry)}>{entry.title} · {dateLabel(entry.date)}</option>)}
          </select><ChevronDown size={16} /></span></label>}
          <OutingHeader details={details} open={setDialog} share={share} />
          <div className="dashboard">
            <Checklist details={details} open={setDialog} key={details.outing.token} />
            <aside className="side-column"><AttendanceCard details={details} open={setDialog} /><AlbumCard details={details} open={setDialog} /></aside>
          </div>
        </>
      ) : manageLogin ? <ManagePage open={setDialog} /> : <HomePage summary={summary} navigate={navigate} open={setDialog} />}
      {summary?.demo && <footer className="footer">معاينة · بيانات تجريبية</footer>}
    </main>
    {dialog && <Dialog close={() => setDialog(null)} key={`${dialog.kind}-${dialog.assignment?.id || dialog.selected || ''}`}>
      <DialogContent dialog={dialog} details={details} summary={summary} submit={submit} open={setDialog} done={async (message) => { setDialog(null); await refresh(); toast(message) }} />
    </Dialog>}
    <div className={`toast ${notice ? 'show' : ''}`} role="status">{notice && <><Check size={17} />{notice}<button type="button" aria-label="إغلاق التنبيه" onClick={() => setNotice('')}><X size={16} /></button></>}</div>
  </>
}
