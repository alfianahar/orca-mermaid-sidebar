import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { diagramsFromTerminal, latestDiagrams, workspaceSessions } from './transcript.mjs'
import { activePaneKeys, followActiveAgent } from './terminal-layout.mjs'

const run = promisify(execFile)
const linuxAppImageCli = join(homedir(), '.local', 'bin', 'orca-ide')
const cli = process.platform === 'linux'
  ? (existsSync(linuxAppImageCli) ? linuxAppImageCli : 'orca-ide')
  : 'orca'

async function orcaRead(args, signal, optionalError) {
  let stdout
  try {
    ({ stdout } = await run(cli, [...args, '--environment', 'local', '--json'], {
      signal,
      timeout: 5_000,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true
    }))
  } catch (error) {
    if (signal.aborted) throw signal.reason
    if (error.code === 'ENOENT') throw new Error('Register Orca’s CLI in Settings, then reopen this panel.')
    if (!error.stdout) throw new Error('The Orca CLI did not respond. Try again.')
    stdout = error.stdout
  }

  let reply
  try {
    reply = JSON.parse(stdout)
  } catch {
    throw new Error('The Orca CLI returned an unreadable response. Try again.')
  }
  if (!reply.ok) {
    if (optionalError && reply.error?.code === optionalError) return null
    if (reply.error?.code === 'transcript_unavailable') return { entries: [] }
    throw new Error('Orca could not read the local session. Try again.')
  }
  return reply.result
}

function worktreeSelector(id) {
  return id.includes('::') ? `id:${id}` : id.startsWith('folder:') ? id : `folder:${id}`
}

async function previewTerminal(orca, agent, signal) {
  if (!agent.paneKey || !orca.grantedCapabilities.includes('terminal:read')) return []
  const { terminals } = await orcaRead(['terminal', 'list', '--worktree', worktreeSelector(agent.worktreeId)], signal)
  const terminal = terminals.find((item) => `${item.tabId}:${item.leafId}` === agent.paneKey)
  if (!terminal) return []

  // shortcut: terminal fallback sees the current frame, use a transcript when Orca has one.
  const snapshot = await orcaRead(['terminal', 'read', '--terminal', terminal.handle, '--screen'], signal)
  return snapshot.terminal.source === 'screen' ? diagramsFromTerminal(snapshot.terminal) : []
}

export default function activate(orca) {
  orca.panels.handle('preview', async (input, { signal }) => {
    const context = await orca.host.call('workspace.readContext')
    const workspaceId = input?.workspaceId ?? context?.workspaceId ?? null
    const previousPanes = Array.isArray(input?.activePanes) ? input.activePanes : []
    const layout = !input?.sessionId && workspaceId
      ? await orcaRead(['terminal', 'list', '--include-visual-layouts', '--worktree', worktreeSelector(workspaceId)], signal, 'selector_not_found')
      : null
    const activePanes = layout?.visualLayouts?.flatMap(({ root }) => activePaneKeys(root)) ?? []
    if (input?.focusOnly && input.previousWorkspaceId === workspaceId && JSON.stringify(activePanes) === JSON.stringify(previousPanes)) {
      return null
    }

    const { agents } = await orcaRead(['agent', 'list'], signal)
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
      return { id: agent.paneKey ?? agent.orcaSessionId, label: tabId ? `${location} · ${tabId}` : location }
    })
    if (!selected) return { workspaceId, activePanes, sessions, selectedId: null, diagrams: [], working: false }

    const selectedId = selected.paneKey ?? selected.orcaSessionId
    const transcript = selected.orcaSessionId ? await readTranscript(selected, signal) : {}
    const sources = latestDiagrams(transcript.entries ?? [])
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

async function readTranscript(agent, signal) {
  const args = ['agent', 'read', '--id', agent.orcaSessionId, '--limit', '30']
  let transcript = await orcaRead(args, signal)
  // Orca can report completion before the agent flushes its response to disk.
  if (agent.state === 'done') {
    for (const wait of [300, 700]) {
      if (transcript.state !== 'working') break
      await delay(wait, undefined, { signal })
      transcript = await orcaRead(args, signal)
    }
  }
  return transcript
}
