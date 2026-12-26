import { useState } from 'react'
import { Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { AnimalProfileSchema, type AnimalProfile, type Scenario } from '../domain/schema'

export function AnimalRoster({
  draft,
  onUpdate,
}: {
  draft: Scenario
  onUpdate: (key: keyof Scenario, value: unknown) => void
}) {
  const empty = {
    id: '',
    name: '',
    breed: '',
    sex: 'unknown',
    birthDate: draft.startDate,
    health: 85,
    lineage: '미상',
    facility: '기본 사육동',
  } as AnimalProfile
  const [bird, setBird] = useState<AnimalProfile>(empty),
    [error, setError] = useState('')
  return (
    <div className="studio-block">
      <h4>초기 개체 등록부</h4>
      <p className="studio-muted">
        개체를 직접 등록하면 이 목록으로 시작합니다. 등록된 개체가 없으면 산업 조건의 개체 수와 품종을
        기준으로 생성합니다.
      </p>
      {draft.initialAnimals.map((item) => (
        <div key={item.id} className="studio-record">
          <span>
            <strong>
              {item.name} · {item.breed}
            </strong>
            <small>
              {{ female: '암컷', male: '수컷', unknown: '미확인' }[item.sex]} · {item.birthDate} 출생 ·{' '}
              {item.facility}
            </small>
          </span>
          <button
            className="studio-iconbtn"
            aria-label={item.name + ' 개체 수정'}
            onClick={() => {
              setBird({ ...item })
              setError('')
            }}
          >
            <Pencil size={14} />
          </button>
          <button
            className="studio-iconbtn"
            aria-label={item.name + ' 개체 삭제'}
            onClick={() => {
              onUpdate(
                'initialAnimals',
                draft.initialAnimals
                  .filter((a) => a.id !== item.id)
                  .map((a) => ({
                    ...a,
                    sireId: a.sireId === item.id ? undefined : a.sireId,
                    damId: a.damId === item.id ? undefined : a.damId,
                  })),
              )
              if (bird.id === item.id) setBird(empty)
            }}
          >
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      <div className="studio-form">
        {(
          [
            { key: 'name', label: '개체 이름' },
            { key: 'breed', label: '품종' },
            { key: 'facility', label: '사육시설' },
            { key: 'lineage', label: '혈통 메모' },
          ] as const
        ).map(({ key, label }) => (
          <label className="studio-field" key={key}>
            <span>{label}</span>
            <input value={bird[key]} onChange={(e) => setBird({ ...bird, [key]: e.target.value })} />
          </label>
        ))}
        <label className="studio-field">
          <span>성별</span>
          <select
            value={bird.sex}
            onChange={(e) => setBird({ ...bird, sex: e.target.value as AnimalProfile['sex'] })}
          >
            <option value="unknown">미확인</option>
            <option value="female">암컷</option>
            <option value="male">수컷</option>
          </select>
        </label>
        <label className="studio-field">
          <span>건강 지수 (0–100)</span>
          <input
            type="number"
            min={0}
            max={100}
            value={bird.health}
            onChange={(e) => setBird({ ...bird, health: Number(e.target.value) })}
          />
        </label>
        <label className="studio-field">
          <span>출생일</span>
          <input
            type="date"
            max={draft.startDate}
            value={bird.birthDate}
            onChange={(e) => setBird({ ...bird, birthDate: e.target.value })}
          />
        </label>
        <label className="studio-field">
          <span>번식 가능 예정일</span>
          <input
            type="date"
            min={bird.birthDate}
            value={bird.eligibleFrom ?? ''}
            onChange={(e) => setBird({ ...bird, eligibleFrom: e.target.value || undefined })}
          />
        </label>
        {(
          [
            { key: 'sireId', label: '부계 개체', sex: 'male' },
            { key: 'damId', label: '모계 개체', sex: 'female' },
          ] as const
        ).map(({ key, label, sex }) => (
          <label className="studio-field" key={key}>
            <span>{label}</span>
            <select
              value={bird[key] ?? ''}
              onChange={(e) => setBird({ ...bird, [key]: e.target.value || undefined })}
            >
              <option value="">기록 없음</option>
              {draft.initialAnimals
                .filter((a) => a.id !== bird.id && a.sex === sex && a.birthDate < bird.birthDate)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="studio-note">
          {error}
        </p>
      )}
      <div className="studio-actions">
        <button
          type="button"
          className="studio-button"
          disabled={!bird.name.trim() || !bird.breed.trim()}
          onClick={() => {
            const result = AnimalProfileSchema.safeParse({ ...bird, id: bird.id || crypto.randomUUID() })
            if (
              !result.success ||
              bird.birthDate > draft.startDate ||
              (bird.eligibleFrom && bird.eligibleFrom < bird.birthDate)
            ) {
              setError('건강 지수와 날짜를 확인해 주세요.')
              return
            }
            const records = bird.id
              ? draft.initialAnimals.map((a) => (a.id === bird.id ? result.data : a))
              : [...draft.initialAnimals, result.data]
            const byId = new Map(records.map((record) => [record.id, record]))
            if (
              records.some((record) =>
                (
                  [
                    ['sireId', 'male'],
                    ['damId', 'female'],
                  ] as const
                ).some(([key, sex]) => {
                  const parentId = record[key]
                  const parent = parentId && byId.get(parentId)
                  return (
                    parent &&
                    (parent.birthDate >= record.birthDate ||
                      (parent.sex !== 'unknown' && parent.sex !== sex))
                  )
                }),
              )
            ) {
              setError('등록된 부모와 자녀의 성별 및 출생일을 확인해 주세요.')
              return
            }
            onUpdate('initialAnimals', records)
            setBird(empty)
            setError('')
          }}
        >
          {bird.id ? <Check size={14} /> : <Plus size={14} />} {bird.id ? '개체 수정 저장' : '개체 추가'}
        </button>
        {bird.id && (
          <button type="button" className="studio-button" onClick={() => setBird(empty)}>
            편집 취소
          </button>
        )}
      </div>
    </div>
  )
}
