import { GeneralLedger, GameStateSchema, type GameState } from '../domain'
import { backupSchema, saveName, TurnArchive, type Frame, type SaveSlot, type StoredSlot } from './archive'
import { invoke } from '@tauri-apps/api/core'
import { SaveDatabase } from './backend'
import { DesktopAI } from './desktop'

export type { SaveSlot } from './archive'

export class GameSaves {
  static list(): Promise<SaveSlot[]> {
    return SaveDatabase.list()
  }

  static async create(initial: GameState | GameState[], name: string): Promise<SaveSlot> {
    const states = (Array.isArray(initial) ? initial : [initial]).map((input) => {
      const state = GameStateSchema.parse(input)
      new GeneralLedger(state, state.turn, state.date).audit()
      return state
    })
    if (!states.length || states.some((state, index) => state.id !== states[0].id
      || (index > 0 && (state.turn < states[index - 1].turn || state.turn > states[index - 1].turn + 1)))) {
      throw new Error('동일한 세계의 연속된 턴이 필요합니다.')
    }
    const frames = await Promise.all(states.map(async (state, index) =>
      TurnArchive.record(state, states[index - 1], index, await TurnArchive.fingerprint(state))))
    return this.install(name, states[0].id, frames)
  }

  static async open(id: string): Promise<{ slot: SaveSlot; state: GameState }> {
    const slot = await SaveDatabase.slot(id)
    return { slot, state: await this.atRevision(slot, slot.revision) }
  }

  static async load(id: string, turn?: number) {
    const revision = turn === undefined ? undefined : await SaveDatabase.revision(id, turn)
    const slot = await SaveDatabase.slot(id)
    return this.atRevision(slot, revision ?? slot.revision)
  }

  static async commit(id: string, next: GameState, expectedRevision: number): Promise<SaveSlot> {
    const state = GameStateSchema.parse(next)
    new GeneralLedger(state, state.turn, state.date).audit()
    const current = await SaveDatabase.slot(id)
    const digest = await TurnArchive.fingerprint(state)
    const duplicate = current.digest === digest && [current.revision, current.revision - 1].includes(expectedRevision)
    if (!duplicate && current.revision !== expectedRevision) throw new Error('진행 상황이 변경되었습니다. 게임을 다시 불러와 주세요.')
    if (state.id !== current.worldId || state.turn < current.turn || state.turn > current.turn + 1) {
      throw new Error('현재 세계의 동일 턴 또는 다음 턴만 저장할 수 있습니다.')
    }
    const previous = await this.atRevision(current, current.revision)
    if (duplicate) return current
    const revision = current.revision + 1
    // Newly added schema defaults belong to the next committed snapshot, never a past turn.
    const upgraded = await TurnArchive.fingerprint(previous) !== current.digest
    const frame = TurnArchive.record(state, previous, revision, digest, upgraded)
    const slot = { ...current, turn: state.turn, revision, digest, updatedAt: new Date().toISOString() }
    try {
      await SaveDatabase.write(slot, [frame], expectedRevision)
    } catch (error) {
      // Two windows may submit exactly the same result before either observes the other's commit.
      const persisted = await SaveDatabase.slot(id)
      if (persisted.revision === revision && persisted.digest === digest) return persisted
      throw error
    }
    return slot
  }

  static history(id: string) {
    return SaveDatabase.history(id)
  }

  static async branch(id: string, turn: number, name: string): Promise<SaveSlot> {
    const revision = await SaveDatabase.revision(id, turn)
    const slot = await SaveDatabase.slot(id)
    const frames = await SaveDatabase.frames(id, 0, revision)
    await TurnArchive.verify(frames, { revision, turn }, slot)
    return this.install(name, slot.worldId, frames)
  }

  static async backup(save: string | SaveSlot) {
    const source = await SaveDatabase.slot(typeof save === 'string' ? save : save.id)
    const slot = typeof save === 'string' ? source : save
    const frames = await SaveDatabase.frames(slot.id, 0, slot.revision)
    await TurnArchive.verify(frames, slot, source)
    return JSON.stringify({ format: 'strata-save', version: 1, name: slot.name, frames })
  }

  static async exportFile(id: string): Promise<boolean> {
    const slot = await SaveDatabase.slot(id)
    const json = await this.backup(slot)
    const suffix = '-' + slot.turn + '.json'
    const name = new TextEncoder().encode(slot.name.replace(/[^\p{L}\p{N} ._-]/gu, '_'))
    const displayName = new TextDecoder().decode(name.subarray(0, 255 - 'STRATA-'.length - suffix.length)).replace(/\uFFFD$/u, '')
    const fileName = 'STRATA-' + displayName + suffix
    if (DesktopAI.available()) return invoke<boolean>('export_backup', { json, fileName })
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return true
  }

  static async importFile(): Promise<SaveSlot | null> {
    const json = await invoke<string | null>('import_backup')
    return json === null ? null : this.restore(json)
  }

  static async restore(json: string): Promise<SaveSlot> {
    let archive: ReturnType<typeof backupSchema.parse>
    try {
      archive = backupSchema.parse(JSON.parse(json.replace(/^\uFEFF/, '')))
    } catch {
      throw new Error('지원되는 STRATA 백업 파일인지 확인해 주세요.')
    }
    const worldId = await TurnArchive.verify(archive.frames)
    return this.install(archive.name, worldId, archive.frames)
  }

  private static async atRevision(slot: StoredSlot, revision: number) {
    if (revision > slot.revision) throw new Error('저장 목록과 이력의 무결성 검증에 실패했습니다.')
    const start = revision - revision % TurnArchive.checkpointInterval
    const frames = await SaveDatabase.frames(slot.id, start, revision)
    if (frames.length !== revision - start + 1 || frames[0]?.payload.type !== 'full'
      || frames.some((frame, index) => frame.revision !== start + index)) throw new Error('저장 이력이 누락되었습니다.')
    const snapshot = frames.reduce<Record<string, unknown>>((state, frame) => TurnArchive.materialize(state, frame), {})
    const state = GameStateSchema.parse(snapshot)
    const last = frames[frames.length - 1]
    if (state.id !== slot.worldId || state.turn !== last.turn || await TurnArchive.fingerprint(snapshot) !== last.digest
      || (revision === slot.revision && (slot.digest !== last.digest || slot.turn !== state.turn))) {
      throw new Error('저장 데이터와 목록의 무결성 검증에 실패했습니다.')
    }
    new GeneralLedger(state, state.turn, state.date).audit()
    return state
  }

  private static async install(name: string, worldId: string, frames: Frame[]): Promise<StoredSlot> {
    const last = frames[frames.length - 1]
    const slot: StoredSlot = {
      id: crypto.randomUUID(), worldId, name: saveName.parse(name), turn: last.turn, revision: last.revision,
      digest: last.digest, updatedAt: new Date().toISOString(),
    }
    await SaveDatabase.write(slot, frames, null)
    return slot
  }
}
