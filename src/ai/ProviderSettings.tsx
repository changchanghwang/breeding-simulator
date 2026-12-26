import { useEffect, useState } from 'react'
import { Bot, BrainCircuit, Check, Cpu, KeyRound, LoaderCircle, LockKeyhole, Trash2 } from 'lucide-react'
import { DesktopAI } from '../storage/desktop'
import { StudioDialog } from '../scenario/StudioDialog'
import { gameMaster, type AISettings } from './index'

const providerChoices = [
  { id: 'mock', name: '로컬 게임 마스터', note: 'API 키 없이 실행', icon: Cpu },
  { id: 'openai', name: 'OpenAI', note: 'OpenAI API', icon: BrainCircuit },
  { id: 'anthropic', name: 'Anthropic', note: 'Anthropic API', icon: Bot },
] as const
export function ProviderSettings({ onClose }: { onClose: () => void }) {
  const [settings, setSettings] = useState(gameMaster.getSettings())
  const [key, setKey] = useState(''),
    [present, setPresent] = useState(false),
    [checking, setChecking] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [readError, setReadError] = useState('')
  const desktop = DesktopAI.available()
  useEffect(() => {
    let alive = true
    setPresent(false)
    setChecking(false)
    setKey('')
    setError('')
    setReadError('')
    if (desktop && settings.provider !== 'mock') {
      setChecking(true)
      DesktopAI.hasKey(settings.provider)
        .then((exists) => {
          if (alive) setPresent(exists)
        })
        .catch(() => {
          if (alive)
            setReadError(
              '보안 저장소를 조회할 수 없습니다. 운영체제의 키체인 접근 권한을 확인해 주세요.',
            )
        })
        .finally(() => {
          if (alive) setChecking(false)
        })
    }
    return () => {
      alive = false
    }
  }, [desktop, settings.provider])
  const save = async () => {
    setBusy(true)
    setError('')
    try {
      if (settings.provider !== 'mock') {
        if (!desktop || (!present && !key.trim())) throw Error('데스크톱 앱에서 API 키를 등록해 주세요.')
        if (!settings.model.trim()) throw Error('사용할 모델 ID를 입력해 주세요.')
        if (key.trim()) await DesktopAI.setKey(settings.provider, key.trim())
      }
      gameMaster.configure(settings)
      setKey('')
      onClose()
    } catch {
      setError('설정을 저장하지 못했습니다. 모델 ID와 보안 저장소 접근 권한을 확인해 주세요.')
    } finally {
      setBusy(false)
    }
  }
  const select = (provider: AISettings['provider']) => {
    if (provider === settings.provider) return
    const saved = gameMaster.getSettings()
    setSettings({
      provider,
      model: provider === saved.provider ? saved.model : provider === 'mock' ? 'strata-local' : '',
    })
  }
  return (
    <StudioDialog
      compact
      title="AI 게임 마스터"
      tag="PROVIDER SETTINGS"
      icon={<BrainCircuit size={22} />}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className="studio-button ghost" disabled={busy} onClick={onClose}>
            취소
          </button>
          <span className="studio-footnote" />
          <button
            type="button"
            className="studio-button primary"
            onClick={save}
            disabled={
              busy ||
              checking ||
              (settings.provider !== 'mock' &&
                (!desktop || !settings.model.trim() || (!key.trim() && !present)))
            }
          >
            {busy ? <LoaderCircle size={15} className="studio-spin" /> : <Check size={15} />}설정 저장
          </button>
        </>
      }
    >
      <section className="studio-section">
        <h3>제공자 선택</h3>
        <div className="studio-providers">
          {providerChoices.map(({ id, name, note, icon: Icon }) => (
            <button
              type="button"
              key={id}
              disabled={busy}
              className={settings.provider === id ? 'selected' : ''}
              aria-pressed={settings.provider === id}
              onClick={() => select(id)}
            >
              <Icon size={20} />
              <span>
                <strong>{name}</strong>
                <small>{!desktop && id !== 'mock' ? '데스크톱 앱에서 연결' : note}</small>
              </span>
              <i>{settings.provider === id && <Check size={12} />}</i>
            </button>
          ))}
        </div>
        {settings.provider === 'mock' ? (
          <p className="studio-note">
            <Cpu size={16} />이 기기에서 규칙 기반으로 사건과 지시를 해석합니다.
          </p>
        ) : (
          <div className="studio-provider-config">
            <p className="studio-muted">
              {desktop
                ? '선택한 제공자에게 시나리오 설정과 판단에 필요한 게임 상태를 전송합니다. 모델 호출 요금은 해당 제공자의 계정에 청구됩니다.'
                : '외부 AI 제공자는 데스크톱 앱에서 연결할 수 있습니다. 웹에서는 로컬 게임 마스터로 플레이할 수 있습니다.'}
            </p>
            {desktop && (
              <>
                <label className="studio-field">
                  <span>모델 ID</span>
                  <input
                    value={settings.model}
                    maxLength={120}
                    onChange={(e) => setSettings({ ...settings, model: e.target.value })}
                    placeholder="사용 가능한 모델 ID"
                  />
                </label>
                <label className="studio-field">
                  <span>
                    API 키 <small>{checking ? '조회 중…' : present ? '등록됨' : '미등록'}</small>
                  </span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    spellCheck={false}
                    value={key}
                    onChange={(e) => setKey(e.target.value)}
                    placeholder={present ? '변경할 때만 새 키를 입력하세요' : 'API 키를 입력하세요'}
                  />
                </label>
                <p className="studio-note">
                  <LockKeyhole size={15} />
                  API 키는 이 기기의 운영체제 보안 저장소에 보관됩니다.
                </p>
                {present && (
                  <button
                    type="button"
                    disabled={busy}
                    className="studio-button"
                    onClick={async () => {
                      if (settings.provider === 'mock') return
                      setBusy(true)
                      try {
                        await DesktopAI.setKey(settings.provider, '')
                        setPresent(false)
                        setKey('')
                        if (gameMaster.getSettings().provider === settings.provider)
                          gameMaster.configure({ provider: 'mock', model: 'strata-local' })
                      } catch {
                        setError('키를 삭제하지 못했습니다.')
                      } finally {
                        setBusy(false)
                      }
                    }}
                  >
                    <Trash2 size={14} />
                    저장된 키 삭제
                  </button>
                )}
              </>
            )}
          </div>
        )}
        {(error || readError) && (
          <p className="studio-alert error" role="alert">
            <KeyRound size={15} />
            {error || readError}
          </p>
        )}
      </section>
    </StudioDialog>
  )
}
