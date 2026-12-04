import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import type { OrcaWorkerApi } from 'orca/worker'
import { diagramsFromTerminal, latestDiagrams, workspaceSessions } from './transcript.mts'
import { activePaneKeys, followActiveAgent } from './terminal-layout.mts'
import type { Preview } from './contracts.mts'
import type { LayoutNode } from './terminal-layout.mts'
import type { TerminalAgent, TerminalScreen, TranscriptEntry, WorkspaceAgent } from './transcript.mts'

type CliReply<Result> = { ok: true; result: Result } | { ok: false; error?: { code?: string } }
type Transcript = { entries?: TranscriptEntry[]; state?: string }
type TerminalList = {
  terminals: { tabId: string; leafId: string; handle: string }[]
  visualLayouts?: { root: LayoutNode }[]
}

const run = promisify(execFile)
const linuxAppImageCli = join(homedir(), '.local', 'bin', 'orca-ide')
const cli = process.platform === 'linux'
  ? (existsSync(linuxAppImageCli) ? linuxAppImageCli : 'orca-ide')
  : 'orca'

function orcaRead<Result>(args: string[], signal: AbortSignal): Promise<Result>
function orcaRead<Result>(args: string[], signal: AbortSignal, optionalError: string): Promise<Result | null>
async function orcaRead<Result>(args: string[], signal: AbortSignal, optionalError?: string): Promise<Result | null> {
  let stdout: string
  try {
    ({ stdout } = await run(cli, [...args, '--environment', 'local', '--json'], {
      signal,
      timeout: 5_000,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
      encoding: 'utf8'
    }))
  } catch (error) {
    if (signal.aborted) throw signal.reason
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      throw new Error('Register Orca’s CLI in Settings, then reopen this panel.')
    }
    if (!error || typeof error !== 'object' || !('stdout' in error) || typeof error.stdout !== 'string' || !error.stdout) {
      throw new Error('The Orca CLI did not respond. Try again.')
    }
    stdout = error.stdout
  }

  let reply: CliReply<Result>
  try {
    reply = JSON.parse(stdout)
  } catch {
    throw new Error('The Orca CLI returned an unreadable response. Try again.')
  }
  if (!reply.ok) {
    if (optionalError && reply.error?.code === optionalError) return null
    throw new Error('Orca could not read the local session. Try again.')
  }
  return reply.result
}

function worktreeSelector(id: string): string {
  return id.includes('::') ? `id:${id}` : id.startsWith('folder:') ? id : `folder:${id}`
}

async function previewTerminal(orca: OrcaWorkerApi, agent: WorkspaceAgent, signal: AbortSignal): Promise<string[]> {
  if (!agent.paneKey || !orca.grantedCapabilities.includes('terminal:read')) return []
  const { terminals } = await orcaRead<TerminalList>(['terminal', 'list', '--worktree', worktreeSelector(agent.worktreeId)], signal)
  const terminal = terminals.find((item) => `${item.tabId}:${item.leafId}` === agent.paneKey)
  if (!terminal) return []

  // shortcut: terminal fallback sees the current frame, use a transcript when Orca has one.
  const snapshot = await orcaRead<{ terminal: TerminalScreen }>(['terminal', 'read', '--terminal', terminal.handle, '--screen'], signal)
  return snapshot.terminal.source === 'screen' ? diagramsFromTerminal(snapshot.terminal) : []
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('preview', async (input, { signal }): Promise<Preview | null> => {
    const context = await orca.host.call('workspace.readContext')
    const workspaceId = input?.workspaceId ?? context?.workspaceId ?? null
    const previousPanes = Array.isArray(input?.activePanes) ? input.activePanes : []
    const layout = !input?.sessionId && workspaceId
      ? await orcaRead<TerminalList>(['terminal', 'list', '--include-visual-layouts', '--worktree', worktreeSelector(workspaceId)], signal, 'selector_not_found')
      : null
    const activePanes = layout?.visualLayouts?.flatMap(({ root }) => activePaneKeys(root)) ?? []
    if (input?.focusOnly && input.previousWorkspaceId === workspaceId && JSON.stringify(activePanes) === JSON.stringify(previousPanes)) {
      return null
    }

    const { agents } = await orcaRead<{ agents: TerminalAgent[] }>(['agent', 'list'], signal)
    const available = workspaceSessions(agents, null)
    const local = workspaceId ? workspaceSessions(available, workspaceId) : []
    const inWorkspace = new Set(local)
    const focused = followActiveAgent(local, activePanes, previousPanes, input?.previousSelectedId)
      ?? local.find((agent) => agent.state === 'done') ?? local[0]
    const selected = available.find((agent) => (agent.paneKey ?? agent.orcaSessionId) === input?.sessionId)
      ?? focused

    const sessions = available.map((agent) => {
      const label = agent.title || (agent.agent === 'codex' ? 'Codex' : 'Claude Code')
      const tabId = agent.paneKey?.split(':')[0].slice(0, 8)
      const location = inWorkspace.has(agent) ? label : `${agent.workspace || 'Workspace'} · ${label}`
      return { id: agent.paneKey || agent.orcaSessionId || '', label: tabId ? `${location} · ${tabId}` : location }
    })
    if (!selected) return { workspaceId, activePanes, sessions, selectedId: null, diagrams: [], working: false }

    const selectedId = selected.paneKey || selected.orcaSessionId || null
    const transcript = selected.orcaSessionId ? await readTranscript(selected.orcaSessionId, selected.state, signal) : {}
    const sources = latestDiagrams(transcript.entries ?? [], selected.lastAssistantMessage)
    const screen = !sources.length && Boolean(selected.paneKey)
    return {
      workspaceId,
      activePanes,
      sessions,
      selectedId,
      diagrams: screen ? await previewTerminal(orca, selected, signal) : sources,
      screen,
      working: transcript.state === 'working' || selected.state === 'working'
    }
  })
}

async function readTranscript(sessionId: string, state: string | undefined, signal: AbortSignal): Promise<Transcript> {
  const args = ['agent', 'read', '--id', sessionId, '--limit', '30']
  let transcript = await orcaRead<Transcript>(args, signal, 'transcript_unavailable')
  // Orca can report completion before the agent flushes its response to disk.
  if (state === 'done') {
    for (const wait of [300, 700]) {
      if (transcript?.state !== 'working') break
      await delay(wait, undefined, { signal })
      transcript = await orcaRead<Transcript>(args, signal, 'transcript_unavailable')
    }
  }
  return transcript ?? {}
}
