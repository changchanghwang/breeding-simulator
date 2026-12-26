import { useEffect, useRef, useState, lazy, Suspense } from 'react'
import {
  ArrowRight,
  Bell,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Cpu,
  Database,
  FastForward,
  FolderOpen,
  GitBranch,
  Globe2,
  LayoutDashboard,
  Menu,
  Moon,
  Pause,
  Play,
  Plus,
  Sun,
  X,
} from 'lucide-react'
import { GameEngine, type GameState, type Scenario } from './domain'
import { GameSaves, type SaveSlot } from './storage'
import { DesktopAI } from './storage/desktop'
import { gameMaster } from './ai'
import { ExampleWorld } from './session'
import { navigation, periodLabels, statusLabels, type Page } from './ui/navigation'
import { Dashboard } from './ui/Dashboard'
import { Decisions, type Approval } from './ui/Decisions'
import { Finance, Operations } from './ui/Operations'
import { Dialog, HistoricalSnapshot, Records, SaveManager } from './ui/Archive'

const ScenarioWizard = lazy(async () => ({
  default: (await import('./scenario/ScenarioWizard')).ScenarioWizard,
}))
const ProviderSettings = lazy(async () => ({
  default: (await import('./ai/ProviderSettings')).ProviderSettings,
}))

const descriptions: Record<Page, string> = {
  dashboard: '기업의 재무 성과와 주요 경영 안건을 확인하세요.',
  reports: '결산 시점의 실적과 변동 요인을 살펴보세요.',
  decisions: '안건을 검토하고 다음 경영 방침을 결정하세요.',
  finance: '거래 원장과 재무제표에서 자금의 흐름을 추적하세요.',
  divisions: '사업부별 수익성과 운영 지표를 확인하세요.',
  people: '직원의 역량과 목표를 살펴보고 조직 운영을 결정하세요.',
  market: '시장 환경과 경쟁사의 움직임을 비교하세요.',
  research: '연구 과제의 진행 상황과 기술 자산을 확인하세요.',
  projects: '담당자, 예산, 일정과 실행 위험을 관리하세요.',
  assets: '기업이 보유한 자산과 설비 투자를 관리하세요.',
  contracts: '계약 상대방과 지급 조건, 남은 의무를 확인하세요.',
  documents: '시나리오 자료와 경영보고서를 열람하세요.',
  history: '과거 사건과 결정을 살펴보고 새로운 경로로 분기하세요.',
  settings: '화면, 게임 마스터와 저장된 세계를 관리하세요.',
}
const pageNames = navigation
  .flatMap((group) => [...group.items])
  .reduce((names, item) => ({ ...names, [item.id]: item.label }), {} as Record<Page, string>)

export default function App() {
  const [example] = useState(() => new ExampleWorld()),
    [state, setState] = useState<GameState>(() => example.frames.at(-1)!),
    [slot, setSlot] = useState<SaveSlot | null>(null)
  const [page, setPage] = useState<Page>('dashboard'),
    [modal, setModal] = useState<null | 'saves' | 'new' | 'new-from-background' | 'ai' | 'auto' | 'branch' | 'inspect'>(null),
    [menu, setMenu] = useState(false)
  const [theme, setTheme] = useState(() => {
      try {
        return localStorage.getItem('strata.theme') === 'light' ? 'light' : 'dark'
      } catch {
        return 'dark'
      }
    }),
    [busy, setBusy] = useState(true),
    [auto, setAuto] = useState(false),
    [notice, setNotice] = useState(''),
    [error, setError] = useState(''),
    [saveProblem, setSaveProblem] = useState(false),
    [branchTurn, setBranchTurn] = useState(0),
    [branchName, setBranchName] = useState(''),
    [past, setPast] = useState<GameState | null>(null)
  const lock = useRef(true),
    main = useRef<HTMLElement>(null),
    jump = useRef<HTMLButtonElement>(null)
  const activeSlot = useRef<SaveSlot | null>(null)
  const current = useRef(state)
  current.current = state
  const nextTurn = useRef<() => Promise<void>>(async () => {})
  const [baseMenu, setBaseMenu] = useState(false)
  const unread = state.events.filter((e) => !e.resolved).length
  const desktop = DesktopAI.available()
  const [navigationTarget, setNavigationTarget] = useState<string>()
  const [branchFromSnapshot, setBranchFromSnapshot] = useState(false)
  const [decisionTab, setDecisionTab] = useState('결재 대기')
  const menuButton = useRef<HTMLButtonElement>(null)
  const dialogOpener = useRef<HTMLElement | null>(null)
  const changeSlot = (saved: SaveSlot) => {
    activeSlot.current = saved
    setSlot(saved)
    setSaveProblem(false)
  }
  const navigate = (next: Page, targetId?: string) => {
    setNavigationTarget(targetId)
    if (next === 'decisions') setDecisionTab('결재 대기')
    setPage(next)
    if (next !== 'dashboard') setAuto(false)
    setMenu(false)
    setBaseMenu(false)
    main.current?.scrollTo({ top: 0 })
    window.scrollTo(0, 0)
    if (!targetId) {
      const previousFocus = document.activeElement
      requestAnimationFrame(() => {
        if (document.activeElement === previousFocus || document.activeElement === document.body)
          main.current?.querySelector('h1')?.focus({ preventScroll: true })
      })
    }
  }
  useEffect(() => {
    if (!menu) return
    const drawer = document.getElementById('workspace-navigation')
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    drawer?.querySelector<HTMLButtonElement>('.nav-item.active')?.focus()
    const compact = window.matchMedia('(max-width: 790px)')
    const resized = () => {
      if (!compact.matches) setMenu(false)
    }
    const drawerKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenu(false)
        requestAnimationFrame(() => menuButton.current?.focus())
      }
      if (event.key === 'Tab' && drawer) {
        const buttons = Array.from(drawer.querySelectorAll<HTMLButtonElement>('button:enabled')).filter(
          (button) => button.getClientRects().length,
        )
        const first = buttons[0],
          last = buttons.at(-1)
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first?.focus()
        }
      }
    }
    compact.addEventListener('change', resized)
    document.addEventListener('keydown', drawerKey)
    return () => {
      document.body.style.overflow = previousOverflow
      compact.removeEventListener('change', resized)
      document.removeEventListener('keydown', drawerKey)
    }
  }, [menu])
  useEffect(() => {
    if (modal || !dialogOpener.current) return
    const opener = dialogOpener.current
    dialogOpener.current = null
    if (opener.isConnected && opener.getClientRects().length && document.activeElement === document.body)
      opener.focus({ preventScroll: true })
  }, [modal])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'dark' ? '#131419' : '#faf9fc')
    try {
      localStorage.setItem('strata.theme', theme)
    } catch {
      // Preferences are optional when the browser blocks localStorage.
    }
  }, [theme])
  useEffect(() => {
    document.title = pageNames[page] + ' · ' + state.scenario.companyName + ' · STRATA'
  }, [page, state.scenario.companyName])
  useEffect(() => {
    if (error && !modal)
      main.current?.querySelector('.error-banner')?.scrollIntoView({ block: 'nearest' })
  }, [error, modal])
  const slotId = slot?.id
  useEffect(() => {
    if (!slotId) return
    try {
      localStorage.setItem('strata.last', slotId)
    } catch {
      // The game itself has already been saved in SQLite or IndexedDB.
    }
  }, [slotId])
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const list = await GameSaves.list()
        let lastId: string | null = null
        try {
          lastId = localStorage.getItem('strata.last')
        } catch {
          // Opening the most recently updated save also works without preferences.
        }
        const save = list.find((s) => s.id === lastId) || list[0]
        if (save) {
          const loaded = await GameSaves.open(save.id)
          if (alive) {
            changeSlot(loaded.slot)
            setState(loaded.state)
          }
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (alive) {
          lock.current = false
          setBusy(false)
        }
      }
    })()
    return () => {
      alive = false
    }
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 5500)
    return () => window.clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    if (!auto || busy || modal) return
    const timer = window.setTimeout(() => void nextTurn.current(), 1100)
    return () => window.clearTimeout(timer)
  }, [auto, busy, modal, state.turn])
  useEffect(() => {
    if (!baseMenu) return
    const close = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('.turn-control')) setBaseMenu(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBaseMenu(false)
        jump.current?.focus()
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [baseMenu])
  const work = async (action: () => Promise<void>) => {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await action()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setAuto(false)
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const ensureSave = async () => {
    if (activeSlot.current) return activeSlot.current
    const saved = await example.save()
    changeSlot(saved)
    return saved
  }
  const commit = async (next: GameState) => {
    try {
      const save = await ensureSave()
      const updated = await GameSaves.commit(save.id, next, save.revision)
      changeSlot(updated)
      setState(next)
    } catch (error) {
      setSaveProblem(true)
      throw error
    }
  }
  const advance = async () => {
    setBaseMenu(false)
    await work(async () => {
      const previous = current.current,
        proposal = await gameMaster.proposeTurn(previous)
      const next = GameEngine.advance(previous, {
        event: proposal.event,
        actorAction: proposal.actorAction,
        requestId: 'close-' + previous.id + '-' + (previous.turn + 1),
      })
      const analysis = await gameMaster.report(next)
      next.reports.at(-1)!.summary = analysis.value
      await commit(next)
      const needsReview =
        next.events.some((e) => !e.resolved && e.severity === 'critical') ||
        next.events.some((e) => !e.resolved && e.turn === next.turn && e.severity === 'warning') ||
        next.status !== 'operating'
      if (needsReview) setAuto(false)
      setNotice(
        [
          proposal.notice || analysis.notice,
          needsReview ? '확인이 필요한 안건이 있습니다.' : '',
          '턴 ' + next.turn + ' 결산을 저장했습니다.',
        ]
          .filter(Boolean)
          .join(' '),
      )
    })
  }
  nextTurn.current = advance
  const approve = async (batch: Approval[]) =>
    work(async () => {
      if (!batch.length) return
      const before = current.current
      const next = batch.reduce(
        (s, a) =>
          a.eventId ? GameEngine.resolve(s, a.eventId, a.intent) : GameEngine.decide(s, a.intent),
        before,
      )
      await commit(next)
      const applied = next.decisions.slice(before.decisions.length)
      setNotice(
        !applied.length
          ? '이미 처리된 결정입니다.'
          : applied.length === 1
            ? applied[0].outcome
            : applied.length + '건의 결재를 완료했습니다.',
      )
    })
  const openSave = async (save: SaveSlot) => {
    const loaded = await GameSaves.open(save.id)
    setAuto(false)
    changeSlot(loaded.slot)
    setState(loaded.state)
    setError('')
    setModal(null)
    navigate('dashboard')
    setNotice('저장된 세계를 불러왔습니다.')
  }
  const create = async (scenario: Scenario) => {
    if (lock.current) throw new Error('현재 작업을 마친 뒤 다시 시도해 주세요.')
    lock.current = true
    setBusy(true)
    try {
      const next = GameEngine.create(scenario)
      const ownerSuffix = scenario.businessOperators ? ' · ' + scenario.founder.slice(0, 90) : ''
      const name = scenario.companyName.slice(0, 180 - ownerSuffix.length) + ownerSuffix
      const saved = await GameSaves.create(next, name)
      changeSlot(saved)
      setState(next)
      setError('')
      setAuto(false)
      setModal(null)
      navigate('dashboard')
      setNotice('새로운 세계가 시작되었습니다.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const show = (which: typeof modal) => {
    if (!modal)
      dialogOpener.current = menu
        ? menuButton.current
        : baseMenu
          ? jump.current
          : document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null
    setAuto(false)
    setBaseMenu(false)
    setMenu(false)
    setModal(which)
  }
  const branch = async (id: string, turn: number, name: string) => {
    const created = await GameSaves.branch(id, turn, name)
    await openSave(created)
    setNotice('턴 ' + turn + '에서 분기한 세계를 열었습니다.')
  }
  const branchDialog = (turn: number) => {
    setBranchFromSnapshot(modal === 'inspect')
    setError('')
    setBranchTurn(turn)
    const suffix = ' · 턴 ' + turn + ' 분기'
    setBranchName((slot?.name || state.scenario.companyName).slice(0, 120 - suffix.length) + suffix)
    show('branch')
  }
  const inspect = async (turn: number) => {
    await work(async () => {
      const snapshot = slot ? await GameSaves.load(slot.id, turn) : example.frames[turn]
      if (!snapshot) throw new Error('해당 시점을 찾을 수 없습니다.')
      setPast(snapshot)
      show('inspect')
    })
  }
  return (
    <div className="app-layout">
      {menu && (
        <button
          className="sidebar-shade"
          tabIndex={-1}
          aria-hidden="true"
          onClick={() => {
            setMenu(false)
            requestAnimationFrame(() => menuButton.current?.focus())
          }}
        />
      )}
      <aside
        id="workspace-navigation"
        className={'sidebar' + (menu ? ' visible' : '')}
        role={menu ? 'dialog' : undefined}
        aria-modal={menu || undefined}
        aria-label="주메뉴"
      >
        <div className="sidebar-heading">
          <button className="brand" onClick={() => navigate('dashboard')} aria-label="STRATA 대시보드">
            <img src="/strata.svg" alt="" />
            <span>STRATA</span>
          </button>
          {menu && (
            <button
              className="icon-plain drawer-close"
              aria-label="메뉴 닫기"
              onClick={() => {
                setMenu(false)
                requestAnimationFrame(() => menuButton.current?.focus())
              }}
            >
              <X size={18} />
            </button>
          )}
        </div>
        <button
          className="workspace-switch"
          title={(slot?.name || state.scenario.companyName) + ' · 저장된 세계 열기'}
          onClick={() => show('saves')}
          disabled={busy}
        >
          <span className="company-icon">
            <Building2 size={18} />
          </span>
          <span>
            <b>{state.scenario.companyName}</b>
            <small>
              {slot
                ? slot.name === state.scenario.companyName
                  ? '내 워크스페이스'
                  : slot.name
                : '세계 미리보기'}
            </small>
          </span>
          <ChevronDown size={13} />
        </button>
        <nav>
          {navigation.map((group) => (
            <div className="nav-group" key={group.label}>
              <div className="nav-label">{group.label}</div>
              {group.items
                .filter(
                  (item) =>
                    item.id !== 'research' ||
                    state.projects.some((p) => p.kind === 'research') ||
                    state.scenario.technologies.length ||
                    /연구|제조|소프트|R&D|기술/i.test(state.scenario.industry),
                )
                .map((item) => (
                  <button
                    key={item.id}
                    onClick={() => navigate(item.id)}
                    className={'nav-item' + (item.id === page ? ' active' : '')}
                    aria-current={item.id === page ? 'page' : undefined}
                  >
                    <item.icon size={16} />
                    <span>{item.label}</span>
                    {item.id === 'decisions' && unread > 0 && <b>{unread}</b>}
                  </button>
                ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="new-world" onClick={() => show('new')} disabled={busy}>
            <Plus size={16} />새 시나리오
          </button>
          <div className="engine-status">
            <i className="dot mint" />
            엔진 온라인 <span>v1.0</span>
          </div>
        </div>
      </aside>
      <div className="workspace" inert={menu}>
        <header className="topbar">
          <div className="crumb">
            <button
              className="icon-btn mobile-menu"
              ref={menuButton}
              aria-label="메뉴 열기"
              aria-controls="workspace-navigation"
              aria-expanded={menu}
              onClick={() => {
                setAuto(false)
                setBaseMenu(false)
                setMenu(true)
              }}
            >
              <Menu size={17} />
            </button>
            <LayoutDashboard size={15} />
            <span>워크스페이스</span>
            <ChevronRight size={12} />
            <b>{pageNames[page]}</b>
          </div>
          <div className="topbar-actions">
            <span className="save-state">
              <span className={'dot ' + (busy || saveProblem ? 'apricot' : 'mint')} />
              {busy ? '처리 중' : saveProblem ? '저장 확인 필요' : slot ? '자동 저장됨' : '미리보기'}
            </span>
            <i />
            <button
              className="icon-plain"
              onClick={() => show('saves')}
              disabled={busy}
              aria-label="저장된 세계"
              title="저장된 세계"
            >
              <FolderOpen size={17} />
            </button>
            <button
              className="icon-plain"
              aria-label={theme === 'dark' ? '라이트 모드' : '다크 모드'}
              title="화면 모드 전환"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <button
              className="icon-plain bell"
              aria-label={'안건 알림 ' + unread + '건'}
              title="안건 알림"
              onClick={() => navigate('decisions')}
            >
              <Bell size={17} />
              {unread > 0 && <b />}
            </button>
          </div>
        </header>
        <main className="main" ref={main}>
          <div className="main-inner">
            <div className="page-heading">
              <div>
                <h1 tabIndex={-1}>{pageNames[page]}</h1>
                <p>{descriptions[page]}</p>
                <small className="mobile-turn">
                  {state.date} · TURN {state.turn}
                </small>
              </div>
              <div className="turn-controls">
                <span className="turn-badge">
                  <CalendarDays size={14} />
                  {state.date.replaceAll('-', '.')}
                  <i />
                  TURN {String(state.turn).padStart(2, '0')}
                </span>
                <div
                  className="turn-control"
                  onBlur={(event) => {
                    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
                      setBaseMenu(false)
                  }}
                >
                  <button
                    className="primary advance"
                    disabled={(busy && !auto) || state.status === 'bankrupt'}
                    title={
                      state.status === 'bankrupt'
                        ? '회생안을 승인하면 턴 진행을 재개할 수 있습니다.'
                        : undefined
                    }
                    onClick={auto ? () => setAuto(false) : advance}
                  >
                    {auto ? (
                      <Pause size={14} fill="currentColor" />
                    ) : (
                      <Play size={13} fill="currentColor" />
                    )}
                    {auto ? '자동 진행 중지' : busy ? '처리 중' : '다음 턴'}
                  </button>
                  <button
                    className="turn-chevron"
                    ref={jump}
                    aria-label="턴 진행 옵션"
                    aria-expanded={baseMenu}
                    aria-controls={baseMenu ? 'turn-options' : undefined}
                    onClick={() => {
                      setAuto(false)
                      setBaseMenu(!baseMenu)
                    }}
                    disabled={busy}
                  >
                    <ChevronDown size={14} />
                  </button>
                  {baseMenu && (
                    <div className="turn-popover" id="turn-options">
                      <button onClick={() => show('auto')}>
                        <FastForward size={15} />
                        자동 진행
                      </button>
                      <button onClick={() => show('saves')}>
                        <FolderOpen size={15} />
                        저장된 세계
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
            {error && (
              <div className="error-banner" role="alert">
                <span>{error}</span>
                {saveProblem && slot && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => void work(() => openSave(slot))}
                  >
                    최신 저장 불러오기
                  </button>
                )}
                <button className="icon-plain" aria-label="오류 닫기" onClick={() => setError('')}>
                  <X size={15} />
                </button>
              </div>
            )}
            {(state.status === 'distressed' || state.status === 'bankrupt') && (
              <div className="risk-strip">
                <div>
                  <b>{statusLabels[state.status]}</b>
                  <p>만기 채무와 가용현금을 확인하고 재무 메뉴에서 구조조정안을 검토할 수 있습니다.</p>
                </div>
                {page !== 'finance' && (
                  <button className="secondary" onClick={() => navigate('finance')}>
                    {state.status === 'bankrupt' ? '회생안 작성' : '재무 확인'} <ArrowRight size={13} />
                  </button>
                )}
              </div>
            )}
            {page === 'dashboard' ? (
              <Dashboard
                key={state.id}
                state={state}
                preview={!slot}
                navigate={navigate}
                onNew={() => show('new')}
                busy={busy}
              />
            ) : page === 'decisions' ? (
              <Decisions
                key={state.id}
                state={state}
                approve={approve}
                busy={busy}
                focusedEvent={navigationTarget}
                tab={decisionTab}
                setTab={setDecisionTab}
              />
            ) : page === 'finance' ? (
              <Finance state={state} approve={approve} busy={busy} />
            ) : page === 'settings' ? (
              <section className="panel settings">
                <div className="eyebrow">WORKSPACE SETTINGS</div>
                <h3>워크스페이스 설정</h3>
                {[
                  {
                    icon: theme === 'dark' ? Moon : Sun,
                    label: '화면 모드',
                    value: theme === 'dark' ? '다크 모드' : '라이트 모드',
                    action: () => setTheme(theme === 'dark' ? 'light' : 'dark'),
                  },
                  {
                    icon: Cpu,
                    label: 'AI 게임 마스터',
                    value:
                      gameMaster.getSettings().provider === 'mock'
                        ? '로컬 게임 마스터'
                        : gameMaster.getSettings().provider,
                    action: () => show('ai'),
                  },
                  {
                    icon: Database,
                    label: '저장 및 백업',
                    value: desktop ? 'SQLite · 이 기기' : 'IndexedDB · 이 브라우저',
                    action: () => show('saves'),
                  },
                  {
                    icon: Globe2,
                    label: '새로운 세계 만들기',
                    value: '시나리오 생성',
                    action: () => show('new'),
                  },
                  {
                    icon: FastForward,
                    label: '턴 자동 진행',
                    value: periodLabels[state.scenario.timeUnit] + ' 결산',
                    action: () => show('auto'),
                  },
                ].map(({ icon: Icon, label, value, action }) => (
                  <button className="setting-row" key={label} onClick={action} disabled={busy}>
                    <Icon size={18} />
                    <b>{label}</b>
                    <span>{value}</span>
                    <ChevronRight size={15} />
                  </button>
                ))}
              </section>
            ) : page === 'reports' || page === 'documents' || page === 'history' ? (
              <Records
                key={page + state.id}
                state={state}
                page={page}
                onInspect={inspect}
                onBranch={branchDialog}
                onNewFromBackground={busy ? undefined : () => show('new-from-background')}
              />
            ) : (
              <Operations
                openPlanEvent={(eventId) => navigate('decisions', eventId)}
                selectedProjectId={page === 'projects' ? navigationTarget : undefined}
                key={page + state.id}
                state={state}
                page={page}
                approve={approve}
                busy={busy}
              />
            )}
          </div>
        </main>
      </div>
      {notice && (
        <div className="toast" role="status">
          <CircleCheck size={17} />
          <span>{notice}</span>
          <button aria-label="알림 닫기" className="icon-plain" onClick={() => setNotice('')}>
            <X size={14} />
          </button>
        </div>
      )}
      {(modal === 'new' || modal === 'new-from-background' || modal === 'ai') && (
        <Suspense
          fallback={
            <Dialog title="설정 불러오는 중" onClose={() => setModal(null)}>
              <p>화면을 준비하고 있습니다.</p>
            </Dialog>
          }
        >
          {(modal === 'new' || modal === 'new-from-background') && (
            <ScenarioWizard
              onCreate={create}
              onClose={() => setModal(null)}
              currentBusiness={slot || modal === 'new-from-background' ? state.scenario : undefined}
              fromBackground={modal === 'new-from-background'}
            />
          )}
          {modal === 'ai' && <ProviderSettings onClose={() => setModal(null)} />}
        </Suspense>
      )}
      {modal === 'saves' && (
        <SaveManager
          slot={slot}
          onClose={() => setModal(null)}
          onOpen={openSave}
          onNew={() => show('new')}
          onBranch={branch}
        />
      )}
      {modal === 'auto' && (
        <Dialog title="자동 진행" eyebrow="SIMULATION CONTROL" onClose={() => setModal(null)}>
          <p>한 번에 한 턴씩 결산하고 저장합니다. 경영 경보나 긴급 안건이 발생하면 멈춥니다.</p>
          {state.status === 'bankrupt' ? (
            <>
              <p className="notice">
                지급불능 상태입니다. 채권단과 회생안을 협의한 뒤 진행할 수 있습니다.
              </p>
              <button
                className="primary"
                onClick={() => {
                  setModal(null)
                  navigate('finance')
                }}
              >
                회생안 작성
              </button>
            </>
          ) : state.events.some((e) => !e.resolved && e.severity === 'critical') ? (
            <>
              <p className="notice">현재 미처리 긴급 안건이 있습니다.</p>
              <button
                className="primary"
                onClick={() => {
                  setModal(null)
                  navigate(
                    'decisions',
                    state.events.findLast((event) => !event.resolved && event.severity === 'critical')
                      ?.id,
                  )
                }}
              >
                긴급 안건 검토 <ArrowRight size={15} />
              </button>
            </>
          ) : (
            <button
              className="primary"
              onClick={() => {
                setModal(null)
                navigate('dashboard')
                setAuto(true)
              }}
            >
              <FastForward size={15} />
              자동 진행 시작
            </button>
          )}
        </Dialog>
      )}
      {modal === 'branch' && (
        <Dialog
          title="게임 분기"
          busy={busy}
          eyebrow="BRANCH WORLD"
          onClose={() => {
            if (!busy) {
              setError('')
              setModal(branchFromSnapshot ? 'inspect' : null)
            }
          }}
        >
          <p>턴 {branchTurn}의 기업 상태와 이전 이력을 복사합니다.</p>
          <form
            className="branch-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!busy && branchName.trim())
                void work(async () => {
                  const saved = await ensureSave()
                  await branch(saved.id, branchTurn, branchName.trim())
                })
            }}
          >
            <label className="field">
              새 세계 이름
              <input
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                maxLength={120}
                disabled={busy}
                required
              />
            </label>
            <button className="primary" disabled={busy || !branchName.trim()} type="submit">
              <GitBranch size={15} />
              {busy ? '분기 생성 중…' : '분기 생성'}
            </button>
            {error && <p role="alert">{error}</p>}
          </form>
        </Dialog>
      )}
      {modal === 'inspect' && past && (
        <HistoricalSnapshot state={past} onClose={() => setModal(null)} onBranch={branchDialog} />
      )}
    </div>
  )
}
