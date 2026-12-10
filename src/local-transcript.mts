import { openAsBlob } from 'node:fs'
import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { readTranscriptFile } from './transcript-file.mts'
import type { DiagramReply, WorkspaceAgent } from './transcript.mts'

const userData = join(process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support')
  : process.platform === 'win32' ? process.env.APPDATA || join(homedir(), 'AppData', 'Roaming')
  : process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'orca', 'agent-hooks')

export async function readLocalTranscript(agent: WorkspaceAgent, signal: AbortSignal): Promise<DiagramReply[] | null> {
  if (!agent.orcaSessionId || !agent.paneKey) return null
  try {
    // shortcut: these databases are Orca internals; use the host transcript API when it exposes full replies.
    const { DatabaseSync } = await import('node:sqlite')
    const identities = new DatabaseSync(join(userData, 'agent-identities.db'), { readOnly: true })
    let providerIds
    try {
      providerIds = identities.prepare(`
        SELECT DISTINCT provider_session_id AS id FROM provider_links
        WHERE orca_session_id = ? AND agent = ? AND execution_host = 'local' AND wsl_distro = ''
      `).all(agent.orcaSessionId, agent.agent).map(row => row.id)
    } finally {
      identities.close()
    }
    if (!providerIds.length) return null

    const status = new DatabaseSync(join(userData, 'last-status.db'), { readOnly: true })
    let path
    try {
      const records = status.prepare(`
        SELECT json_extract(value, '$.providerSession.id') AS id,
               json_extract(value, '$.providerSession.transcriptPath') AS path
        FROM rows WHERE json_extract(value, '$.paneKey') = ?
          AND json_extract(value, '$.worktreeId') = ?
          AND json_extract(value, '$.connectionId') IS NULL
      `).all(agent.paneKey, agent.worktreeId)
      const paths = new Set(records.filter(record => providerIds.includes(record.id) && record.path).map(record => record.path))
      if (paths.size !== 1) return null
      path = paths.values().next().value
    } finally {
      status.close()
    }

    if (typeof path !== 'string' || !isAbsolute(path) || !path.endsWith('.jsonl') || !(await stat(path)).isFile()) return null
    signal.throwIfAborted()
    return await readTranscriptFile(await openAsBlob(path), signal)
  } catch {
    signal.throwIfAborted()
    return null
  }
}
