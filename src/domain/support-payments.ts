import { z } from 'zod'
import { GeneralLedger } from './ledger'
import {
  SupportSchedulesSchema,
  type GameState,
  type Scenario,
  type SupportReceipt,
  type SupportSchedule,
} from './schema'
export {
  SupportScheduleSchema,
  SupportSchedulesSchema,
  SupportReceiptSchema,
  type SupportSchedule,
} from './schema'
import { WorldClock } from './world'

const wonUnits: Record<string, number> = { 원: 1, 천원: 1000, 만원: 10000, 만: 10000 }
const supportProgram =
  /육성\s*지원(?:자금|금)?|영농\s*정착\s*지원(?:금)?|청년\s*농(?:업인)?\s*지원금|지원금|보조금/
export class SupportPayments {
  static fromStory(
    story: string,
    scenario: Pick<
      Scenario,
      'startDate' | 'currency' | 'founder' | 'cofounders' | 'businessOperators'
    >,
  ): SupportSchedule[] {
    const clauses = story
      .split(/[\n!?。]+|(?<!\d)\.(?:\s+|$)/)
      .map((text) => text.trim())
      .filter(Boolean)
    const index = clauses.findIndex(
      (text) =>
        supportProgram.test(text) && /월(?:\s*\d{1,2}일)?\s*(?:부터|에서?\s*시작)/.test(text),
    )
    if (index < 0 || scenario.currency !== 'KRW') return []
    const first = clauses[index]
    if (/받지\s*않|지급\s*(?:취소|중단)|지원\s*(?:대상[이가]?\s*아니|불가)|미선정/.test(first))
      return []
    const scope = clauses.slice(index, index + 5).join(' ')
    if (
      /(?:\d|씩)\s*(?:달러|유로|엔화?|위안|USD|EUR|JPY)|분기마다|분기당|연간\s*[\d,]|연\s*지급|일시금/.test(
        scope,
      )
    )
      return []
    const date = first.match(
      /(?:(내년|올해|금년|다음\s*해|\d{4}\s*년)\s*)?(\d{1,2})\s*월(?:\s*(\d{1,2})\s*일)?\s*(?:부터|에(?:서)?\s*시작)/,
    )
    if (!date) return []
    const year =
      date[1]?.match(/\d{4}/)?.[0] ??
      String(Number(scenario.startDate.slice(0, 4)) + Number(/내년|다음/.test(date[1] ?? '')))
    const firstPayment =
      year + '-' + date[2].padStart(2, '0') + '-' + (date[3] ?? '1').padStart(2, '0')
    if (!z.iso.date().safeParse(firstPayment).success) return []
    const operators = [
      ...new Set(
        scenario.businessOperators ??
          [scenario.founder, ...scenario.cofounders.split(/[,·/\s]+/)].filter(Boolean),
      ),
    ]
    const program = first.match(supportProgram)![0]
    const local = scope.match(
      /([가-힣]{2,8}(?:시|군|구|도))\s*(?:에서(?:는)?|가|의|는)?\s*(?:(\d+)\s*년(?:이)?\s*(?:지나면|지난\s*(?:후|뒤)|이후|경과\s*후)\s*)?(\d+)\s*년\s*(?:동안|간)?\s*(?:매월|매달|월)?\s*([\d,]+(?:\.\d+)?)\s*(만\s*원|천\s*원|원|만)?\s*씩/,
    )
    const grantClauses = clauses.filter(
      (clause, position) =>
        supportProgram.test(clause) ||
        (local && clause.includes(local[0])) ||
        (position > index &&
          position <= index + 3 &&
          /(?:이것|이\s*금액|각각|각자|둘\s*다|각\s*사업자).*(?:받|수령|지급|입금|계좌|통장)/.test(
            clause,
          ) &&
          !/대출|매출|자본금|임대료|급여/.test(clause)),
    )
    const recipientText = grantClauses.join(' ')
    const named = operators.filter((person) => recipientText.includes(person))
    const each = /각각|모두|각자|(?:둘|두\s*명)\s*다|1인당|각\s*사업자/.test(recipientText)
    const entireGroup = /(?:두|모든|양)\s*(?:대표|사업자|사람|분)|둘\s*다|각\s*사업자/.test(
      recipientText,
    )
    const recipients =
      each && (named.length === 0 || (entireGroup && named.length === 1))
        ? operators
        : named.length === 1 || (each && named.length > 1)
          ? named
          : operators.length === 1
            ? operators
            : []
    if (!recipients.length) return []
    const initial = scope.slice(0, local?.index ?? scope.length)
    const tiers = [
      ...initial.matchAll(
        /(?:첫\s*)?(\d{1,2})\s*년\s*(?:차(?:에는|에선|엔|에|은|는)?|은|는)\s*[:：]?\s*(?:매월|매달|월)?\s*([\d,]+(?:\.\d+)?)\s*(만\s*원|천\s*원|원|만)?(?:\s*씩)?/g,
      ),
    ]
    const rows: SupportSchedule[] = []
    if (tiers.length) {
      const term = initial.match(/(\d+)\s*년\s*(?:동안|간)/)
      if (
        (term && Number(term[1]) !== tiers.length) ||
        tiers.some((tier, i) => Number(tier[1]) !== i + 1)
      )
        return []
      tiers.forEach((tier, i) =>
        rows.push({
          id: 'support-stage-' + (i + 1),
          program,
          firstPayment: WorldClock.afterMonths(firstPayment, i * 12),
          months: 12,
          monthlyAmount:
            Number(tier[2].replaceAll(',', '')) * wonUnits[(tier[3] ?? '만원').replace(/\s/g, '')],
          recipients,
          account: 'personal',
        }),
      )
    } else {
      const flat = initial.match(
        /(\d+)\s*(년|개월)\s*(?:동안|간)?\s*(?:매달|매월|월)\s*([\d,]+(?:\.\d+)?)\s*(만\s*원|천\s*원|원|만)?(?:\s*씩)?/,
      )
      if (!flat) return []
      rows.push({
        id: 'support-stage-1',
        program,
        firstPayment,
        months: Number(flat[1]) * (flat[2] === '년' ? 12 : 1),
        monthlyAmount:
          Number(flat[3].replaceAll(',', '')) * wonUnits[(flat[4] ?? '만원').replace(/\s/g, '')],
        recipients,
        account: 'personal',
      })
    }
    if (local) {
      const elapsed = local[2] ? Number(local[2]) * 12 : rows.reduce((n, r) => n + r.months, 0)
      rows.push({
        id: 'support-local',
        program: local[1] + ' 지원금',
        firstPayment: WorldClock.afterMonths(firstPayment, elapsed),
        months: Number(local[3]) * 12,
        monthlyAmount:
          Number(local[4].replaceAll(',', '')) * wonUnits[(local[5] ?? '만원').replace(/\s/g, '')],
        recipients,
        account: 'personal',
      })
    }
    // An explicit statement after the initial narrative can apply to one program, year or recipient.
    const routes = grantClauses.flatMap((clause) => {
      const parts = clause.split(/[,;](?!\d)/)
      return parts.flatMap((part, partIndex) => {
        const mentions = [
          ...part.matchAll(
            /((?:개인\s*)?사업(?:자용|자|용)?|법인|회사|개인(?:용)?)(?:의)?\s*(?:명의(?:의)?\s*)?(?:통장|계좌)/g,
          ),
        ]
        return mentions.flatMap((mention, i) => {
          const before = part.slice(
            i === 0 ? 0 : mentions[i - 1].index! + mentions[i - 1][0].length,
            mention.index,
          )
          const after = part.slice(mention.index! + mention[0].length)
          if (
            /대출|차입|매출|임대료|대금|자본금|급여/.test(
              before.split(supportProgram).at(-1) ?? '',
            ) ||
            /^(?:[은는이가로에]\s*)?(?:아니|말고)|^[^,.;]{0,12}(?:받지\s*않|입금하지\s*않)/.test(
              after,
            )
          )
            return []
          const specificProgram = program !== '지원금' && program !== '보조금'
          const prior = parts[partIndex - 1] ?? ''
          let primary = specificProgram && before.includes(program)
          let city = !!local && (before.includes(local[1]) || /지자체/.test(before))
          if (!primary && !city && !supportProgram.test(before)) {
            primary = specificProgram && prior.includes(program)
            city = !!local && (prior.includes(local[1]) || /지자체/.test(prior))
          }
          const years = [...before.matchAll(/(\d{1,2})\s*년\s*차/g)].map((year) => Number(year[1]))
          const inInitial = clause === first
          const inCity = !!local && clause.includes(local[0])
          return [
            {
              account: /사업|법인|회사/.test(mention[1])
                ? ('business' as const)
                : ('personal' as const),
              names: recipients.filter((person) => before.includes(person)),
              years,
              primary: primary || (!city && inInitial),
              city: city || (!primary && inCity),
            },
          ]
        })
      })
    })
    const routed = rows.flatMap((row, i) => {
      const groups = new Map<SupportSchedule['sourceAccount'], string[]>()
      row.recipients.forEach((person) => {
        const route = routes
          .filter((entry) => {
            return (
              (!entry.names.length || entry.names.includes(person)) &&
              (!entry.years.length ||
                (row.id !== 'support-local' && entry.years.includes(i + 1))) &&
              (entry.primary === entry.city ||
                (entry.primary ? row.id !== 'support-local' : row.id === 'support-local'))
            )
          })
          .at(-1)
        const sourceAccount = route?.account
        groups.set(sourceAccount, [...(groups.get(sourceAccount) ?? []), person])
      })
      return Array.from(groups, ([sourceAccount, recipients]) => ({
        ...row,
        ...(sourceAccount ? { account: sourceAccount, sourceAccount } : {}),
        recipients,
        id:
          groups.size === 1
            ? row.id
            : row.id + '-' + (sourceAccount ?? (groups.has('personal') ? 'default' : row.account)),
      }))
    })
    const parsed = SupportSchedulesSchema.safeParse(routed)
    return parsed.success ? parsed.data : []
  }

  /** Actual due dates in this interval. A Jan-31 award returns to the 31st after February. */
  static due(
    game: GameState,
    start: string,
    end: string,
    includeStart = false,
  ): Omit<SupportReceipt, 'turn'>[] {
    const firstMonth = Number(start.slice(0, 4)) * 12 + Number(start.slice(5, 7))
    const lastMonth = Number(end.slice(0, 4)) * 12 + Number(end.slice(5, 7))
    return (game.scenario.supportSchedules ?? [])
      .flatMap((schedule) => {
        const anchor =
          Number(schedule.firstPayment.slice(0, 4)) * 12 + Number(schedule.firstPayment.slice(5, 7))
        const first = Math.max(0, firstMonth - anchor)
        const last = Math.min(schedule.months - 1, lastMonth - anchor)
        return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) =>
          WorldClock.afterMonths(schedule.firstPayment, first + i),
        ).flatMap((date) => {
          if (date > end || date < start || (!includeStart && date === start)) return []
          return schedule.recipients.flatMap((recipient, index) => {
            if (game.scenario.businessOperators && recipient !== game.scenario.founder) return []
            return [
              {
                id: 'support-payment:' + schedule.id + ':' + (index + 1) + ':' + date,
                scheduleId: schedule.id,
                date,
                recipient,
                account: schedule.account,
                amount: schedule.monthlyAmount,
              },
            ]
          })
        })
      })
      .sort((a, b) => a.date.localeCompare(b.date))
  }

  static settle(game: GameState, start: string) {
    if (!game.scenario.supportSchedules?.length) return
    const existing = new Set(game.supportReceipts?.map((row) => row.id))
    this.due(game, start, game.date, game.turn === 0).forEach((receipt) => {
      if (existing.has(receipt.id)) return
      if (receipt.account === 'business') {
        const schedule = game.scenario.supportSchedules!.find(
          (row) => row.id === receipt.scheduleId,
        )!
        new GeneralLedger(game, game.turn, receipt.date).post(
          schedule.program + ' 사업 지원금 수령 · ' + receipt.recipient,
          'restrictedCash',
          'grantLiability',
          receipt.amount,
          receipt.id,
          'operating',
        )
      }
      game.supportReceipts ??= []
      game.supportReceipts.push({ ...receipt, turn: game.turn })
      existing.add(receipt.id)
    })
  }

  static audit(game: GameState) {
    if (!game.scenario.supportSchedules?.length && !game.supportReceipts?.length) return
    const expected = new Map(
      this.due(game, game.scenario.startDate, game.date, true).map((row) => [row.id, row]),
    )
    const postings = new Map<string, GameState['ledger'][number]>()
    game.ledger
      .filter((line) => line.reference.startsWith('support-payment:'))
      .forEach((line) => {
        if (postings.has(line.reference)) throw new Error('지원금 수령 전표가 중복되었습니다.')
        postings.set(line.reference, line)
      })
    game.supportReceipts?.forEach((row) => {
      const target = expected.get(row.id)
      const period = game.reports[row.turn]
      if (
        !target ||
        target.date !== row.date ||
        target.amount !== row.amount ||
        target.account !== row.account ||
        target.recipient !== row.recipient ||
        target.scheduleId !== row.scheduleId ||
        !period ||
        row.date > period.date ||
        (row.turn === 0 ? row.date !== period.date : row.date <= period.startDate)
      )
        throw new Error('지원금 수령 이력이 지급 일정과 일치하지 않습니다.')
      const line = postings.get(row.id)
      if (
        row.account === 'business'
          ? !line ||
            line.date !== row.date ||
            line.turn !== row.turn ||
            line.amount !== row.amount ||
            line.debit !== 'restrictedCash' ||
            line.credit !== 'grantLiability' ||
            line.flow !== 'operating'
          : line !== undefined
      )
        throw new Error('지원금 수령 계정과 기업 원장이 일치하지 않습니다.')
      expected.delete(row.id)
      postings.delete(row.id)
    })
    if (expected.size || postings.size)
      throw new Error('지급일이 도래한 지원금의 수령 기록이 누락되었습니다.')
  }
}
