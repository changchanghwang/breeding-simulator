import { useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import type { GameState } from '../domain'

export function IndustryRegistry({ state }: { state: GameState }) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(40)
  if (!state.facilities.length) return null
  const facilityTotals = new Map<string, number>()
  state.animals.forEach((animal) =>
    facilityTotals.set(animal.facilityId, (facilityTotals.get(animal.facilityId) ?? 0) + 1),
  )
  const animals = state.animals.filter((a) =>
    [a.name, a.id, a.breed, a.lineage, a.facility].some((value) =>
      value.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  )
  const byId = new Map(state.animals.map((a) => [a.id, a.name]))
  return (
    <section className="panel">
      <div className="eyebrow">ANIMAL REGISTER</div>
      <h3>사육시설과 개체 기록</h3>
      <dl className="property-grid">
        {state.facilities.map((f) => (
          <div key={f.id}>
            <dt>{f.name}</dt>
            <dd>
              수용 {facilityTotals.get(f.id) ?? 0} / {f.capacity}마리
            </dd>
          </div>
        ))}
      </dl>
      <label className="search">
        <Search size={15} />
        <input
          placeholder="개체명, 품종 또는 혈통 검색"
          aria-label="사육 개체 검색"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setLimit(40)
          }}
        />
      </label>
      {animals.slice(0, limit).map((a) => (
        <details key={a.id} className="record">
          <summary>
            <span>
              <b>{a.name}</b>
              <small>
                {a.breed} · {a.facility} · {a.birthDate} 출생
              </small>
            </span>
            <span className="chip subtle push">{a.status === 'adult' ? '성체' : '성장 중'}</span>
            <ChevronDown size={15} />
          </summary>
          <dl className="property-grid">
            {Object.entries({
              '개체 번호': a.id,
              성별: { male: '수컷', female: '암컷', unknown: '미상' }[a.sex],
              '건강 지수': Math.round(a.health) + '/100',
              '번식 가능 시점': a.availableOn,
              부계: a.sireId ? (byId.get(a.sireId) ?? a.sireId) : '미상',
              모계: a.damId ? (byId.get(a.damId) ?? a.damId) : '미상',
              '혈통 기록': a.lineage,
            }).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {a.notes.map((note, i) => (
            <p key={i}>
              {note.date} · {note.description}
            </p>
          ))}
        </details>
      ))}
      {animals.length > limit && (
        <button className="secondary" onClick={() => setLimit((value) => value + 40)}>
          개체 더 보기
        </button>
      )}
      {!animals.length && (
        <div className="empty">
          <p>{query.trim() ? '검색어와 일치하는 개체가 없습니다.' : '등록된 사육 개체가 없습니다.'}</p>
        </div>
      )}
    </section>
  )
}
