import { createClient } from '@supabase/supabase-js'
export const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)

export type Set_ = { w: number | null; r: number | null; a: number | null; b: number | null; d?: boolean }
export type Ex = { name: string; muscle: string; att: string; bw: boolean; pin?: boolean; sets: Set_[] }
export type Workout = { id: string; date: string; name: string; ex: Ex[] }
export type Profile = { bw: number; height?: number; gender?: string; unit: 'kg' | 'lbs'; hUnit: 'cm' | 'ft';
  sets: number; warn: boolean; custom: { name: string; muscle: string }[]; atts: string[]; pins?: string[] }
export type Doc = { kind: 'profile' | 'workout' | 'template'; data: any }
export type Cache = { docs: Record<string, Doc>; pending: Record<string, Doc | null>; loaded: boolean }

export function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback } catch { return fallback }
}
export function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { alert('Phone storage is full. Changes may not be saved.') }
}

/** Uploads queued changes. Each item leaves the queue only after the server accepts it. */
export async function push(get: () => Cache, done: (id: string, sent: Doc | null) => void) {
  for (const [id, doc] of Object.entries(get().pending)) {
    const { error } = doc
      ? await sb.from('docs').upsert({ id, kind: doc.kind, data: doc.data }, { onConflict: 'user_id,id' })
      : await sb.from('docs').delete().eq('id', id)
    if (error) return
    done(id, doc)
  }
}
export async function pull(): Promise<Record<string, Doc> | null> {
  const out: Record<string, Doc> = {}
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('docs').select('id,kind,data').order('id').range(from, from + 999)
    if (error) return null
    data.forEach(d => (out[d.id] = { kind: d.kind, data: d.data }))
    if (data.length < 1000) return out
  }
}

export const MUSCLES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Legs', 'Core']
export const ATTS = ['Straight bar', 'V-bar', 'Rope', 'EZ bar', 'Single handle', 'Wide bar']
const list: Record<string, string> = {
  Chest: 'Barbell Bench Press,Incline Dumbbell Press,Dumbbell Bench Press,Cable Fly,Pec Deck,Dips',
  Back: 'Pull-ups,Lat Pulldown,Barbell Row,Seated Cable Row,Deadlift',
  Shoulders: 'Overhead Press,Dumbbell Shoulder Press,Dumbbell Lateral Raise,Face Pull',
  Biceps: 'Barbell Curl,Dumbbell Curl,Hammer Dumbbell Curl,Cable Curl',
  Triceps: 'Cable Pushdown,Overhead Cable Extension,Skull Crusher,Close-grip Bench Press',
  Legs: 'Squat,Leg Press,Romanian Deadlift,Leg Extension,Leg Curl,Calf Raise',
  Core: 'Cable Crunch,Hanging Leg Raise',
}
export const BUILTIN = MUSCLES.flatMap(muscle => list[muscle].split(',').map(name => ({ name, muscle })))
