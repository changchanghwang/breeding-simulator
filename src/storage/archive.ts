import { z } from 'zod'
import { GameStateSchema, ScenarioSchema, type GameState } from '../domain/schema'
import { GeneralLedger } from '../domain/ledger'

export const saveName = ScenarioSchema.shape.companyName
const sealedRecords = ['ledger', 'reports', 'decisions', 'requests'] as const
const dictionaryKey = z.string().refine((key) => !['__proto__', 'constructor', 'prototype'].includes(key))
const change = z.object({
  set: z.record(dictionaryKey, z.unknown()),
  arrays: z.record(dictionaryKey, z.object({ keep: z.number().int().nonnegative(), tail: z.array(z.unknown()) })),
  remove: z.array(dictionaryKey),
}).strict()

export const frameSchema = z.object({
  revision: z.number().int().nonnegative(),
  turn: z.number().int().nonnegative(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  payload: z.discriminatedUnion('type', [
    z.object({ type: z.literal('full'), state: z.record(dictionaryKey, z.unknown()) }).strict(),
    z.object({ type: z.literal('changes'), change }).strict(),
  ]),
}).strict()

export type Frame = z.infer<typeof frameSchema>
export type SaveSlot = {
  id: string
  name: string
  turn: number
  revision: number
  updatedAt: string
}
export type StoredSlot = SaveSlot & { digest: string; worldId: string }

export const backupSchema = z.object({
  format: z.literal('strata-save'),
  version: z.literal(1),
  name: saveName,
  frames: z.array(frameSchema).min(1),
}).strict()

// Appending a ledger line or report should store only the new tail. Periodic checkpoints bound read time.
export class TurnArchive {
  static readonly checkpointInterval = 32

  static async fingerprint(state: Record<string, unknown>) {
    // Object property order may change when SQLite records cross the native JSON bridge.
    const canonical = JSON.stringify(state, (_key, value: unknown) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return value
      return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0))
    })
    const bytes = new TextEncoder().encode(canonical)
    const hash = await crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
  }

  static record(state: GameState, previous: GameState | undefined, revision: number, digest: string, upgraded = false): Frame {
    const header = { revision, turn: state.turn, digest }
    if (!previous) {
      return { ...header, payload: { type: 'full', state: { ...state } } }
    }
    const earlier: Record<string, unknown> = previous
    const set: Record<string, unknown> = Object.create(null)
    const arrays: Record<string, { keep: number; tail: unknown[] }> = Object.create(null)
    Object.entries(state).forEach(([key, value]) => {
      const old = earlier[key]
      if (Array.isArray(value) && Array.isArray(old)) {
        let keep = 0
        while (keep < value.length && keep < old.length && JSON.stringify(old[keep]) === JSON.stringify(value[keep])) keep++
        if (keep !== old.length && sealedRecords.some((field) => field === key)) throw new Error('이미 확정된 거래, 결정 또는 턴 기록을 변경할 수 없습니다.')
        if (keep !== value.length || keep !== old.length) arrays[key] = { keep, tail: value.slice(keep) }
      } else if (JSON.stringify(old) !== JSON.stringify(value)) {
        set[key] = value
      }
    })
    if (upgraded || revision % this.checkpointInterval === 0) {
      return { ...header, payload: { type: 'full', state: { ...state } } }
    }
    const remove = Object.keys(previous).filter((key) => !Object.hasOwn(state, key))
    return { ...header, payload: { type: 'changes', change: { set, arrays, remove } } }
  }

  static async verify(frames: Frame[], endpoint?: Pick<SaveSlot, 'turn' | 'revision'>, source?: StoredSlot) {
    const last = frames.at(-1)
    if (!last || (endpoint && (last.turn !== endpoint.turn || frames.length !== endpoint.revision + 1))
      || (source && (last.revision > source.revision || (last.revision === source.revision
        && (last.turn !== source.turn || last.digest !== source.digest))))) {
      throw new Error('저장 목록과 이력의 무결성 검증에 실패했습니다.')
    }
    let snapshot: Record<string, unknown> = {}
    let previous: GameState | undefined
    let worldId = source?.worldId
    for (let index = 0; index < frames.length; index++) {
      const frame = frames[index]
      if (frame.revision !== index || (previous && (frame.turn < previous.turn || frame.turn > previous.turn + 1))
        || (index % this.checkpointInterval === 0 && frame.payload.type !== 'full')) {
        throw new Error('저장 이력의 턴 순서 또는 체크포인트가 잘못되었습니다.')
      }
      snapshot = this.materialize(snapshot, frame)
      const state = GameStateSchema.parse(snapshot)
      worldId ??= state.id
      if (state.id !== worldId || state.turn !== frame.turn || await this.fingerprint(snapshot) !== frame.digest) {
        throw new Error('저장 이력의 세계 정보 또는 데이터 무결성 검증에 실패했습니다.')
      }
      new GeneralLedger(state, state.turn, state.date).audit()
      if (previous) {
        const prior = previous
        const payload = frame.payload
        const changed = sealedRecords.filter((key) => payload.type === 'full'
          || Object.hasOwn(payload.change.set, key) || payload.change.remove.includes(key)
          || (payload.change.arrays[key] && payload.change.arrays[key].keep !== prior[key].length))
        if (changed.length) {
          const before = Object.fromEntries(changed.map((key) => [key, prior[key]]))
          const after = Object.fromEntries(changed.map((key) => [key, state[key].slice(0, prior[key].length)]))
          if (await this.fingerprint(before) !== await this.fingerprint(after)) {
            throw new Error('이미 확정된 거래, 결정 또는 턴 기록을 변경할 수 없습니다.')
          }
        }
      }
      previous = state
    }
    return worldId!
  }

  static materialize(previous: Record<string, unknown>, frame: Frame): Record<string, unknown> {
    if (frame.payload.type === 'full') return frame.payload.state
    const { set, arrays, remove } = frame.payload.change
    const next = { ...previous, ...set }
    remove.forEach((key) => { delete next[key] })
    Object.entries(arrays).forEach(([key, { keep, tail }]) => {
      const earlier = previous[key]
      if (!Array.isArray(earlier) || keep > earlier.length) throw new Error('이력의 변경 위치가 잘못되었습니다.')
      next[key] = earlier.slice(0, keep).concat(tail)
    })
    return next
  }
}
