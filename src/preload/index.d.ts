import type { OpenCodeHubApi } from '@shared/types'

declare global {
  interface Window {
    api: OpenCodeHubApi
  }
}

export {}
