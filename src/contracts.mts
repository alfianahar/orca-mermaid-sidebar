import type { DiagramReply } from './transcript.mts'

export type Preview = {
  workspaceId: string | null
  activePanes: string[]
  sessions: { id: string; label: string }[]
  selectedId: string | null
  diagrams: string[]
  replies?: DiagramReply[]
  historyLog?: 'full' | 'limited'
  working: boolean
  screen?: boolean
}

type PreviewInput = {
  sessionId?: string
  workspaceId?: string | null
  activePanes?: string[]
  previousWorkspaceId?: string | null
  previousSelectedId?: string | null
  focusOnly?: boolean
  history?: boolean
}

declare module 'orca' {
  interface PluginRequests {
    preview: { input: PreviewInput; output: Preview | null }
  }
}
