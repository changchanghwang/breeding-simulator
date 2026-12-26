import { WorldClock } from './world'
import { SupportPayments } from './support-payments'
import {
  AccountSchema,
  type Account,
  type GameState,
  type Metrics,
  type Transaction,
} from './schema'

/** Each journal line is one balanced posting in whole units of the scenario currency. */
export class GeneralLedger {
  constructor(
    readonly game: GameState,
    readonly turn: number,
    readonly date: string,
  ) {}

  static openingAccounts(): GameState['accounts'] {
    return Object.fromEntries(
      AccountSchema.options.map((account) => [account, 0]),
    ) as GameState['accounts']
  }

  post(
    description: string,
    debit: Account,
    credit: Account,
    amount: number,
    reference: string,
    flow: Transaction['flow'] = 'noncash',
  ) {
    const rounded = Math.round(amount)
    if (rounded === 0) return
    if (rounded < 0 || !Number.isSafeInteger(rounded) || debit === credit)
      throw new Error('분개 금액과 계정을 확인해 주세요.')
    const balances = this.game.accounts
    if (
      !Number.isSafeInteger(balances[debit] + rounded) ||
      !Number.isSafeInteger(balances[credit] - rounded)
    )
      throw new Error('원장 금액이 안전한 계산 범위를 초과합니다.')
    balances[debit] += rounded
    balances[credit] -= rounded
    this.game.ledger.push({
      id: `txn-${this.turn}-${this.game.ledger.length + 1}`,
      turn: this.turn,
      date: this.date,
      description: description.slice(0, 180),
      debit,
      credit,
      amount: rounded,
      reference,
      flow,
    })
  }

  accrue(
    description: string,
    debit: Account,
    credit: Account,
    amount: number,
    reference: string,
    flow: Transaction['flow'] = 'noncash',
  ) {
    const key = JSON.stringify([debit, credit, reference])
    const exact = amount + (this.game.accrualRemainders?.[key] ?? 0)
    const booked = Math.round(exact)
    this.post(description, debit, credit, booked, reference, flow)
    const remainder = exact - booked
    if (Math.abs(remainder) > 1e-10) {
      this.game.accrualRemainders ??= {}
      this.game.accrualRemainders[key] = remainder
    } else if (this.game.accrualRemainders) delete this.game.accrualRemainders[key]
    return booked
  }

  pay(
    description: string,
    liability: Account,
    requested: number,
    reference: string,
    flow: Transaction['flow'] = 'operating',
  ) {
    const amount = Math.max(
      0,
      Math.min(-this.game.accounts[liability], this.game.accounts.cash, requested),
    )
    return this.accrue(description, liability, 'cash', amount, reference, flow)
  }

  statements(period = this.turn): Metrics {
    const { accounts: a, ledger, employees, reports } = this.game
    if (period < this.game.turn) {
      const closed = reports.find((row) => row.turn === period)
      if (!closed) throw new Error('해당 기간의 결산 보고서를 찾을 수 없습니다.')
      return { ...closed.metrics }
    }
    const periodLedger = ledger.filter((line) => line.turn === period && line.flow !== 'opening')
    const closing = Object.fromEntries(
      AccountSchema.options.map((account) => [account, 0]),
    ) as GameState['accounts']
    const flows = { operating: 0, investing: 0, financing: 0, opening: 0, noncash: 0 }
    periodLedger.forEach((line) => {
      closing[line.debit] += line.amount
      closing[line.credit] -= line.amount
      const cashDebit = line.debit === 'cash' || line.debit === 'restrictedCash'
      const cashCredit = line.credit === 'cash' || line.credit === 'restrictedCash'
      flows[line.flow] += (Number(cashDebit) - Number(cashCredit)) * line.amount
    })
    const assets =
      a.cash +
      a.restrictedCash +
      a.receivables +
      a.inventory +
      a.financialAssets +
      a.land +
      a.buildings +
      a.equipment +
      a.intangibles +
      a.depreciation
    const liabilities = -(
      a.debt +
      a.payables +
      a.wagesPayable +
      a.interestPayable +
      a.deferredRevenue +
      a.leases +
      a.taxPayable +
      a.grantLiability
    )
    const retainedEarnings = -(
      a.openingEarnings +
      a.sales +
      a.costOfSales +
      a.payroll +
      a.benefits +
      a.overhead +
      a.rent +
      a.research +
      a.advertising +
      a.depreciationExpense +
      a.otherIncome +
      a.otherExpense +
      a.tax +
      a.interest +
      a.dividends
    )
    const equity = -a.equity + retainedEarnings
    const revenue = -closing.sales
    const grossProfit = revenue - closing.costOfSales
    const expenses =
      closing.payroll +
      closing.benefits +
      closing.overhead +
      closing.rent +
      closing.research +
      closing.advertising +
      closing.depreciationExpense
    const operatingProfit = grossProfit - expenses
    const netProfit =
      operatingProfit - closing.otherIncome - closing.otherExpense - closing.interest - closing.tax
    if (assets !== liabilities + equity)
      throw new Error('재무상태표 차변과 대변이 일치하지 않습니다.')
    const cashFlow = flows.operating + flows.investing + flows.financing
    const yearStart = new Date(this.date + 'T00:00:00Z')
    yearStart.setUTCFullYear(yearStart.getUTCFullYear() - 1)
    const calendarBasis = this.game.annualRevenueBasis === 'calendar-year'
    const yearBoundary = calendarBasis
      ? WorldClock.afterMonths(this.date, -12)
      : yearStart.toISOString().slice(0, 10)
    // Anniversaries of a month-end can have different day numbers (February 28/29).
    // Keep the old basis only when checking an already-closed legacy snapshot.
    const closed = reports.filter((row) => row.turn > 0 && row.turn < period)
    const periodCount =
      this.game.scenario.timeUnit === 'month'
        ? 12
        : this.game.scenario.timeUnit === 'quarter'
          ? 4
          : undefined
    const priorYear =
      this.game.annualRevenueBasis && periodCount
        ? closed.slice(1 - periodCount)
        : closed.filter((row) => row.date > yearBoundary)
    const annualRevenue = priorYear.reduce((sum, row) => {
      if (calendarBasis && !periodCount && row.startDate < yearBoundary) {
        const daysWithinYear = Date.parse(row.date) - Date.parse(yearBoundary)
        const totalDays = Date.parse(row.date) - Date.parse(row.startDate)
        return sum + Math.round((row.metrics.revenue * daysWithinYear) / totalDays)
      }
      return sum + row.metrics.revenue
    }, revenue)
    const metrics: Metrics = {
      cash: a.cash,
      restrictedCash: a.restrictedCash,
      assets,
      liabilities,
      equity,
      revenue,
      annualRevenue,
      grossProfit,
      operatingProfit,
      netProfit,
      cashFlow,
      operatingCashFlow: flows.operating,
      investingCashFlow: flows.investing,
      financingCashFlow: flows.financing,
      valuation: Math.round(Math.max(0, equity * 0.65 + annualRevenue * 0.65)),
      employees: employees.filter((person) => person.status !== 'departed').length,
      receivables: a.receivables,
      payables: -(a.payables + a.wagesPayable + a.taxPayable + a.interestPayable),
      inventory: a.inventory,
      debt: -a.debt,
      expenses,
      tax: closing.tax,
      interest: closing.interest,
      depreciation: closing.depreciationExpense,
      retainedEarnings,
    }
    ;(Object.keys(metrics) as (keyof Metrics)[]).forEach((key) => {
      if (Object.is(metrics[key], -0)) metrics[key] = 0
    })
    return metrics
  }

  audit() {
    SupportPayments.audit(this.game)
    const balances = GeneralLedger.openingAccounts()
    const ids = new Set<string>()
    const periods = new Map<number, Transaction[]>()
    this.game.ledger.forEach((line) => {
      if (ids.has(line.id)) throw new Error('중복 거래가 발견되었습니다.')
      ids.add(line.id)
      if (line.debit === line.credit || !Number.isSafeInteger(line.amount) || line.amount <= 0)
        throw new Error('원장의 분개 금액과 계정을 확인해 주세요.')
      balances[line.debit] += line.amount
      balances[line.credit] -= line.amount
      const group = periods.get(line.turn)
      if (group) group.push(line)
      else periods.set(line.turn, [line])
      const period = this.game.reports[line.turn]
      if (
        line.turn > this.game.turn + 1 ||
        (line.flow === 'opening' && line.turn !== 0) ||
        (period
          ? line.date < period.startDate || line.date > period.date
          : line.date !== this.game.date)
      ) {
        throw new Error('원장의 거래 발생일과 귀속 기간이 유효하지 않습니다.')
      }
    })
    if (AccountSchema.options.some((key) => this.game.accounts[key] !== balances[key]))
      throw new Error('원장과 계정 잔액이 일치하지 않습니다.')
    const reports = this.game.reports
    if (
      reports.length !== this.game.turn + 1 ||
      reports[0]?.date !== this.game.scenario.startDate ||
      reports.at(-1)?.date !== this.game.date ||
      reports.some(
        (entry, i) =>
          entry.turn !== i ||
          entry.startDate !== (i === 0 ? entry.date : reports[i - 1].date) ||
          (i > 0 && entry.date <= entry.startDate),
      )
    )
      throw new Error('경영보고서의 결산 기간이 누락되었거나 순서가 일치하지 않습니다.')
    // Decisions made after a close are posted to the following period. Replay only the
    // lines known at each close so later financing cannot change an archived balance.
    const historical = GeneralLedger.openingAccounts()
    const derivedKeys = (Object.keys(this.game.metrics) as (keyof Metrics)[]).filter(
      (key) => key !== 'employees' && key !== 'valuation' && key !== 'annualRevenue',
    )
    reports.forEach((row) => {
      const lines = periods.get(row.turn) ?? []
      lines.forEach((line) => {
        historical[line.debit] += line.amount
        historical[line.credit] -= line.amount
      })
      const snapshot = {
        ...this.game,
        turn: row.turn,
        accounts: historical,
        date: row.date,
        ledger: lines,
        reports: [],
        employees: [],
      }
      const expected = new GeneralLedger(snapshot, row.turn, row.date).statements()
      if (
        derivedKeys.some((key) => expected[key] !== row.metrics[key]) ||
        row.metrics.valuation !==
          Math.round(Math.max(0, row.metrics.equity * 0.65 + row.metrics.annualRevenue * 0.65))
      )
        throw new Error(
          row.turn + '턴 보관 보고서의 재무 수치가 해당 기간 원장과 일치하지 않습니다.',
        )
    })
    const report = this.statements()
    if (
      (Object.keys(report) as (keyof Metrics)[]).some(
        (key) => report[key] !== this.game.metrics[key],
      )
    )
      throw new Error('재무 지표가 원장과 일치하지 않습니다.')
    if (
      this.game.shareholders.length &&
      Math.abs(this.game.shareholders.reduce((sum, p) => sum + p.share, 0) - 100) > 1e-7
    )
      throw new Error('주주 지분의 합계가 유효하지 않습니다.')
    return report
  }
}
