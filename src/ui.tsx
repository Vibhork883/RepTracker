import { useState } from 'react'
import { ATTS, BUILTIN, MUSCLES, Ex, Profile, Set_, Workout } from './store'

export const LB = 2.20462
document.addEventListener('touchstart', () => {}, { passive: true }) // lets iPhone show pressed buttons
const COLORS = ['#ff6b6b', '#4dabf7', '#ffa94d', '#b197fc', '#63e6be', '#8ce99a', '#f783ac']
export const tint = (m: string) => ({ '--c': COLORS[MUSCLES.indexOf(m)] ?? '#f2c230' }) as React.CSSProperties
export const show = (kg: number | null, p: Profile) => kg == null ? '' : String(Math.round(kg * (p.unit === 'lbs' ? LB : 1) * 10) / 10)
export const toKg = (n: number | null, p: Profile) => n == null ? null : p.unit === 'lbs' ? n / LB : n
export const day = (d: string) => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
export const muscles = (w: Workout) => [...new Set(w.ex.map(e => e.muscle))]

export function Num({ value, label, onChange }: { value: string; label: string; onChange: (n: number | null) => void }) {
  const [text, setText] = useState<string | null>(null)
  return <label>{label}<input inputMode="decimal" value={text ?? value} onBlur={() => setText(null)} onChange={e => {
    const t = e.target.value.replace(',', '.')
    if (!/^\d*\.?\d*$/.test(t)) return
    setText(t); onChange(t === '' || t === '.' ? null : Number(t))
  }} /></label>
}
export const Chips = ({ on, pick }: { on: string[]; pick: (m: string) => void }) =>
  <div className="chips">{MUSCLES.map(m => <button key={m} style={tint(m)} aria-pressed={on.includes(m)} onClick={() => pick(m)}>{m}</button>)}</div>

export function Picker({ p, saveP, start, choose, close, added, remove, used }: { used: string[]; added: Ex[] | null; remove: (i: number) => void; p: Profile; saveP: (p: Profile) => void; start: string;
  choose: (name: string, muscle: string) => void; close: () => void }) {
  const [m, setM] = useState(start || MUSCLES[0]), [name, setName] = useState('')
  const all = [...BUILTIN, ...p.custom]
  const add = () => {
    const n = name.trim(); if (!n) return
    const found = all.find(x => x.name.toLowerCase() === n.toLowerCase())
    if (!found) saveP({ ...p, custom: [...p.custom, { name: n, muscle: m }] })
    choose(found?.name ?? n, found?.muscle ?? m); setName('')
  }
  return <div className="sheet">
    <div className="top"><button className="main" onClick={close}>{added ? `Done (${added.length} in workout)` : 'Cancel swap'}</button>
      {added && <div className="chips" aria-live="polite">{added.map((e, i) => <button className="tag" style={tint(e.muscle)} key={`${e.name}-${i}`} aria-label={`Remove ${e.name}`} onClick={() => remove(i)}>✓ {e.name} ✕</button>)}</div>}
    </div>
    <Chips on={[m]} pick={setM} />
    {all.filter(x => x.muscle === m).map(x => {
      const has = added?.some(e => e.name === x.name)
      return <button className={has ? 'row has' : 'row'} style={tint(m)} key={x.name} disabled={!added && used.includes(x.name)} onClick={() => has ? remove(added!.findIndex(e => e.name === x.name)) : choose(x.name, x.muscle)}>{has ? '✓' : '+'} {x.name}{has && <em>Added</em>}</button>
    })}
    <div className="line"><input placeholder={`Custom ${m} exercise`} value={name} onChange={e => setName(e.target.value)} /><button onClick={add}>Add</button></div>
  </div>
}

export const blank = (p: Profile, bw: boolean): Set_ => ({ w: null, r: null, a: null, b: bw ? p.bw : null })
export const newEx = (p: Profile, name: string, muscle: string): Ex => {
  const bw = name === 'Dips' || name === 'Pull-ups'
  return { name, muscle, bw, att: '', pin: !!p.pins?.includes(name), sets: Array.from({ length: p.sets }, () => blank(p, bw)) }
}

/** One editor for today's workout, past workouts and templates. */
export function Editor({ w, p, saveP, onChange, template, onOpen }: { w: Workout; p: Profile; saveP: (p: Profile) => void;
  onChange: (w: Workout) => void; template?: boolean; onOpen?: (name: string) => void }) {
  const [open, setOpen] = useState(-1)
  const [pick, setPick] = useState<number | null>(w.ex.length ? null : -1) // -1 adds, otherwise swaps that index
  const setEx = (i: number, e: Ex) => onChange({ ...w, ex: w.ex.map((x, j) => j === i ? e : x) })
  return <>
    <input className="title" aria-label="Name" value={w.name} onChange={e => onChange({ ...w, name: e.target.value })} />
    {w.ex.map((e, i) => {
      const setS = (k: number, s: Partial<Set_>) => setEx(i, { ...e, sets: e.sets.map((x, j) => j === k ? { ...x, ...s } : x) })
      const unit = e.pin ? 'Pin' : /dumbbell/i.test(e.name) ? `${p.unit} per hand` : p.unit
      const togglePin = () => {
        if (e.sets.some(s => s.w != null) && !confirm('Switching clears the weights entered for this exercise. Continue?')) return
        const pin = !e.pin, rest = (p.pins ?? []).filter(n => n !== e.name)
        saveP({ ...p, pins: pin ? [...rest, e.name] : rest })
        setEx(i, { ...e, pin, sets: e.sets.map(s => ({ ...s, w: null })) })
      }
      const after = (k: number) => { let end = k + 1; while (e.sets[end]?.d) end++; return end }
      const addDrop = (k: number) => setEx(i, { ...e, sets: [...e.sets.slice(0, after(k)), { ...blank(p, e.bw), d: true }, ...e.sets.slice(after(k))] })
      const delSet = (k: number) => setEx(i, { ...e, sets: e.sets.filter((_, j) => e.sets[k].d ? j !== k : j < k || j >= after(k)) })
      const main = e.sets.filter(s => !s.d).length
      return <section key={i} style={tint(e.muscle)} className={open === i ? 'open' : ''}>
        <button className="head" aria-expanded={open === i} onClick={() => { setOpen(open === i ? -1 : i); onOpen?.(e.name) }}>
          <b>{e.name}</b><small>{e.att || e.muscle}, {main} sets</small></button>
        {open === i && <div>
          {!e.bw && <select aria-label="Attachment" value={e.att} onChange={ev => {
            let att = ev.target.value
            if (att === '+') {
              att = prompt('Attachment or grip name')?.trim() ?? ''
              if (att && ![...ATTS, ...p.atts].includes(att)) saveP({ ...p, atts: [...p.atts, att] })
            }
            setEx(i, { ...e, att })
          }}><option value="">No attachment</option>{[...ATTS, ...p.atts].map(a => <option key={a}>{a}</option>)}<option value="+">Custom…</option></select>}
          {!e.bw && <div className="chips"><button aria-pressed={!e.pin} onClick={() => e.pin && togglePin()}>Weight</button><button aria-pressed={!!e.pin} onClick={() => !e.pin && togglePin()}>Pin number</button></div>}
          {!template && <small>Tap a set number to add a drop set under it.</small>}
          {!template && e.sets.map((s, k) => <div className={s.d ? 'set drop' : 'set'} key={`${k}-${e.sets.length}-${p.unit}-${e.pin}`}>
            {s.d ? <i>↳</i> : <button aria-label="Add drop set" onClick={() => addDrop(k)}>{e.sets.slice(0, k + 1).filter(x => !x.d).length}↓</button>}
            {e.bw && <Num label={`You (${p.unit})`} value={show(s.b, p)} onChange={n => setS(k, { b: toKg(n, p) })} />}
            <Num label={e.bw ? 'Extra' : unit} value={e.pin ? s.w?.toString() ?? '' : show(s.w, p)} onChange={n => setS(k, { w: e.pin ? n : toKg(n, p) })} />
            <Num label="Reps" value={s.r?.toString() ?? ''} onChange={r => setS(k, { r })} />
            <Num label="Spotted" value={s.a?.toString() ?? ''} onChange={a => setS(k, { a })} />
            <output>{(s.r ?? 0) + (s.a ?? 0)}</output>
            <button aria-label={`Delete set ${k + 1}`} onClick={() => delSet(k)}>✕</button>
          </div>)}
          <div className="line">
            <button onClick={() => setEx(i, { ...e, sets: [...e.sets, blank(p, e.bw)] })}>+ Add set</button>
            {template && <button disabled={e.sets.length < 2} onClick={() => setEx(i, { ...e, sets: e.sets.slice(0, -1) })}>Remove set</button>}
            <button onClick={() => setPick(i)}>Swap</button>
            <button onClick={() => { onChange({ ...w, ex: w.ex.filter((_, j) => j !== i) }); setOpen(-1) }}>Remove</button>
          </div>
        </div>}
      </section>
    })}
    <button className="row" onClick={() => setPick(-1)}>+ Add exercise</button>
    {pick !== null && <Picker p={p} saveP={saveP} start={w.ex[pick]?.muscle ?? w.name.split(' + ')[0].replace(/^(?!Chest|Back|Shoulders|Biceps|Triceps|Legs|Core).*/, '')}
      close={() => setPick(null)} added={pick < 0 ? w.ex : null} used={w.ex.map(x => x.name)}
      remove={i => { onChange({ ...w, ex: w.ex.filter((_, j) => j !== i) }); setOpen(-1) }} choose={(n, m) => {
        // custom exercises are saved by saveP, so this only changes the workout
        if (w.ex.some(x => x.name === n)) return
        if (pick < 0) onChange({ ...w, ex: [...w.ex, newEx(p, n, m)] })
        else { setEx(pick, newEx(p, n, m)); setPick(null) }
      }} />}
  </>
}

export const Summary = ({ w, p, first }: { w: Workout; p: Profile; first?: string }) => <>
  {[...w.ex].sort((a, b) => Number(b.name === first) - Number(a.name === first)).map((e, i) => <div className="sum" key={i}>
    <b>{e.name}</b> <small>{e.att}</small>
    {e.sets.map((s, k) => <div key={k}>{s.d ? '↳ drop: ' : ''}{e.pin ? `Pin ${s.w ?? '?'}` : `${e.bw ? `${show(s.b, p)} + ${show(s.w, p) || 0}` : show(s.w, p) || 0} ${p.unit}`} × {(s.r ?? 0) + (s.a ?? 0)}{s.a ? ` (${s.a} spotted)` : ''}</div>)}
  </div>)}
</>
