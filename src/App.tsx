import { useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { sb, read, write, push, pull, BUILTIN, ATTS, Cache, Doc, Profile, Workout } from './store'
import { Chips, Editor, Num, Summary, blank, day, muscles, show, toKg } from './ui'

const today = () => new Date().toLocaleDateString('en-CA')
const uuid = () => crypto.randomUUID()

// The saved login, so the app still opens offline. Supabase removes it on sign out.
const stored = () => read<Session | null>(`sb-${new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split('.')[0]}-auth-token`, null)

export default function App() {
  const [s, setS] = useState<Session | null | undefined>(() => stored() ?? undefined)
  useEffect(() => {
    sb.auth.getSession().then(r => setS(r.data.session ?? stored()))
    const { data } = sb.auth.onAuthStateChange((_, x) => setS(x ?? stored()))
    return () => data.subscription.unsubscribe()
  }, [])
  return s === undefined ? <main>Loading…</main> : s ? <Main key={s.user.id} uid={s.user.id} /> : <Login />
}

function Login() {
  const [email, setE] = useState(''), [pw, setP] = useState(''), [msg, setM] = useState('')
  const go = async (up: boolean) => {
    const c = { email, password: pw }
    const { data, error } = up ? await sb.auth.signUp(c) : await sb.auth.signInWithPassword(c)
    setM(error ? error.message : up && !data.session ? 'Check your email to confirm, then sign in.' : '')
  }
  return <main><h1>RepTracker</h1>
    <button className="main" onClick={() => sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } })}>Continue with Google</button>
    <input type="email" placeholder="Email" value={email} onChange={e => setE(e.target.value)} />
    <input type="password" placeholder="Password" value={pw} onChange={e => setP(e.target.value)} />
    <div className="line"><button onClick={() => go(false)}>Sign in</button><button onClick={() => go(true)}>Create account</button></div>
    <p role="alert">{msg}</p></main>
}

function Main({ uid }: { uid: string }) {
  const key = `rt:${uid}`
  const [cache, setCache] = useState<Cache>(() => read(key, { docs: {}, pending: {}, loaded: false }))
  const ref = useRef(cache)
  const update = (f: (c: Cache) => Cache) => { ref.current = f(ref.current); write(key, ref.current); setCache(ref.current) }
  const busy = useRef(false), again = useRef(false)
  const sync = async () => {
    if (busy.current) { again.current = true; return }
    busy.current = true
    try { do {
      again.current = false
      await push(() => ref.current, (id, sent) => update(c => {
        if (c.pending[id] !== sent) return c // edited again while uploading
        const pending = { ...c.pending }; delete pending[id]; return { ...c, pending }
      }))
      const docs = await pull()
      if (docs) update(c => {
        for (const [id, d] of Object.entries(c.pending)) { if (d) docs[id] = d; else delete docs[id] }
        return { ...c, docs, loaded: true }
      })
    } while (again.current) } finally { busy.current = false }
  }
  const putMany = (items: [string, Doc | null][]) => {
    update(c => {
      const docs = { ...c.docs }, pending = { ...c.pending }
      for (const [id, doc] of items) { if (doc) docs[id] = doc; else delete docs[id]; pending[id] = doc }
      return { ...c, docs, pending }
    })
    void sync()
  }
  const put = (id: string, doc: Doc | null) => putMany([[id, doc]])
  useEffect(() => {
    void sync(); const on = () => void sync()
    addEventListener('online', on); document.addEventListener('visibilitychange', on)
    return () => { removeEventListener('online', on); document.removeEventListener('visibilitychange', on) }
  }, [])

  const [draft, setDraftState] = useState<Workout | null>(() => read(key + ':draft', null))
  const setDraft = (w: Workout | null) => { write(key + ':draft', w); setDraftState(w) }
  const [refId, setRefState] = useState<string>(() => read(key + ':ref', ''))
  const setRef = (id: string) => { write(key + ':ref', id); setRefState(id) }
  const [tab, setTab] = useState('Today'), [edit, setEdit] = useState<{ kind: 'workout' | 'template'; w: Workout } | null>(null)
  const [warn, setWarn] = useState<Workout | null>(null), [skip, setSkip] = useState(false)
  const [filter, setF] = useState(''), [q, setQ] = useState(''), [sheet, setSheet] = useState(false), [first, setFirst] = useState('')
  const [picked, setPicked] = useState<string[]>([])

  const p: Profile | undefined = cache.docs[uid]?.data
  const saveP = (x: Profile) => put(uid, { kind: 'profile', data: x })
  if (!p) return cache.loaded ? <Setup save={saveP} />
    : <main>Connect to the internet once to load your account.<button onClick={() => void sync()}>Try again</button></main>

  const of = (kind: string) => Object.values(cache.docs).filter(d => d.kind === kind).map(d => d.data as Workout)
  const history = of('workout').sort((a, b) => b.date.localeCompare(a.date))
  const templates = of('template')
  const reference = history.find(w => w.id === refId)

  const start = (t?: Workout) => setDraft({ id: uuid(), date: today(), name: t?.name ?? (picked.join(' + ') || 'Workout'),
    ex: t?.ex.map(e => ({ ...e, pin: !!p.pins?.includes(e.name), sets: e.sets.map(x => ({ ...blank(p, e.bw), d: !!x.d })) })) ?? [] })
  const clean = (w: Workout) => ({ ...w, ex: w.ex.map(e => ({ ...e, sets: e.sets.filter(x => x.r || x.a) })).filter(e => e.sets.length) })
  const finish = () => {
    const w = clean(draft!)
    if (!w.ex.length) return alert('Enter reps for at least one set first.')
    put(w.id, { kind: 'workout', data: w }); setDraft(null); setRef(''); setPicked([]); setTab('History')
  }
  const saveEdit = () => {
    const { kind, w } = edit!, data = kind === 'workout' ? clean(w) : w
    if (!data.ex.length) return alert('Add at least one exercise with a set.')
    put(w.id, { kind, data }); setEdit(null)
  }

  // name === null deletes from the list only; past workouts keep it
  const manage = (type: 'ex' | 'att', old: string, name: string | null) => {
    const taken = type === 'ex' ? [...BUILTIN, ...p.custom].map(x => x.name) : [...ATTS, ...p.atts]
    if (name && taken.some(t => t !== old && t.toLowerCase() === name.toLowerCase())) return alert('That name is already in your list.')
    const swap = (list: string[]) => list.flatMap(x => x !== old ? [x] : name ? [name] : [])
    const next: Profile = type === 'att' ? { ...p, atts: swap(p.atts) } : { ...p, pins: swap(p.pins ?? []),
      custom: p.custom.flatMap(x => x.name !== old ? [x] : name ? [{ ...x, name }] : []) }
    const items: [string, Doc | null][] = [[uid, { kind: 'profile', data: next }]]
    if (name) {
      const field = type === 'ex' ? 'name' : 'att'
      const fix = (w: Workout) => ({ ...w, ex: w.ex.map(e => e[field] === old ? { ...e, [field]: name } : e) })
      for (const [id, d] of Object.entries(cache.docs))
        if (d.kind !== 'profile' && d.data.ex.some((e: any) => e[field] === old)) items.push([id, { kind: d.kind, data: fix(d.data) }])
      if (draft) setDraft(fix(draft))
    }
    putMany(items)
  }

  const importFile = async (file: File) => {
    try {
      const items: [string, Doc][] = []
      for (const [id, d] of Object.entries<any>(JSON.parse(await file.text()))) {
        const x = d?.data
        if (d?.kind === 'profile' && x?.bw > 0) {
          items.push([uid, { kind: 'profile', data: { ...fresh, ...x, custom: Array.isArray(x.custom) ? x.custom : [], atts: Array.isArray(x.atts) ? x.atts : [] } }])
        } else if ((d?.kind === 'workout' || d?.kind === 'template') && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
          && typeof x?.name === 'string' && typeof x.date === 'string' && Array.isArray(x.ex)
          && x.ex.every((e: any) => typeof e?.name === 'string' && Array.isArray(e.sets) && e.sets.every((v: any) => v && typeof v === 'object'))) {
          items.push([id, { kind: d.kind, data: { ...x, id } }])
        }
      }
      if (!items.length) return alert('No RepTracker data found in that file.')
      const count = items.filter(i => i[1].kind !== 'profile').length
      if (!confirm(`Import ${count} workouts and templates? Matching ones and your profile will be replaced by the backup. Nothing else is deleted.`)) return
      putMany(items); alert('Import complete.')
    } catch { alert('Could not read that file. Choose a RepTracker export (.json).') }
  }

  if (edit) return <main>
    <Editor w={edit.w} p={p} saveP={saveP} template={edit.kind === 'template'} onChange={w => setEdit({ ...edit, w })} />
    <button className="main" onClick={saveEdit}>Save {edit.kind}</button><button onClick={() => setEdit(null)}>Cancel</button></main>

  return <main>
    {Object.keys(cache.pending).length > 0 && <p className="pending">Saved on this phone, waiting to upload.</p>}

    {tab === 'Today' && (draft ? <>
      <Editor w={draft} p={p} saveP={saveP} onChange={setDraft} onOpen={setFirst} />
      <button className="main" onClick={finish}>Finish Workout</button>
      <button onClick={() => confirm('Discard this workout?') && setDraft(null)}>Discard</button>
      <button className="ref" onClick={() => reference ? setSheet(true) : setTab('History')}>
        {reference ? `📌 ${reference.name}, ${day(reference.date)}` : 'Add reference'}</button>
      {sheet && reference && <div className="sheet">
        <button className="main" onClick={() => setSheet(false)}>Back to workout</button>
        <h2>{day(reference.date)}</h2><Summary w={reference} p={p} first={first} />
        <button onClick={() => { setRef(''); setSheet(false) }}>Remove reference</button></div>}
    </> : <>
      <h1>What are you training?</h1>
      <Chips on={picked} pick={m => setPicked(picked.includes(m) ? picked.filter(x => x !== m) : [...picked, m])} />
      <button className="main" disabled={!picked.length} onClick={() => start()}>Start workout</button>
      {templates.length > 0 && <h2>Or use a template</h2>}
      {templates.map(t => <button className="row" key={t.id} onClick={() => start(t)}>{t.name}</button>)}
    </>)}

    {tab === 'History' && <>
      {draft && <button className="main" onClick={() => setTab('Today')}>Back to today's workout</button>}
      <Chips on={[filter]} pick={m => setF(filter === m ? '' : m)} />
      <input placeholder="Search exercise or attachment" value={q} onChange={e => setQ(e.target.value)} />
      {history.filter(w => (!filter || muscles(w).includes(filter)) && w.ex.some(e => `${e.name} ${e.att}`.toLowerCase().includes(q.toLowerCase()))).map(w =>
        <details key={w.id}><summary><b>{day(w.date)}</b> {w.name}<small>{muscles(w).join(', ')}</small></summary>
          <Summary w={w} p={p} />
          <div className="line">
            <button onClick={() => { setRef(w.id); if (draft) setTab('Today') }}>{refId === w.id ? '📌 Referenced' : 'Use as reference'}</button>
            <button onClick={() => p.warn ? (setSkip(false), setWarn(w)) : setEdit({ kind: 'workout', w })}>Edit</button>
            <button onClick={() => setEdit({ kind: 'template', w: { ...w, id: uuid() } })}>Make template</button>
            <button onClick={() => confirm('Delete this workout for good?') && put(w.id, null)}>Delete</button>
          </div></details>)}
      {!history.length && <p>Finish a workout and it shows up here.</p>}
    </>}

    {tab === 'Templates' && <>
      <button className="main" onClick={() => setEdit({ kind: 'template', w: { id: uuid(), date: today(), name: 'New template', ex: [] } })}>New template</button>
      {templates.map(t => <div className="line" key={t.id}><b>{t.name}</b>
        <button onClick={() => setEdit({ kind: 'template', w: t })}>Edit</button>
        <button onClick={() => confirm('Delete this template?') && put(t.id, null)}>Delete</button></div>)}
    </>}

    {tab === 'Settings' && <>
      <Fields p={p} save={saveP} />
      <label className="check"><input type="checkbox" checked={p.warn} onChange={e => saveP({ ...p, warn: e.target.checked })} />Warn before editing past workouts</label>
      <button onClick={() => {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob([JSON.stringify(cache.docs, null, 2)], { type: 'application/json' }))
        a.download = `reptracker-${today()}.json`; a.click()
      }}>Export my data</button>
      <label>Import from backup<input type="file" accept=".json,application/json" onChange={e => {
        const file = e.target.files?.[0]; e.target.value = ''; if (file) void importFile(file)
      }} /></label>
      {[{ type: 'ex' as const, title: 'Your custom exercises', names: p.custom.map(x => x.name) },
        { type: 'att' as const, title: 'Your custom attachments', names: p.atts }].map(g => g.names.length > 0 && <div key={g.type}>
        <h2>{g.title}</h2>
        {g.names.map(n => <div className="line" key={n}><b>{n}</b>
          <button onClick={() => { const to = prompt('New name', n)?.trim(); if (to && to !== n) manage(g.type, n, to) }}>Rename</button>
          <button onClick={() => confirm(`Delete "${n}" from your list? Past workouts keep it.`) && manage(g.type, n, null)}>Delete</button></div>)}
      </div>)}
      <button onClick={() => Object.keys(ref.current.pending).length ? alert('Some changes are not uploaded yet. Go online first.') : sb.auth.signOut()}>Sign out</button>
    </>}

    {warn && <div className="sheet" role="dialog"><h2>You are about to change past workout data, are you sure?</h2>
      <label className="check"><input type="checkbox" checked={skip} onChange={e => setSkip(e.target.checked)} />Don't ask later</label>
      <button className="main" onClick={() => { if (skip) saveP({ ...p, warn: false }); setEdit({ kind: 'workout', w: warn }); setWarn(null) }}>Edit workout</button>
      <button onClick={() => setWarn(null)}>Cancel</button></div>}

    <nav>{['Today', 'History', 'Templates', 'Settings'].map(t => <button key={t} aria-current={tab === t} onClick={() => setTab(t)}>{t}</button>)}</nav>
  </main>
}

const fresh: Profile = { bw: 0, unit: 'kg', hUnit: 'cm', sets: 3, warn: true, custom: [], atts: [] }
function Setup({ save }: { save: (p: Profile) => void }) {
  const [p, setP] = useState(fresh)
  return <main><h1>Set up your profile</h1><Fields p={p} save={setP} />
    <button className="main" disabled={!p.bw} onClick={() => save(p)}>Start using RepTracker</button></main>
}

function Fields({ p, save }: { p: Profile; save: (p: Profile) => void }) {
  const inches = p.height ? Math.round(p.height / 2.54) : 0
  const feet = (ft: number, inch: number) => save({ ...p, height: (ft * 12 + inch) * 2.54 || undefined })
  const bmi = p.height && p.bw ? (p.bw / (p.height / 100) ** 2).toFixed(1) : null
  const sel = (label: string, value: string | number, opts: (string | number)[], set: (v: string) => void) =>
    <label>{label}<select value={value} onChange={e => set(e.target.value)}>{opts.map(o => <option key={o} value={o}>{o || 'Not set'}</option>)}</select></label>
  return <>
    {sel('Weight unit', p.unit, ['kg', 'lbs'], v => save({ ...p, unit: v as Profile['unit'] }))}
    <Num key={p.unit} label={`Bodyweight (${p.unit}), required`} value={p.bw ? show(p.bw, p) : ''} onChange={n => save({ ...p, bw: toKg(n, p) ?? 0 })} />
    {sel('Sets per exercise', p.sets, [3, 4], v => save({ ...p, sets: Number(v) }))}
    {sel('Height unit', p.hUnit, ['cm', 'ft'], v => save({ ...p, hUnit: v as Profile['hUnit'] }))}
    {p.hUnit === 'cm'
      ? <Num label="Height (cm), optional" value={p.height ? String(Math.round(p.height)) : ''} onChange={n => save({ ...p, height: n ?? undefined })} />
      : <div className="line">
        <Num label="Feet" value={inches ? String(Math.floor(inches / 12)) : ''} onChange={n => feet(n ?? 0, inches % 12)} />
        <Num label="Inches" value={inches ? String(inches % 12) : ''} onChange={n => feet(Math.floor(inches / 12), n ?? 0)} /></div>}
    {sel('Gender, optional', p.gender ?? '', ['', 'Male', 'Female'], v => save({ ...p, gender: v || undefined }))}
    {bmi && <p>BMI {bmi}</p>}
  </>
}
