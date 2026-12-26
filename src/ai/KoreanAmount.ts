import type { Scenario } from '../domain/schema'

export type OpeningLoanTerms = {
  name?: string
  rateType?: Scenario['loanRateType']
  interestRate?: number
  graceMonths?: number
  repaymentMonths?: number
  repaymentMethod?: Scenario['repaymentMethod']
}

export type OpeningFinancialFacts = {
  capital?: number
  cash?: number
  cashBasis?: 'stated' | 'capitalLessSpent' | 'capitalOnly'
  remainingCapital?: number
  loan?: OpeningLoanTerms
  spent?: number
  debt?: number
  debtScope?: 'combined'
  land?: number
  landPurchasePrice?: number
  constructionBudget?: number
  constructionPaid?: number
}

// Korean monetary expressions group digits at 만, 억 and 조. Smaller units accumulate inside each group.
export class KoreanAmount {
  private static digits = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`
  private static currencyCodes = Intl.supportedValuesOf('currency').join('|')
  private static units: Record<string, number> = {
    십: 10,
    백: 100,
    천: 1000,
    만: 10000,
    억: 100000000,
    조: 1000000000000,
  }
  private static currencies: Record<string, string> = {
    원: 'KRW',
    '₩': 'KRW',
    달러: 'USD',
    미국달러: 'USD',
    캐나다달러: 'CAD',
    호주달러: 'AUD',
    싱가포르달러: 'SGD',
    루피: 'INR',
    $: 'USD',
    엔: 'JPY',
    엔화: 'JPY',
    유로: 'EUR',
    '€': 'EUR',
    파운드: 'GBP',
    '£': 'GBP',
    위안: 'CNY',
  }
  constructor(
    readonly value: number,
    readonly currency: string | undefined,
    readonly start: number,
    readonly end: number,
  ) {}

  static inText(text: string, includeUnmarked = false, scenarioCurrency?: string) {
    const digits = KoreanAmount.digits
    const extraCode =
      scenarioCurrency && /^[A-Z]{3}$/.test(scenarioCurrency) ? '|' + scenarioCurrency : ''
    const code = '(?:' + KoreanAmount.currencyCodes + extraCode + ')(?![A-Za-z])'
    const prefix = '(?:' + code + String.raw`|₩|\$|€|£)`
    const suffix =
      '(?:' +
      code +
      String.raw`|(?:캐나다|호주|싱가포르|미국)\s*달러|달러|루피|엔화?|유로|파운드|위안|원)`
    const scaled = digits + '\\s*[십백천만억조](?:\\s*(?:' + digits + '\\s*)?[십백천만억조])*'
    const body = '(?:' + scaled + '(?:\\s*' + digits + '(?=\\s*' + suffix + '))?|' + digits + ')'
    const expression = new RegExp(
      '(?:(' + prefix + ')\\s*)?(' + body + ')(?:\\s*(' + suffix + '))?',
      'gi',
    )
    return Array.from(text.matchAll(expression)).flatMap((found) => {
      const raw = found[2]
      const after = text.slice(found.index + found[0].length)
      if (
        !found[1] &&
        !found[3] &&
        ((!includeUnmarked && !/[십백천만억조]/.test(raw)) ||
          /^\s*(?:개월|분기|시간|년|월|일|주|명|개|곳|평|번|호|마리|채|%|퍼센트|㎡|m²)/i.test(after))
      )
        return []
      const currencies = [found[1], found[3]]
        .filter(Boolean)
        .map((unit: string) => KoreanAmount.currencies[unit.replace(/\s/g, '')] ?? unit.toUpperCase())
      if (new Set(currencies).size > 1) throw new Error('한 금액에 표시된 통화가 서로 다릅니다.')
      // Keep Korean scale arithmetic exact for amounts like 1.15억원 and reject fractions of a base unit.
      const tokens = raw.replaceAll(',', '').match(/\d+(?:\.\d+)?|[십백천만억조]/g)!
      const decimals = Math.max(0, ...tokens.map((token) => token.split('.')[1]?.length ?? 0))
      const one = 10n ** BigInt(decimals)
      let total = 0n,
        group = 0n,
        digit: bigint | undefined
      tokens.forEach((token) => {
        const scale = KoreanAmount.units[token]
        if (!scale) {
          const [integer, fraction = ''] = token.split('.')
          digit = BigInt(integer + fraction.padEnd(decimals, '0'))
        } else if (scale < 10000) {
          group += (digit ?? one) * BigInt(scale)
          digit = undefined
        } else {
          total += (group + (digit ?? (group ? 0n : one))) * BigInt(scale)
          group = 0n
          digit = undefined
        }
      })
      const numerator = total + group + (digit ?? 0n)
      return [
        new KoreanAmount(
          numerator % one === 0n ? Number(numerator / one) : NaN,
          currencies[0],
          found.index,
          found.index + found[0].length,
        ),
      ]
    })
  }

  static read(text: string, scenarioCurrency?: string) {
    const amounts = KoreanAmount.inText(text, false, scenarioCurrency)
    if (amounts.length > 1) throw new Error('한 번에 하나의 실행 금액을 지정해 주세요.')
    const amount = amounts[0]
    if (!amount) return undefined
    if (/[-−]\s*$/.test(text.slice(0, amount.start)))
      throw new Error('금액은 양수로 입력하고 매각 또는 감액처럼 행동을 지정해 주세요.')
    if (/^,\d/.test(text.slice(amount.end)) || /\d,$/.test(text.slice(0, amount.start)))
      throw new Error('금액의 자릿수를 확인해 주세요. 쉼표는 천 단위로 입력해 주세요.')
    if (!Number.isSafeInteger(amount.value) || amount.value > 1e15)
      throw new Error('금액을 통화 기본 단위의 정수로 입력해 주세요.')
    return amount
  }

  static opening(story: string, currency: string, operators?: readonly string[]): OpeningFinancialFacts {
    // Treat a stated absence of debt like an explicit zero in that same owner's sentence.
    story = story.replace(
      /(부채|대출|차입금)(?:은|는|이|가)?\s*(?:전혀\s*)?(?:없(?:음|습니다|고|다)|없는\s*상태)|무차입\s*경영/g,
      (_match, label: string | undefined) => (label ?? '부채') + ' 0 ' + currency + ', ',
    )
    type Field = Exclude<keyof OpeningFinancialFacts, 'cashBasis' | 'remainingCapital' | 'loan' | 'debtScope'>
    const borrowers = String.raw`(?:(?:두|양|전체|모든|[2-9])\s*(?:개(?:의)?\s*)?(?:개인\s*)?사업자(?:들)?|사업자\s*(?:두|[2-9])\s*(?:곳|개)|브랜드\s*전체)`
    const combined = String.raw`(?:합계|합산(?:액)?|총액|합한|합친|합쳐(?:서)?(?:\s*총)?|합하면)`
    const particle = String.raw`\s*(?:이고|이며|으로|[로은는이가의을를:=])?\s*`
    const group = borrowers + particle
    const total = combined + String.raw`(?:\s*금액)?` + particle
    const debtLabel = String.raw`(?:부채|대출(?:금)?|차입금)(?:\s*(?:잔액|잔고|원금|규모))?` + particle
    // Keep a total attached to its loan. A story can describe other shared assets in adjacent clauses.
    const combinedDebtBefore = new RegExp(
      String.raw`(?:${debtLabel}${group}${total}|${group}${debtLabel}${total}|${group}${total}${debtLabel})(?:약\s*)?$`,
    )
    const endsWithDebt = new RegExp(debtLabel + '$')
    const endsWithGroupTotal = new RegExp(group + total + '$')
    const startsWithDebt = new RegExp('^' + particle + debtLabel)
    const startsWithGroupTotal = new RegExp('^' + particle + group + total)
    const startsWithDebtGroupTotal = new RegExp('^' + particle + debtLabel + group + total)
    const negatedTotal = new RegExp(group + total + '(?:아닌|아니|아닙)')
    const combinedValues = new Set<number>()
    const named = new Set<Field>()
    const unqualified = new Map<Field, number[]>()
    const brandTotals = new Map<Field, number[]>()
    const describedLoans = new Map<Map<Field, number[]>, Set<number>>()

    const facts: OpeningFinancialFacts = {}
    const amounts = KoreanAmount.inText(story, true, currency)
    const splitOwnership =
      /독립(?:적인)?\s*(?:경영|사업자)|(?:두|2)\s*개(?:의)?\s*개인\s*사업자|각자\s*(?:경영|운영)|각각.{0,12}(?:사업자|소유)|사업자.{0,12}각각|개인\s*(?:명의|소유)|소유주/.test(
        story,
      )
    const linkedCapital = /그\s*중|이\s*중|자본금.{0,24}(?:중|에서)|기\s*지출/.test(story)
    amounts.forEach((amount, index) => {
      const left = story
        .slice(amounts[index - 1]?.end ?? 0, amount.start)
        .split(/[.!?;\n,]/)
        .at(-1)!
        .trim()
      const right = story
        .slice(amount.end, amounts[index + 1]?.start)
        .split(/[.!?;\n,]/)[0]
        .trim()
      const term = left
        .replace(/[-−]\s*$/, '')
        .replace(/\s*(?:은|는|이|가|을|를|으로|로|에|:|=)?\s*(?:약|총|합계)?\s*$/, '')
        .trim()
      const construction = /건설|건축|공사/.test(left + ' ' + right)
      const spent =
        /^(?:[은는이가을를]\s*)?(?:이미\s*)?(?:(?:소모|지출|사용|소진)(?:했|함|한|하였|$)|썼|쓴\s*상태)/.test(
          right,
        )
      const sharedDebt =
        combinedDebtBefore.test(left) ||
        (endsWithGroupTotal.test(left) && startsWithDebt.test(right)) ||
        (!negatedTotal.test(right) &&
          (startsWithDebtGroupTotal.test(right) || (endsWithDebt.test(left) && startsWithGroupTotal.test(right))))
      let field: Field | undefined
      if (
        /(?:자본금|초기\s*자본|납입\s*자본)$/.test(term) ||
        /^(?:의\s*)?(?:초기\s*)?자본금/.test(right)
      )
        field = 'capital'
      else if (
        /(?:현금(?:\s*잔[고액])?|남은\s*(?:돈|자금)|잔여\s*자금|초기\s*(?:예산|자금)|창업\s*예산)$/.test(
          term,
        ) ||
        /^(?:의\s*)?(?:(?:가용|보유|잔여)\s*)?현금/.test(right)
      )
        field = spent ? 'spent' : 'cash'
      else if (
        sharedDebt ||
        /(?:부채|대출(?:금)?|차입금)(?:\s*(?:잔액|잔고|원금|규모))?$/.test(term) ||
        /^(?:(?:정도|가량|쯤)\s*)?(?:의|[은는이가을를])?\s*(?:부채|차입금|대출(?:금)?(?:[은는이가]|\s*잔액|을?\s*받|(?=\s|$))|빌렸|차입했)/.test(
          right,
        )
      )
        field = 'debt'
      else if (
        /(?:토지|땅|부지)(?:의?\s*(?:취득가(?:격)?|매입가(?:격)?|구입가(?:격)?|장부가(?:액)?))?$/.test(
          term,
        ) ||
        (/(?:토지|땅|부지)/.test(left) && /^(?:에|으로|로)?\s*(?:구입|취득|매입|매수)/.test(right)) ||
        /^(?:에|으로|로)\s*(?:토지|땅|부지)(?:를|을)?\s*(?:구입|취득|매입|매수)/.test(right)
      )
        field = 'landPurchasePrice'
      else if (construction && /(?:기\s*지급|기\s*지출|지급액|기성금|납부액)$/.test(term))
        field = 'constructionPaid'
      else if (
        construction &&
        /^(?:[을를은는]\s*)?(?:이미\s*)?(?:지급했|지출했|납부했|지불했|지급함|납부함)/.test(right)
      )
        field = 'constructionPaid'
      else if (
        /(?:공사비|건축비|건설비|총공사비|공사\s*예산|건설\s*예산)(?:용)?$/.test(term) ||
        /^(?:에|으로|로)\s*(?:(?:현재|지금)\s*)?(?:건설|공사|건축)\s*중/.test(right)
      )
        field = 'constructionBudget'
      else if (/(?:기\s*지출(?:액)?|이미\s*(?:소모|지출|사용)한\s*(?:금액|비용))$/.test(term) || spent)
        field = 'spent'
      if (!field) return
      if (
        field === 'debt' &&
        /(?:예정|계획|목표|신청|희망|가능|한도|검토|받을|받으려|필요|받고\s*싶)/.test(left + ' ' + right)
      )
        return
      if (field === 'debt' && !/잔액|잔고/.test(term) && /상환했|갚았|전액\s*상환/.test(right)) {
        return
      }
      if (
        field === 'landPurchasePrice' &&
        /예정|계획|희망|검토|구입할|매입할|임차|임대|매각|매도/.test(right)
      )
        return
      if (/[-−]\s*$/.test(left) || !Number.isSafeInteger(amount.value) || amount.value > 1e15)
        throw new Error('초기 금액은 통화 기본 단위의 0 이상 정수로 입력해 주세요.')
      if (/^,\d/.test(story.slice(amount.end)) || /\d,$/.test(story.slice(0, amount.start)))
        throw new Error('금액의 자릿수를 확인해 주세요. 쉼표는 천 단위로 입력해 주세요.')
      if (amount.currency && amount.currency !== currency)
        throw new Error('입력한 금액의 통화와 지정한 시나리오 통화가 다릅니다. 통화를 맞춰 주세요.')
      if (/^\s*(?:~|～|에서\s*\d)/.test(story.slice(amount.end)))
        throw new Error('초기 금액의 범위가 있습니다. 시작 시점에 적용할 금액 하나를 입력해 주세요.')
      let observed = unqualified
      if (field === 'debt' && sharedDebt) {
        observed = brandTotals
        combinedValues.add(amount.value)
      } else if (operators) {
        const sentence = story
          .slice(0, amount.start)
          .split(/[!?;\n]|\.(?!\d)/)
          .at(-1)!
        const ownerAt = Math.max(
          -1,
          ...operators.map((owner) => sentence.lastIndexOf(owner)),
          ...Array.from(
            sentence.matchAll(
              /(?:각자|각각|[A-Za-z가-힣0-9]+\s*사업자(?:의|는|은|별)|사업자\s*[A-Z0-9](?=$|[\s.,:;의은는이가]))/g,
            ),
            (match) => match.index,
          ),
        )
        const brandAt = Math.max(
          -1,
          ...Array.from(
            sentence.matchAll(
              /브랜드\s*(?:전체|공통|합계|총)|(?:브랜드|사업자)\s*(?:합산|합계)|전체\s*(?:합계|자본금|현금|부채)|두\s*사업자의?\s*합계/g,
            ),
            (match) => match.index,
          ),
        )
        if (ownerAt > brandAt) {
          named.add(field)
          return
        }
        if (brandAt >= 0) observed = brandTotals
      }
      if (field === 'debt' && /^(?:의\s*)?대출(?:금)?[은는]/.test(right)) {
        const referenced = describedLoans.get(observed) ?? new Set<number>()
        referenced.add(amount.value)
        describedLoans.set(observed, referenced)
      } else {
        const entries = observed.get(field) ?? []
        entries.push(amount.value)
        observed.set(field, entries)
      }
    })
    describedLoans.forEach((references, observed) => {
      const debts = observed.get('debt') ?? []
      references.forEach((principal) => {
        if (!debts.includes(principal)) debts.push(principal)
      })
      observed.set('debt', debts)
    })
    const fields = new Set([...unqualified.keys(), ...brandTotals.keys()])
    fields.forEach((field) => {
      const entries = brandTotals.get(field) ?? unqualified.get(field)!
      if (operators && !brandTotals.has(field) && entries.length > 1) {
        named.add(field)
        return
      }
      if (new Set(entries).size > 1)
        throw new Error(
          '동일한 초기 항목에 여러 금액이 있습니다. 시작 시점에 적용할 금액 하나를 입력해 주세요.',
        )
      facts[field] = entries[0]
    })
    if (facts.debt !== undefined && combinedValues.has(facts.debt)) facts.debtScope = 'combined'
    if (
      facts.capital !== undefined &&
      facts.spent !== undefined &&
      linkedCapital &&
      facts.spent <= facts.capital
    )
      facts.remainingCapital = facts.capital - facts.spent
    if (facts.debt !== undefined && facts.debt > 0) {
      const terms: OpeningLoanTerms = {}
      let loanContext = false
      const clauses = story.split(/[!?;\n]|[.,](?!\d)/)
      const loanText = clauses
        .filter((clause) => {
          if (!clause.trim()) return false
          if (/지원금|지원자금|보조금|예금|적금/.test(clause) && !/대출|차입/.test(clause)) {
            loanContext = false
            return false
          }
          if (/대출|차입금/.test(clause)) loanContext = !/신청할|검토\s*중|받을\s*예정/.test(clause)
          else if (
            !/^\s*(?:약정|연\s*(?:이율|리|\d)|금리|이자율|(?:고정|변동)\s*금리|거치|상환|(?:원금|원리금)?\s*균등|만기\s*일시|[-\d.]+\s*(?:%|퍼센트|프로)\s*(?:의\s*)?(?:고정|변동)\s*금리|\d+\s*(?:년|개월)\s*(?:거치|(?:원리금|원금)?\s*균등|상환))/.test(
              clause,
            )
          )
            loanContext = false
          return loanContext
        })
        .join(' / ')
      const namedLoan =
        loanText.match(/(?:대출명|대출\s*상품명)\s*[:=]\s*["“]?([^,.;/"”\n]{1,70})/)?.[1]?.trim() ??
        loanText.match(/(?:농신보|농림수산업자신용보증기금)\s*(?:보증(?:부|서)?\s*)?대출/)?.[0]
      if (namedLoan) terms.name = namedLoan
      const fixed = /고정\s*(?:금리|이율)|(?:금리|이율)[^,;/]{0,22}고정/.test(loanText)
      const variable = /변동\s*(?:금리|이율)|(?:금리|이율)[^,;/]{0,22}변동/.test(loanText)
      if (fixed && variable)
        throw new Error('개시 대출에 적용할 고정 또는 변동 금리 조건을 하나만 지정해 주세요.')
      if (fixed || variable) terms.rateType = fixed ? 'fixed' : 'variable'
      const percentages = Array.from(loanText.matchAll(/(-?\d+(?:\.\d+)?)\s*(?:%|퍼센트|프로)/g))
        .filter((match) => {
          const before = loanText.slice(0, match.index)
          const after = loanText.slice(match.index + match[0].length)
          return (
            /(?:금리|이율|이자율)\s*(?:[은는이가:=]\s*)?(?:연\s*)?$|연\s*$/.test(before) ||
            /^\s*(?:의|로)?\s*(?:(?:고정|변동)\s*)?(?:금리|이율|이자율)/.test(after)
          )
        })
        .map((match) => Number(match[1]))
      if (percentages.length) {
        if (new Set(percentages).size !== 1 || percentages[0] < 0 || percentages[0] > 100)
          throw new Error('개시 대출의 연이율 하나를 0~100% 범위에서 입력해 주세요.')
        terms.interestRate = percentages[0]
      }
      const methods = new Set(
        Array.from(loanText.matchAll(/원리금\s*균등|원금\s*균등|만기\s*일시\s*상환/g), (match) =>
          match[0].replace(/\s/g, ''),
        ),
      )
      if (methods.size > 1 || (!methods.size && /균등\s*(?:분할\s*)?상환/.test(loanText)))
        terms.repaymentMethod = 'undecided'
      else if (methods.has('원리금균등')) terms.repaymentMethod = 'annuity'
      else if (methods.has('원금균등')) terms.repaymentMethod = 'equalPrincipal'
      else if (methods.has('만기일시상환')) terms.repaymentMethod = 'bullet'
      Array.from(loanText.matchAll(/(-?\d+(?:\.\d+)?)\s*(년|개월|달)(?:\s*(\d+)\s*개월)?/g)).forEach(
        (duration) => {
          const before = loanText.slice(0, duration.index)
          const after = loanText.slice(duration.index + duration[0].length)
          const follows = after.match(
            /^\s*(?:간(?:의)?\s*)?(거치|(?:(?:원리금|원금)?\s*균등\s*)?(?:분할\s*)?상환)/,
          )?.[1]
          const leading = before.match(/(거치|상환)\s*(?:기간)?\s*(?:[이가은는:=]\s*)?$/)?.[1]
          const label =
            leading && /^\s*(?:거치|상환)\s*(?:기간)?\s*\d/.test(after) ? leading : (follows ?? leading)
          if (!label) return
          const field = label === '거치' ? 'graceMonths' : 'repaymentMonths'
          const months = Number(duration[1]) * (duration[2] === '년' ? 12 : 1) + Number(duration[3] ?? 0)
          if (
            !Number.isInteger(months) ||
            months < (field === 'graceMonths' ? 0 : 1) ||
            months > (field === 'graceMonths' ? 600 : 1200) ||
            (terms[field] !== undefined && terms[field] !== months)
          )
            throw new Error('대출의 거치기간과 상환기간을 각각 명확한 개월 수로 지정해 주세요.')
          terms[field] = months
        },
      )
      if (Object.keys(terms).length) facts.loan = terms
    }
    if (facts.cash !== undefined) facts.cashBasis = 'stated'
    else if (
      facts.capital !== undefined &&
      !named.has('cash') &&
      !named.has('spent') &&
      !named.has('debt')
    ) {
      if (facts.spent !== undefined && linkedCapital && !facts.debt && facts.spent <= facts.capital) {
        facts.cash = facts.capital - facts.spent
        facts.cashBasis = 'capitalLessSpent'
      } else if (facts.spent === undefined) {
        facts.cash = facts.capital
        facts.cashBasis = 'capitalOnly'
      }
    }
    if (facts.landPurchasePrice !== undefined && !splitOwnership && !operators)
      facts.land = facts.landPurchasePrice
    return facts
  }
}
