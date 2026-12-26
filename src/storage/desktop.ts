import { invoke, isTauri } from '@tauri-apps/api/core'

export type RemoteProvider = 'openai' | 'anthropic'

export class DesktopAI {
  static available(): boolean {
    return typeof window !== 'undefined' && isTauri()
  }

  static hasKey(provider: RemoteProvider) {
    return invoke<boolean>('has_provider_key', { provider })
  }

  static setKey(provider: RemoteProvider, key: string) {
    return invoke<void>('set_provider_key', { provider, key })
  }

  static complete(provider: RemoteProvider, model: string, system: string, input: string) {
    return invoke<string>('request_completion', { provider, model, system, prompt: input })
  }
}
