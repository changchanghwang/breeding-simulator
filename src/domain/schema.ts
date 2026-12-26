import { z } from 'zod'
import { TaxScheduleSchema } from './taxes'
import { OpeningContractSchema } from './opening-contracts'

const text = z.string().trim().max(800)
const short = z.string().trim().min(1).max(180)
const money = z.number().finite().min(0).max(1e15)
const whole = money.int()
const percent = z.number().min(0).max(100)
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(value + 'T00:00:00Z')
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
  }, '유효한 날짜를 입력해 주세요.')
const setting = z
  .record(z.string().trim().min(1).max(180), z.union([text, z.number().min(-1e15).max(1e15)]))
  .refine(
    (fields) => Object.keys(fields).length <= 64,
    '산업별 설정은 최대 64개까지 등록할 수 있습니다.',
  )
export const SupportScheduleSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    program: short,
    firstPayment: z.iso.date(),
    months: z.number().int().min(1).max(1200),
    monthlyAmount: whole.positive(),
    recipients: z
      .array(short)
      .min(1)
      .max(100)
      .refine(
        (names) => new Set(names).size === names.length,
        '한 지원 일정의 수령인이 중복되었습니다.',
      ),
    account: z.enum(['personal', 'business']),
    sourceAccount: z.enum(['personal', 'business']).optional(),
  })
  .strict()
export const SupportSchedulesSchema = z
  .array(SupportScheduleSchema)
  .max(100)
  .refine(
    (rows) => new Set(rows.map((row) => row.id)).size === rows.length,
    '지원 일정 식별자가 중복되었습니다.',
  )
export type SupportSchedule = z.infer<typeof SupportScheduleSchema>
export const SupportReceiptSchema = z
  .object({
    id: z.string().max(150),
    scheduleId: SupportScheduleSchema.shape.id,
    date: z.iso.date(),
    turn: z.number().int().nonnegative(),
    recipient: short,
    account: z.enum(['personal', 'business']),
    amount: whole.positive(),
  })
  .strict()
export type SupportReceipt = z.infer<typeof SupportReceiptSchema>

export const SourceSchema = z.object({
  title: short,
  source: text,
  date,
  confidence: percent,
  estimated: z.boolean(),
  field: z.enum(['growthRate', 'inflation', 'baseInterestRate', 'exchangeRate']).optional(),
  origin: z.literal('official-baseline').optional(),
  period: short.optional(),
  comparison: short.optional(),
  publishedAt: date.optional(),
  status: short.optional(),
  currencyPair: short.optional(),
  value: z.number().finite().optional(),
  dataset: text.optional(),
  retrievedAt: date.optional(),
  countryCode: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
})
export const StaffSchema = z.object({
  name: short,
  role: short.default('운영 담당'),
  annualSalary: money.optional(),
  expertise: text.default('운영'),
  age: z.number().int().min(16).max(100).default(34),
  education: text.default('직무 교육 이수'),
  experience: text.default('실무 경험'),
  goal: text.default('전문성 성장'),
  personality: text.default('협력형'),
})

export const AnimalProfileSchema = z.object({
  id: short,
  name: short,
  breed: short,
  sex: z.enum(['female', 'male', 'unknown']),
  birthDate: date,
  health: percent,
  lineage: text.default('미상'),
  sireId: short.optional(),
  damId: short.optional(),
  facility: short.default('기본 사육동'),
  eligibleFrom: date.optional(),
})
export type AnimalProfile = z.infer<typeof AnimalProfileSchema>
export const OperatingPlanSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,70}$/),
  kind: z.enum(['facility', 'completion', 'hatch', 'intake']),
  title: short,
  detail: text.min(1),
  owner: short.optional(),
  parcel: short.optional(),
  period: short.optional(),
  month: z.number().int().min(1).max(12).optional(),
  endMonth: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(1).max(9999).optional(),
  quantity: z.number().int().min(0).max(100000).optional(),
  unit: short.optional(),
  species: short.optional(),
  budget: whole.optional(),
  paid: whole.optional(),
  origin: short.optional(),
  varieties: z.record(short, z.number().int().min(1).max(100000)).optional(),
})
export type OperatingPlan = z.infer<typeof OperatingPlanSchema>
export const ScenarioSchema = z.object({
  initialAnimals: z.array(AnimalProfileSchema).max(5000).default([]),
  performanceReviews: z.boolean().default(true),
  peerFeedback: z.boolean().default(true),
  companyName: short,
  companyBackground: z.string().trim().max(3000).optional(),
  businessOperators: z.array(short).max(100).optional(),
  openingAmounts: z.object({
    capital: whole.optional(), spent: whole.optional(), remainingCapital: whole.optional(), cash: whole.optional(),
    debtScope: z.literal('combined').optional(),
    debt: whole.optional(), landPurchasePrice: whole.optional(), constructionBudget: whole.optional(), constructionPaid: whole.optional(),
  }).optional(),
  operatorBalances: z.record(short, z.object({ capital: whole.optional(), cash: whole.optional(), debt: whole.optional(), land: whole.optional() })).optional(),
  operatorProfiles: z.record(short, text).optional(),
  operatingPlans: z.array(OperatingPlanSchema).max(100).refine(
    (plans) => new Set(plans.map((plan) => plan.id)).size === plans.length,
    '운영 계획 식별자가 중복됩니다.',
  ).optional(),
  industry: short,
  role: short.default('창업자'),
  businessModel: text.default('직접 판매'),
  country: short.default('대한민국'),
  region: text.default('서울'),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .default('KRW'),
  startDate: date.default('2026-01-01'),
  foundedDate: date.optional(),
  legalForm: text.default('주식회사'),
  founder: text.default('대표'),
  cofounders: text.default(''),
  ownership: text.default('창업자 100%'),
  marketPosition: text.default('신규 진입'),
  economicClimate: text.default('보통'),
  regulation: text.default('보통'),
  culture: text.default('협력'),
  managementStyle: text.default('직접 관리'),
  hiringMarket: text.default('보통'),
  authority: text.default('대표 승인'),
  intervention: text.default('모든 의사결정'),
  reportDetail: text.default('표준'),
  difficulty: text.default('표준'),
  realism: text.default('표준'),
  cash: whole.default(300000000),
  capital: whole.default(300000000),
  debt: whole.default(0),
  financialAssets: whole.default(0),
  land: whole.default(0),
  buildings: whole.default(0),
  equipment: whole.default(20000000),
  intangibles: whole.default(0),
  inventory: whole.default(0),
  customers: whole.default(100),
  employees: z.number().int().min(0).max(3000).default(5),
  monthlyRevenue: whole.default(45000000),
  fixedCosts: whole.default(2500000),
  variableCostRate: percent.default(32),
  annualSalary: whole.default(36000000),
  rent: whole.default(1500000),
  grant: whole.default(0),
  supportSchedules: SupportSchedulesSchema.optional(),
  workingCapital: whole.default(0),
  initialInvestment: whole.default(0),
  interestRate: percent.default(5),
  loanName: short.optional(),
  loanRateType: z.enum(['fixed', 'variable']).optional(),
  loanTermBasis: z.enum(['afterGrace', 'includingGrace']).optional(),
  baseInterestRate: percent.optional(),
  graceMonths: z.number().int().min(0).max(600).default(6),
  repaymentMonths: z.number().int().min(1).max(1200).default(60),
  repaymentMethod: z.enum(['equalPrincipal', 'annuity', 'bullet', 'undecided']).default('equalPrincipal'),
  repaymentInterval: z.number().int().min(1).max(60).default(1),
  inflation: z.number().min(-20).max(150).default(2.1),
  growthRate: z.number().min(-40).max(80).default(2),
  industryGrowth: z.number().min(-50).max(100).default(4),
  competition: percent.default(52),
  marketMaturity: percent.default(55),
  taxRate: percent.default(18),
  taxRules: TaxScheduleSchema.default([]),
  uncertainty: percent.default(35),
  eventFrequency: percent.default(45),
  priceLevel: z.number().min(0.01).max(1000000).default(100),
  exchangeRate: z.number().min(0.000001).max(1000000).default(1350),
  timeUnit: z.enum(['day', 'week', 'month', 'quarter']).default('month'),
  autoDifficulty: z.boolean().default(false),
  goals: z.array(short).max(30).default(['안정적인 현금흐름']),
  industrySettings: setting.default({}),
  initialContracts: z.array(short).max(100).default([]),
  openingContracts: z.array(OpeningContractSchema).max(100).default([]),
  technologies: z.array(short).max(100).default([]),
  staff: z.array(StaffSchema).max(3000).default([]),
  sources: z.array(SourceSchema).max(100).default([]),
})
export type Scenario = z.infer<typeof ScenarioSchema>
export const IntentSchema = z
  .object({
    id: short,
    kind: z.enum([
      'price',
      'hire',
      'project',
      'contract',
      'policy',
      'loan',
      'equity',
      'dividend',
      'restructure',
      'research',
      'expansion',
      'asset',
      'information',
      'hold',
      'investment',
      'acquisition',
      'delegate',
      'contractChange',
      'planReview',
    ]),
    title: short,
    reviewAction: z.enum(['confirm', 'defer']).optional(),
    reviewQuantity: z.number().int().min(0).max(100000).optional(),
    reviewMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
    industrySettings: setting.optional(),
    ownerId: short.optional(),
    prerequisiteId: short.nullable().optional(),
    completionCriteria: text.min(1).optional(),
    amount: whole.optional(),
    targetId: short.optional(),
    duration: z.number().int().min(1).max(600).optional(),
    value: z.number().finite().min(-100).max(1e6).optional(),
    policy: z.enum(['quality', 'welfare', 'risk', 'marketing', 'efficiency']).optional(),
  })
  .strict()
export type Intent = z.infer<typeof IntentSchema>
export const EventProposalSchema = z
  .object({
    title: short,
    description: text.min(1),
    category: z.enum([
      'market',
      'people',
      'supply',
      'opportunity',
      'regulation',
      'finance',
      'research',
    ]),
    severity: z.enum(['info', 'warning', 'critical']),
    duration: z.number().int().min(1).max(24),
  })
  .strict()
export type EventProposal = z.infer<typeof EventProposalSchema>
export const ActorActionSchema = z
  .object({
    actorId: short,
    kind: z.enum([
      'priceCompetition',
      'researchInvestment',
      'retention',
      'payNegotiation',
      'processImprovement',
    ]),
    reason: text.min(1),
  })
  .strict()
export type ActorAction = z.infer<typeof ActorActionSchema>
export interface TurnInput {
  actorAction?: ActorAction
  requestId?: string
  event?: EventProposal
  report?: string
}
export const AccountSchema = z.enum([
  'cash',
  'restrictedCash',
  'receivables',
  'inventory',
  'financialAssets',
  'land',
  'buildings',
  'equipment',
  'intangibles',
  'depreciation',
  'debt',
  'payables',
  'wagesPayable',
  'interestPayable',
  'deferredRevenue',
  'leases',
  'taxPayable',
  'grantLiability',
  'equity',
  'openingEarnings',
  'dividends',
  'sales',
  'costOfSales',
  'payroll',
  'benefits',
  'overhead',
  'rent',
  'research',
  'advertising',
  'depreciationExpense',
  'interest',
  'tax',
  'otherIncome',
  'otherExpense',
])
export type Account = z.infer<typeof AccountSchema>
export const TransactionSchema = z.object({
  id: short,
  turn: whole,
  date,
  description: short,
  debit: AccountSchema,
  credit: AccountSchema,
  amount: whole.positive(),
  reference: text,
  flow: z.enum(['operating', 'investing', 'financing', 'opening', 'noncash']),
})
export type Transaction = z.infer<typeof TransactionSchema>
export const EmployeeSchema = StaffSchema.extend({
  annualSalary: money,
  birthDate: date.optional(),
  age: z.number().int().min(16).max(150),
  id: short,
  hired: date,
  skill: percent,
  satisfaction: percent,
  trust: percent,
  performance: percent,
  stockOptions: percent,
  relationships: z.array(short),
  status: z.enum(['active', 'leave', 'departed']),
  managerId: z.string().nullable(),
  divisionId: short,
})
export const CompetitorSchema = z.object({
  id: short,
  name: short,
  cash: money,
  share: percent,
  brand: percent,
  technology: percent,
  priceIndex: z.number().positive(),
  strategy: text,
  personality: text,
  financing: percent,
  status: z.enum(['active', 'acquired', 'failed']),
  business: text,
})
export const ProjectSchema = z.object({
  id: short,
  name: short,
  kind: IntentSchema.shape.kind,
  ownerId: short,
  prerequisiteId: short.nullable().optional(),
  plannedHires: z.number().int().min(1).max(3000).optional(),
  requiresApproval: z.boolean().default(false),
  reviewStatus: z.enum(['pending', 'accepted']).optional(),
  budget: whole,
  spent: whole,
  progress: percent,
  start: date,
  targetDate: date,
  duration: z.number().positive(),
  risk: percent,
  forecast: money.optional(),
  requirement: text,
  completion: text,
  status: z.enum(['active', 'completed', 'failed', 'delayed']),
  divisionId: short,
})
export const ContractSchema = z.object({
  id: short,
  name: short,
  kind: z.enum(['customer', 'supplier', 'loan', 'lease']),
  schedule: z.object({ date, amount: whole }).optional(),
  start: date,
  end: date,
  amount: whole,
  remaining: whole,
  rate: percent,
  rateType: z.enum(['fixed', 'variable']).optional(),
  benchmarkAtSigning: percent.optional(),
  interestRemainder: z.number().min(-0.51).max(0.51).optional(),
  grace: z.number().nonnegative(),
  months: z.number().positive(),
  elapsed: z.number().nonnegative(),
  lastPaid: z.number().nonnegative(),
  method: z.enum(['equalPrincipal', 'annuity', 'bullet']),
  interval: z.number().positive(),
  status: z.enum(['active', 'completed', 'defaulted']),
  counterparty: short,
})
export const DivisionSchema = z.object({
  id: short,
  name: short,
  industry: short,
  industrySettings: setting.default({}),
  revenue: whole,
  directCost: whole,
  payroll: whole,
  overhead: whole,
  profit: z.number(),
  capacity: z.number().nonnegative(),
  share: percent,
  risk: percent,
  headcount: whole,
  metrics: z.record(z.string(), z.number().finite()),
})
export const MetricSchema = z.object({
  cash: z.number(),
  restrictedCash: z.number(),
  assets: z.number(),
  liabilities: z.number(),
  equity: z.number(),
  revenue: z.number(),
  annualRevenue: z.number(),
  grossProfit: z.number(),
  operatingProfit: z.number(),
  netProfit: z.number(),
  cashFlow: z.number(),
  operatingCashFlow: z.number(),
  investingCashFlow: z.number(),
  financingCashFlow: z.number(),
  valuation: z.number(),
  employees: whole,
  receivables: z.number(),
  payables: z.number(),
  inventory: z.number(),
  debt: z.number(),
  expenses: z.number(),
  tax: z.number(),
  interest: z.number(),
  depreciation: z.number(),
  retainedEarnings: z.number(),
})
export type Metrics = z.infer<typeof MetricSchema>
export const EconomySchema = z.object({
  growth: z.number(),
  inflation: z.number(),
  interest: z.number(),
  exchangeRate: z.number(),
  unemployment: z.number(),
  wageGrowth: z.number(),
  confidence: percent,
  energy: z.number(),
  materials: z.number(),
  demand: z.number(),
  supply: z.number(),
  marketSize: z.number(),
  marketGrowth: z.number(),
  seasonality: z.number(),
  substitution: percent,
  entryBarrier: percent,
})
export const DecisionSchema = IntentSchema.extend({
  turn: whole,
  date,
  background: text,
  outcome: text,
  actorId: text,
  eventId: short.optional(),
})
export const EventSchema = EventProposalSchema.extend({
  operatingPlanId: short.optional(),
  id: short,
  turn: whole,
  date,
  origin: z.enum(['engine', 'ai']),
  scope: text.default('기업 운영'),
  probability: z.number().min(0).max(1).optional(),
  probabilityBasis: text.optional(),
  exposure: text.optional(),
  cause: text,
  actorId: text,
  resolved: z.boolean(),
  response: text,
  options: z.array(IntentSchema).max(6),
})
export type GameEvent = z.infer<typeof EventSchema>
export const ReportSchema = z.object({
  id: short,
  turn: whole,
  date,
  startDate: date,
  headline: text,
  summary: text,
  metrics: MetricSchema,
  drivers: z.array(text),
  risks: z.array(text),
  events: z.array(short),
})
export const GameStateSchema = z.object({
  version: z.literal(1),
  annualRevenueBasis: z.enum(['closed-periods', 'calendar-year']).optional(),
  operatingReviews: z.record(short, z.object({
    status: z.enum(['confirmed', 'deferred']),
    date,
    quantity: z.number().int().min(0).max(100000).optional(),
    nextMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  })).optional(),
  supportReceipts: z.array(SupportReceiptSchema).optional(),
  accrualRemainders: z.record(z.string(), z.number().min(-0.5).max(0.5)).optional(),
  id: short,
  scenario: ScenarioSchema,
  turn: whole,
  date,
  seed: z.number().int(),
  randomState: z.number().int(),
  status: z.enum(['operating', 'distressed', 'bankrupt', 'restructuring']),
  distressMonths: z.number().nonnegative(),
  lastRestructuredOn: date.optional(),
  founderShare: percent,
  priceIndex: z.number().positive(),
  brand: percent,
  quality: percent,
  capacity: z.number().nonnegative(),
  monthlyBase: z.number().nonnegative(),
  customerBase: z.number().nonnegative(),
  economy: EconomySchema,
  facilities: z
    .array(
      z.object({
        id: short,
        name: short,
        divisionId: short,
        capacity: z.number().int().min(1).max(100000),
        condition: percent,
      }),
    )
    .default([]),
  animals: z
    .array(
      AnimalProfileSchema.extend({
        facilityId: short,
        divisionId: short,
        availableOn: date,
        bornTurn: whole,
        notes: z.array(z.object({ date, description: text })),
        status: z.enum(['juvenile', 'adult']),
      }),
    )
    .default([]),
  feedback: z
    .array(
      z.object({
        id: short,
        date,
        turn: whole,
        employeeId: short,
        authorId: short,
        assessment: percent,
        comment: text,
        kind: z.enum(['manager', 'peer']),
      }),
    )
    .default([]),
  shareholders: z
    .array(
      z.object({
        id: short,
        name: text.min(1),
        share: percent,
        paidIn: money,
        dividends: money,
        privateProceeds: money,
      }),
    )
    .default([]),
  accounts: z.record(AccountSchema, z.number().finite()),
  metrics: MetricSchema,
  ledger: z.array(TransactionSchema),
  employees: z.array(EmployeeSchema),
  competitors: z.array(CompetitorSchema),
  divisions: z.array(DivisionSchema),
  projects: z.array(ProjectSchema),
  contracts: z.array(ContractSchema),
  policies: z.array(
    z.object({
      id: short,
      title: short,
      kind: IntentSchema.shape.policy.unwrap(),
      turn: whole,
      intensity: percent,
      monthlyBudget: whole.optional(),
    }),
  ),
  events: z.array(EventSchema),
  decisions: z.array(DecisionSchema),
  reports: z.array(ReportSchema),
  requests: z.array(short),
})
export type GameState = z.infer<typeof GameStateSchema>
