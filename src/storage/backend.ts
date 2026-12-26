import { invoke } from '@tauri-apps/api/core'
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { DesktopAI } from './desktop'
import type { Frame, StoredSlot } from './archive'

interface GameDatabase extends DBSchema {
  slots: { key: string; value: StoredSlot }
  frames: { key: [string, number]; value: Frame & { saveId: string }; indexes: { 'by-turn': [string, number] } }
}

export class SaveDatabase {
  private static connection?: Promise<IDBPDatabase<GameDatabase>>

  private static open() {
    if (!this.connection) {
      this.connection = openDB<GameDatabase>('strata-saves', 1, {
        upgrade(db) {
          db.createObjectStore('slots', { keyPath: 'id' })
          const frames = db.createObjectStore('frames', { keyPath: ['saveId', 'revision'] })
          frames.createIndex('by-turn', ['saveId', 'turn'])
        },
        blocking(_current, _next, event) {
          const database = event.target as IDBDatabase
          database.close()
          SaveDatabase.connection = undefined
        },
        terminated() { SaveDatabase.connection = undefined },
      }).catch((error: unknown) => {
        this.connection = undefined
        throw error
      })
    }
    return this.connection
  }

  static async list(): Promise<StoredSlot[]> {
    if (DesktopAI.available()) return invoke('save_list')
    const db = await this.open()
    return (await db.getAll('slots')).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))
  }

  static async slot(id: string): Promise<StoredSlot> {
    if (DesktopAI.available()) return invoke('save_slot', { id })
    const db = await this.open()
    const slot = await db.get('slots', id)
    if (!slot) throw new Error('저장된 게임을 찾을 수 없습니다.')
    return slot
  }

  static async frames(id: string, start: number, end: number): Promise<Frame[]> {
    if (DesktopAI.available()) return invoke('save_frames', { id, start, end })
    const db = await this.open()
    const frames = await db.getAll('frames', IDBKeyRange.bound([id, start], [id, end]))
    return frames.map(({ saveId: _saveId, ...frame }) => frame)
  }

  static async revision(id: string, turn: number) {
    if (DesktopAI.available()) return invoke<number>('save_revision', { id, turn })
    const db = await this.open()
    const cursor = await db.transaction('frames').store.index('by-turn').openKeyCursor([id, turn], 'prev')
    if (!cursor) throw new Error('선택한 턴의 이력이 없습니다.')
    return cursor.primaryKey[1]
  }

  static async history(id: string): Promise<number[]> {
    if (DesktopAI.available()) return invoke('save_history', { id })
    const db = await this.open()
    const turns: number[] = []
    let cursor = await db.transaction('frames').store.index('by-turn')
      .openKeyCursor(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]), 'nextunique')
    while (cursor) {
      turns.push(cursor.key[1])
      cursor = await cursor.continue()
    }
    return turns
  }

  static async write(slot: StoredSlot, frames: Frame[], expectedRevision: number | null) {
    if (DesktopAI.available()) return invoke<void>('save_write', { slot, frames, expectedRevision })
    const db = await this.open()
    const tx = db.transaction(['slots', 'frames'], 'readwrite')
    const slots = tx.objectStore('slots')
    const current = await slots.get(slot.id)
    if ((current?.revision ?? null) !== expectedRevision) {
      tx.abort()
      await tx.done.catch(() => undefined)
      throw new Error('다른 창에서 진행 상황이 변경되었습니다. 게임을 다시 불러와 주세요.')
    }
    const archive = tx.objectStore('frames')
    await Promise.all([
      ...frames.map((frame) => archive.add({ ...frame, saveId: slot.id })),
      slots.put(slot),
      tx.done,
    ])
  }
}
