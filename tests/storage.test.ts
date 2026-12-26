import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { describe, expect, it, vi } from 'vitest'
import { GameEngine, ScenarioSchema } from '../src/domain'
import { GameSaves } from '../src/storage'
import { TurnArchive } from '../src/storage/archive'

describe('저장 이력과 백업', () => {
  it('보존된 과거 턴에서 분기하고 백업 전체를 독립된 게임으로 복원합니다', async () => {
    const scenario = ScenarioSchema.parse({ companyName: '해솔 공작소', industry: '제조업' })
    let state = GameEngine.create(scenario, 25)
    const initialTurn = state.turn
    let slot = await GameSaves.create(state, '본점')
    const original = structuredClone(state)
    for (let turn = 0; turn < 120; turn++) {
      state = GameEngine.advance(state)
      slot = await GameSaves.commit(slot.id, state, slot.revision)
    }
    expect(await GameSaves.load(slot.id)).toEqual(state)
    expect(await GameSaves.load(slot.id, initialTurn)).toEqual(original)
    const fork = await GameSaves.branch(slot.id, initialTurn + 3, '투자 재검토')
    expect(await GameSaves.history(fork.id)).toEqual(Array.from({ length: 4 }, (_, index) => index + initialTurn))
    expect(await GameSaves.load(fork.id)).toEqual(await GameSaves.load(slot.id, initialTurn + 3))
    const exported = await GameSaves.backup(slot.id)
    const archive = JSON.parse(exported)
    expect(archive.frames[1].payload.type).toBe('changes')
    expect(archive.frames[32].payload.type).toBe('full')
    const restored = await GameSaves.restore(exported)
    expect(restored.id).not.toBe(slot.id)
    expect(await GameSaves.load(restored.id)).toEqual(state)
    expect(await GameSaves.history(restored.id)).toEqual(await GameSaves.history(slot.id))
    const before = await GameSaves.list()
    const skipped = structuredClone(archive.frames.slice(0, 2))
    skipped[1].turn += 2
    await expect(GameSaves.restore(JSON.stringify({ ...archive, frames: skipped }))).rejects.toThrow(/턴 순서/)
    const incomplete = structuredClone(archive.frames.slice(0, 33))
    incomplete[32].payload = { type: 'changes', change: { set: {}, arrays: {}, remove: [] } }
    await expect(GameSaves.restore(JSON.stringify({ ...archive, frames: incomplete }))).rejects.toThrow(/체크포인트/)
    archive.frames[4].digest = 'a'.repeat(64)
    await expect(GameSaves.restore(JSON.stringify(archive))).rejects.toThrow()
    expect(await GameSaves.list()).toEqual(before)
    const broken = JSON.parse(exported)
    const opening = broken.frames[0]
    opening.payload.state.accounts.cash += 1
    opening.digest = await TurnArchive.fingerprint(opening.payload.state)
    await expect(GameSaves.restore(JSON.stringify(broken))).rejects.toThrow(/원장|잔액|차변/)
    expect(await GameSaves.list()).toEqual(before)
  }, 90000)

  it('초기 저장 형식에 새 필드가 없어도 원본 검증 후 다음 턴을 보존합니다', async () => {
    const opening = GameEngine.create(ScenarioSchema.parse({ companyName: '초기 세계', industry: '서비스업' }), 9)
    const slot = await GameSaves.create(opening, '이전 버전')
    const archive = JSON.parse(await GameSaves.backup(slot.id))
    const first = archive.frames[0]
    delete first.payload.state.animals
    first.digest = await TurnArchive.fingerprint(first.payload.state)
    const imported = await GameSaves.restore(JSON.stringify(archive))
    const resumed = await GameSaves.load(imported.id)
    expect(resumed.animals).toEqual([])
    const next = GameEngine.advance(resumed)
    const updated = await GameSaves.commit(imported.id, next, imported.revision)
    expect(await GameSaves.open(updated.id)).toMatchObject({ slot: { revision: 1 }, state: next })
    const upgraded = JSON.parse(await GameSaves.backup(updated.id))
    expect(upgraded.frames[0].payload.state).not.toHaveProperty('animals')
    expect(upgraded.frames[1].payload.type).toBe('full')
  })

  it('동시 요청, 중복 재시도 및 과거 결과 덮어쓰기를 구분합니다', async () => {
    const initial = GameEngine.create(ScenarioSchema.parse({ companyName: '달빛 연구소', industry: '연구개발' }), 17)
    const slot = await GameSaves.create(initial, '동시 저장')
    const next = GameEngine.advance(initial, { requestId: 'month-1' })
    const [first, duplicate] = await Promise.all([
      GameSaves.commit(slot.id, next, slot.revision),
      GameSaves.commit(slot.id, next, slot.revision),
    ])
    expect(first.revision).toBe(1)
    expect(duplicate.revision).toBe(1)
    const edited = GameEngine.decide(next, { id: 'review-cash', kind: 'information', title: '운영 자금 현황 보고' })
    const decision = await GameSaves.commit(slot.id, edited, first.revision)
    expect(decision.turn).toBe(first.turn)
    expect(decision.revision).toBe(2)
    expect(await GameSaves.load(slot.id, first.turn)).toEqual(edited)
    const earlierBackup = JSON.parse(await GameSaves.backup(first))
    expect(earlierBackup.frames.at(-1).revision).toBe(first.revision)
    await expect(GameSaves.commit(slot.id, next, slot.revision)).rejects.toThrow()
    await expect(GameSaves.commit(slot.id, initial, decision.revision)).rejects.toThrow()
    const concurrent = await Promise.allSettled([
      GameSaves.commit(slot.id, GameEngine.decide(edited, { id: 'hold-strategy', kind: 'hold', title: '현행 전략 유지' }), decision.revision),
      GameSaves.commit(slot.id, GameEngine.decide(edited, { id: 'review-loan', kind: 'information', title: '차입금 현황 보고' }), decision.revision),
    ])
    expect(concurrent.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    const archive = JSON.parse(await GameSaves.backup(slot.id))
    expect(archive.frames).toHaveLength(4)
    expect(await GameSaves.history(slot.id)).toEqual([initial.turn, next.turn])
  })
  it('허용된 최대 길이의 기업명을 양쪽 세이브 및 백업에 보존합니다', async () => {
    const name = '한'.repeat(180)
    const state = GameEngine.create(ScenarioSchema.parse({ companyName: name, industry: '연구개발' }), 27)
    const slot = await GameSaves.create(state, name)
    expect(slot.name).toBe(name)
    const backup = await GameSaves.backup(slot.id)
    const restored = await GameSaves.restore('\uFEFF' + backup)
    expect((await GameSaves.load(restored.id)).scenario.companyName).toBe(name)
    const anchor = { href: '', download: '', click: vi.fn(), remove: vi.fn() }
    vi.stubGlobal('document', { createElement: () => anchor, body: { append: vi.fn() } })
    try {
      expect(await GameSaves.exportFile(slot.id)).toBe(true)
      expect(new TextEncoder().encode(anchor.download).length).toBeLessThanOrEqual(255)
      expect(anchor.download).toMatch(/^STRATA-한+-0\.json$/)
      expect(anchor.click).toHaveBeenCalledOnce()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('원장과 맞지 않는 자동 저장 및 같은 턴의 확정 기록 되감기를 막습니다', async () => {
    const initial = GameEngine.create(ScenarioSchema.parse({ companyName: '연결 재검토', industry: '서비스업' }), 29)
    const invalid = structuredClone(initial)
    invalid.accounts.cash += 17
    const before = await GameSaves.list()
    await expect(GameSaves.create(invalid, '불일치')).rejects.toThrow(/원장|잔액|차변/)
    expect(await GameSaves.list()).toEqual(before)
    const slot = await GameSaves.create(initial, initial.scenario.companyName)
    await expect(GameSaves.commit(slot.id, invalid, slot.revision)).rejects.toThrow(/원장|잔액|차변/)
    const approved = GameEngine.decide(initial, { id:'approved', kind:'hold', title:'현행 유지' })
    const updated = await GameSaves.commit(slot.id, approved, slot.revision)
    await expect(GameSaves.commit(slot.id, initial, updated.revision)).rejects.toThrow(/확정/)
    expect(await GameSaves.open(slot.id)).toMatchObject({ slot:{revision:updated.revision}, state:approved })
  })

  it('체크포인트와 변경 이력에서 확정 결재를 되감은 백업을 거절합니다', async () => {
    const initial = GameEngine.create(ScenarioSchema.parse({ companyName: '복원 점검', industry: '서비스업' }), 39)
    const signed = GameEngine.decide(initial, { id: 'approved-hold', kind: 'hold', title: '전략 유지' })
    const slot = await GameSaves.create(signed, '결재된 세계')
    const archive = JSON.parse(await GameSaves.backup(slot.id))
    const originalList = await GameSaves.list()
    const payloads = [
      { type: 'full', state: initial },
      { type: 'changes', change: { set: {}, remove: [], arrays: { decisions: { keep: 0, tail: [] }, requests: { keep: 0, tail: [] } } } },
    ]
    await Promise.all(payloads.map(async (payload) => {
      const raw = TurnArchive.materialize(signed, { ...archive.frames[0], payload })
      const frame = { revision: 1, turn: 0, digest: await TurnArchive.fingerprint(raw), payload }
      await expect(GameSaves.restore(JSON.stringify({ ...archive, frames: [...archive.frames, frame] }))).rejects.toThrow(/확정/)
    }))
    expect(await GameSaves.list()).toEqual(originalList)
  })

  it('중간 턴이 손상된 저장본을 분기하거나 백업 성공으로 처리하지 않습니다', async () => {
    const initial = GameEngine.create(ScenarioSchema.parse({ companyName: '과거 무결성', industry: '제조업' }), 41)
    const next = GameEngine.advance(initial)
    const last = GameEngine.advance(next)
    const slot = await GameSaves.create([initial, next, last], '보관본')
    const originalList = await GameSaves.list()
    const db = await openDB('strata-saves', 1)
    try {
      const damaged = await db.get('frames', [slot.id, 1])
      await db.put('frames', { ...damaged, digest: '0'.repeat(64) })
      await expect(GameSaves.backup(slot.id)).rejects.toThrow(/무결성/)
      await expect(GameSaves.branch(slot.id, last.turn, '손상 분기')).rejects.toThrow(/무결성/)
      expect(await GameSaves.list()).toEqual(originalList)
      expect(await GameSaves.load(slot.id, 0)).toEqual(initial)
    } finally {
      db.close()
    }
  })

  it('저장 목록의 현재 턴과 실제 상태가 다르면 열거나 백업하지 않습니다', async () => {
    const state = GameEngine.create(ScenarioSchema.parse({ companyName: '목록 무결성', industry: '연구개발' }), 47)
    const slot = await GameSaves.create(state, '목록 무결성')
    const db = await openDB('strata-saves', 1)
    try {
      await db.put('slots', { ...await db.get('slots', slot.id), turn: 3 })
      await expect(GameSaves.open(slot.id)).rejects.toThrow(/무결성/)
      await expect(GameSaves.backup(slot.id)).rejects.toThrow(/무결성/)
    } finally {
      db.close()
    }
  })
})
