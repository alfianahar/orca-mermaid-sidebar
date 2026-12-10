const maxDiagramLength = 16_000
const maxDiagrams = 8

export type TranscriptEntry = { kind: string; role?: string; text?: string }
export type DiagramReply = { diagrams: string[]; timestamp?: string }
export type TerminalScreen = {
  source?: string
  tail: string[]
  tailRows?: { wrapped?: boolean; trailingSpaces?: number }[]
}
export type TerminalAgent = {
  kind: string
  agent: string
  state?: string
  paneKey?: string | null
  orcaSessionId?: string | null
  worktreeId?: string | null
  workspace?: string
  title?: string | null
  lastAssistantMessage?: string | null
  updatedAt?: number
}
export type WorkspaceAgent = TerminalAgent & { worktreeId: string }

export function diagramsFromMarkdown(markdown: string, limit = maxDiagrams): string[] {
  const diagrams = []
  let fence: { ticks: string; mermaid: boolean } | undefined
  let start = 0
  let offset = 0

  for (const line of markdown.split('\n')) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line.replace(/\r$/, ''))
    const nextOffset = offset + line.length + 1
    if (marker) {
      const [, ticks, info] = marker
      if (!fence && (ticks[0] === '~' || !info.includes('`'))) {
        fence = { ticks, mermaid: /^mermaid(?:\s|$)/i.test(info.trim()) }
        start = nextOffset
      } else if (fence && ticks[0] === fence.ticks[0] && ticks.length >= fence.ticks.length && !info.trim()) {
        if (fence.mermaid && offset - start <= maxDiagramLength) {
          const source = markdown.slice(start, offset).trim()
          if (source) diagrams.push(source)
        }
        fence = undefined
      }
    }
    if (diagrams.length === limit) break
    offset = nextOffset
  }

  return diagrams
}

export function latestDiagrams(entries: TranscriptEntry[], latestReply?: string | null): string[] {
  // Orca's transcript command can truncate an entry in the middle of a diagram.
  const fromReply = diagramsFromMarkdown(latestReply ?? '')
  if (fromReply.length) return fromReply

  for (const text of assistantMessages(entries)) {
    const diagrams = diagramsFromMarkdown(text)
    if (diagrams.length) return diagrams
  }
  return []
}

function assistantMessages(entries: TranscriptEntry[]): string[] {
  return entries.toReversed().flatMap(({ kind, role, text }) =>
    kind === 'message' && role === 'assistant' && text?.trim() ? [text] : []
  )
}

export function diagramHistory(entries: TranscriptEntry[], latestReply?: string | null): DiagramReply[] {
  const messages = assistantMessages(entries)
  const full = latestReply?.trim()
  if (full) {
    const match = messages.findIndex((text) => {
      const trimmed = text.trim()
      const excerpt = trimmed.replace(/\s*… \(truncated\)$/, '')
      return trimmed === full || (excerpt && excerpt !== trimmed && full.startsWith(excerpt))
    })
    if (match >= 0) messages[match] = full
    else messages.unshift(full)
  }
  return messages.flatMap((text) => {
    const diagrams = diagramsFromMarkdown(text, Infinity)
    return diagrams.length ? [{ diagrams }] : []
  })
}

export function workspaceSessions(agents: TerminalAgent[], workspaceId: string | null): WorkspaceAgent[] {
  return agents.filter((agent): agent is WorkspaceAgent =>
    agent.kind === 'terminal' &&
    (agent.agent === 'codex' || agent.agent === 'claude') &&
    Boolean(agent.paneKey || agent.orcaSessionId) &&
    typeof agent.worktreeId === 'string' &&
    (!workspaceId || agent.worktreeId === workspaceId || `folder:${agent.worktreeId}` === workspaceId)
  ).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
}

export function diagramsFromTerminal({ tail, tailRows }: TerminalScreen): string[] {
  const lines: string[] = []
  for (const [index, line] of tail.entries()) {
    if (tailRows?.[index]?.wrapped && lines.length) {
      lines[lines.length - 1] += ' '.repeat(tailRows[index - 1]?.trailingSpaces ?? 0) + line
    } else {
      lines.push(line)
    }
  }

  const diagrams = diagramsFromMarkdown(lines.join('\n'))
  const marker = "This Mermaid diagram exceeds the terminal renderer's size limits."
  for (let index = 0; index + 2 < lines.length && diagrams.length < maxDiagrams; index++) {
    if (lines[index].trim() !== marker) continue
    const header = lines[++index].trim()
    const indent = lines[index].search(/\S/)
    if (indent < 0) continue

    // Codex indents the source body under the Mermaid header and dedents the reply.
    const body = []
    while ((lines[index + 1]?.search(/\S/) ?? -1) > indent) {
      body.push(lines[++index].slice(indent))
    }
    const diagram = [header, ...body].join('\n').trim()
    if (body.length && diagram.length <= maxDiagramLength) diagrams.push(diagram)
  }
  return diagrams
}
