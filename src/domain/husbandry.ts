import type { AnimalProfile, GameState } from './schema'
import { Industry, WorldClock, WorldRandom } from './world'

/** A simulated animal register. Maturity and capacity are explicit assumptions of the scenario. */
export class Husbandry {
  constructor(
    readonly game: GameState,
    readonly random: WorldRandom,
  ) {}

  facilityPlan(
    division: Pick<GameState['divisions'][number], 'id' | 'industry' | 'industrySettings'>,
    initial: AnimalProfile[] = [],
  ) {
    const g = this.game,
      settings =
        division.id === 'division-1' ? g.scenario.industrySettings : division.industrySettings
    const description = [
      division.industry,
      division.id === 'division-1' ? g.scenario.businessModel : '',
      ...Object.keys(settings),
      ...Object.values(settings),
    ].join(' ')
    if (
      !initial.length &&
      !(
        new Industry(division.industry, settings).segment === 'farm' &&
        /브리딩|축사|젖소|돼지|닭|반려조|앵무|사육|가축|품종|번식|aviary|breeding/i.test(
          description,
        )
      )
    )
      return
    const profile = new Industry(division.industry, settings)
    const initialCount =
      initial.length ||
      Math.min(5000, Math.floor(profile.operatingValue(/^개체 수$|^가축 수$|^초기 두수$/, 8)))
    if (initialCount === 0 && settings['사육시설 상태'] === '건설 중') return
    const capacity = Math.floor(
      Math.min(
        100000,
        Math.max(
          1,
          profile.operatingValue(
            /사육시설 수용/,
            profile.operatingValue(/시설 수용 규모|시설 정원/, Math.max(12, initialCount)),
          ),
        ),
      ),
    )
    return { profile, settings, initialCount, capacity }
  }

  establish(division: GameState['divisions'][number], initial: AnimalProfile[] = []) {
    const g = this.game
    const plan = this.facilityPlan(division, initial)
    if (!plan) return true
    const { profile, settings, initialCount, capacity } = plan
    if (initialCount > capacity) {
      if (division.id === 'division-1')
        throw new Error('초기 개체 수가 사육시설 수용 범위를 초과합니다.')
      return false
    }
    const facilityNames = initial.length
      ? [...new Set(initial.map((a) => a.facility))]
      : ['기본 사육동']
    const remainingCapacity = capacity - initialCount
    const counts = new Map<string, number>()
    initial.forEach((a) => counts.set(a.facility, (counts.get(a.facility) ?? 0) + 1))
    const facilities = facilityNames.map((name, i) => ({
      id: `facility-${division.id}-${i + 1}`,
      name,
      divisionId: division.id,
      capacity: initial.length
        ? (counts.get(name) ?? 0) +
          Math.floor(remainingCapacity / facilityNames.length) +
          (i < remainingCapacity % facilityNames.length ? 1 : 0)
        : capacity,
      condition: 84,
    }))
    g.facilities.push(...facilities)
    const maturity = Math.max(
      1,
      Math.min(240, Math.round(profile.operatingValue(/성숙.*개월|번식.*개월/, 18))),
    )
    const breed =
      String(settings['대상 품종'] ?? '')
        .trim()
        .slice(0, 180) || '시나리오 기본종'
    const ids = new Set(g.animals.map((a) => a.id))
    const reserved = new Set(g.animals.flatMap((a) => [a.id, a.sireId, a.damId]))
    let sequence = 0
    const records = initial.length
      ? initial
      : Array.from({ length: initialCount }, (_, index): AnimalProfile => {
          let id: string
          do {
            id = `animal-${division.id}-${++sequence}`
          } while (reserved.has(id))
          return {
            id,
            name: `개체 ${index + 1}`,
            breed: breed === '직접 입력' ? '시나리오 기본종' : breed,
            sex: index % 2 ? 'male' : 'female',
            birthDate: WorldClock.afterMonths(
              g.date,
              -maturity - Math.floor(this.random.between(0, 28)),
            ),
            health: Math.round(this.random.between(76, 95)),
            lineage: '기초 개체 · 부모 미상',
            facility: facilities[0].name,
          }
        })
    records.forEach((record) => {
      if (ids.has(record.id)) throw new Error('개체 식별자가 중복됩니다.')
      ids.add(record.id)
      if (record.birthDate > g.date) throw new Error('초기 개체의 생일은 시작일 이전이어야 합니다.')
      if (record.eligibleFrom && record.eligibleFrom < record.birthDate)
        throw new Error('개체의 번식 가능일이 생일보다 빠릅니다.')
      if (
        record.sireId === record.id ||
        record.damId === record.id ||
        (record.sireId && record.sireId === record.damId)
      )
        throw new Error('개체의 부모 식별자가 올바르지 않습니다.')
    })
    const ancestors = new Map(records.map((a) => [a.id, a]))
    records.forEach((record) => {
      ;[record.sireId, record.damId].forEach((parentId, index) => {
        const parent = parentId ? ancestors.get(parentId) : undefined
        if (parent && parent.sex !== 'unknown' && parent.sex !== (index === 0 ? 'male' : 'female'))
          throw new Error('등록된 개체의 성별과 부모 역할이 일치하지 않습니다.')
        if (parent && parent.birthDate >= record.birthDate)
          throw new Error('부모 개체는 자식보다 먼저 태어나야 합니다.')
      })
      const facility = facilities.find((f) => f.name === record.facility)!
      const eligible = record.eligibleFrom ?? WorldClock.afterMonths(record.birthDate, maturity)
      g.animals.push({
        ...record,
        facilityId: facility.id,
        divisionId: division.id,
        availableOn: eligible,
        bornTurn: g.turn,
        status: eligible <= g.date ? 'adult' : 'juvenile',
        notes: [{ date: g.date, description: '개시 개체 등록' }],
      })
    })
    return true
  }

  advance(months: number) {
    const g = this.game,
      s = g.scenario
    if (!g.facilities.length) return
    const animalIds = new Set(
      g.animals.flatMap((animal) => [animal.id, animal.sireId, animal.damId]),
    )
    const welfare = g.policies.find((p) => p.kind === 'welfare')?.intensity ?? 0
    g.facilities.forEach((f) => {
      const division = g.divisions.find((d) => d.id === f.divisionId)
      const profile = new Industry(
        division?.industry ?? s.industry,
        division?.industrySettings ?? s.industrySettings,
      )
      const maturity = Math.max(
        1,
        Math.min(240, Math.round(profile.operatingValue(/성숙.*개월|번식.*개월/, 18))),
      )
      const rest = Math.max(1, Math.min(48, Math.round(profile.operatingValue(/휴식.*개월/, 6))))
      const residents = g.animals.filter((a) => a.facilityId === f.id)
      const use = residents.length / f.capacity
      f.condition = Math.max(
        25,
        Math.min(
          100,
          f.condition +
            (85 - Math.max(0, use - 0.73) * 32 + welfare * 0.07 - f.condition) *
              (1 - Math.exp(-months / 6)),
        ),
      )
      residents.forEach((a) => {
        const previous = a.health
        a.health = Math.max(
          12,
          Math.min(
            100,
            a.health +
              (f.condition - previous) * (1 - Math.exp(-months / 12)) +
              this.random.between(-0.7, 0.7) * Math.sqrt(months),
          ),
        )
        if (previous >= 65 && a.health < 65)
          a.notes.push({ date: g.date, description: '건강 지수 하락으로 관찰 대상 등록' })
        if (a.status === 'juvenile' && a.availableOn <= g.date) {
          a.status = 'adult'
          a.notes.push({ date: g.date, description: '설정한 성숙 시점 도달' })
        }
      })
      let free = f.capacity - residents.length
      if (free <= 0) return
      const males = residents.filter(
        (a) => a.sex === 'male' && a.status === 'adult' && a.health >= 72,
      )
      residents
        .filter(
          (a) =>
            a.sex === 'female' && a.status === 'adult' && a.availableOn <= g.date && a.health >= 72,
        )
        .forEach((dam) => {
          if (
            free <= 0 ||
            !this.random.occurs(0.14 * (f.condition / 100) * (1 - Math.max(0, use - 0.8)), months)
          )
            return
          // Exclude known parents, offspring and full/half siblings from candidate pairs.
          const sire = males.find(
            (a) =>
              a.breed === dam.breed &&
              a.id !== dam.sireId &&
              a.damId !== dam.id &&
              !(dam.sireId && dam.sireId === a.sireId) &&
              !(dam.damId && dam.damId === a.damId),
          )
          if (!sire) return
          let suffix = g.animals.length
          while (animalIds.has('offspring-' + g.turn + '-' + suffix)) suffix++
          const id = 'offspring-' + g.turn + '-' + suffix
          animalIds.add(id)
          const ready = WorldClock.afterMonths(g.date, maturity)
          g.animals.push({
            id,
            name: `신생 개체 ${g.animals.length + 1}`,
            breed: dam.breed,
            sex: this.random.sample() < 0.5 ? 'female' : 'male',
            birthDate: g.date,
            health: Math.round(this.random.between(74, 94)),
            lineage: `${sire.name} × ${dam.name}`.slice(0, 790),
            sireId: sire.id,
            damId: dam.id,
            facility: f.name,
            facilityId: f.id,
            divisionId: f.divisionId,
            availableOn: ready,
            eligibleFrom: ready,
            bornTurn: g.turn,
            status: 'juvenile',
            notes: [{ date: g.date, description: '출생 및 혈통 등록' }],
          })
          dam.availableOn = WorldClock.afterMonths(g.date, rest)
          dam.notes.push({ date: g.date, description: '출산 후 회복기간 시작' })
          free--
        })
    })
  }
}
