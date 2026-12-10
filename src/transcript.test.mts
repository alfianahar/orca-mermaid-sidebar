import assert from 'node:assert/strict'
import test from 'node:test'
import { diagramHistory, diagramsFromMarkdown, diagramsFromTerminal, latestDiagrams, workspaceSessions } from './transcript.mts'
import { readTranscriptFile } from './transcript-file.mts'

test('uses the complete latest reply when the transcript cuts off a second diagram', () => {
  const first = 'flowchart TD\nA --> B'
  const second = 'sequenceDiagram\nA->>B: Ready'
  const fence = '```'
  const excerpt = `${fence}mermaid\n${first}\n${fence}\n\n${fence}mermaid\nsequenceDiagram\n`
  const history = [{ kind: 'message', role: 'assistant', text: excerpt }]

  assert.deepEqual(latestDiagrams(history, `${excerpt}A->>B: Ready\n${fence}`), [first, second])
  assert.deepEqual(latestDiagrams(history, 'A later reply without a diagram.'), [first])
})

test('extracts complete Mermaid fences without reading examples inside other code blocks', () => {
  const markdown = [
    '````markdown', '```mermaid', 'ignored', '```', '````',
    '  ```Mermaid', 'flowchart TD', 'A --> B', '  ```',
    '~~~mermaid', 'sequenceDiagram', 'A->>B: Hello', '~~~',
    '```mermaid', 'unfinished'
  ].join('\r\n')
  assert.deepEqual(diagramsFromMarkdown(markdown), [
    'flowchart TD\r\nA --> B',
    'sequenceDiagram\r\nA->>B: Hello'
  ])
})

test('keeps the newest assistant reply with a diagram', () => {
  const entry = (role: string, text: string, kind = 'message') => ({ kind, role, text })
  const fence = (text: string) => '```mermaid\n' + text + '\n```'
  assert.deepEqual(latestDiagrams([
    entry('assistant', fence('older')),
    entry('assistant', fence('newest') + '\n\n' + fence('second')),
    entry('assistant', 'follow-up without a diagram'),
    entry('user', fence('user data')),
    entry('assistant', fence('tool data'), 'tool')
  ]), ['newest', 'second'])
})

test('returns Mermaid replies newest first, replacing the clipped reply only once', () => {
  const first = 'flowchart TD\nA --> B'
  const second = 'sequenceDiagram\nA->>B: Ready'
  const fence = (source: string) => '```mermaid\n' + source + '\n```'
  const markdown = fence(first) + '\n\n' + fence(second)
  const message = (role: string, text: string, kind = 'message') => ({ role, text, kind })
  assert.deepEqual(diagramHistory([
    message('assistant', fence(first)),
    message('user', fence('user data')),
    message('assistant', fence('tool data'), 'tool'),
    message('assistant', fence(first) + '\n\n```mermaid\nseq\n… (truncated)'),
    message('assistant', 'A later reply without a diagram.')
  ], markdown), [{ diagrams: [first, second] }, { diagrams: [first] }])
})

test('opens Codex and Claude session logs without importing tool, user or sidechain messages', async () => {
  const first = '```mermaid\nflowchart TD\nA --> B\n```'
  const second = '```mermaid\nsequenceDiagram\nA->>B: Ready\n```'
  const timestamp = '2026-12-04T10:00:00Z'
  const claude = (text: string, role = 'assistant', isSidechain = false) => ({
    type: role, sessionId: 'claude', isSidechain, timestamp,
    message: { role, content: [{ type: 'tool_use', text: first }, { type: 'text', text }] }
  })
  const codex = (text: string, role = 'assistant') => ({
    type: 'response_item', timestamp,
    payload: { type: 'message', role, content: [{ type: 'output_text', text }] }
  })
  const expected = [
    { diagrams: ['sequenceDiagram\nA->>B: Ready'], timestamp },
    { diagrams: ['flowchart TD\nA --> B'], timestamp }
  ]
  const blob = (...records: object[]) => new Blob([records.map((record) => JSON.stringify(record)).join('\r\n')])
  assert.deepEqual(await readTranscriptFile(blob(claude(first), claude(first, 'user'), claude(first, 'assistant', true), claude(second))), expected)
  assert.deepEqual(await readTranscriptFile(blob(codex(first), codex(second), codex(first, 'user'), { type: 'event_msg', payload: { message: first } })), expected)
  assert.equal(await readTranscriptFile(new Blob(['not a transcript\n'])), null)
})

test('limits preview to Codex and Claude terminals in the current workspace', () => {
  const codex = { kind: 'terminal', agent: 'codex', orcaSessionId: 'a', worktreeId: 'w', updatedAt: 1 }
  const claude = { ...codex, agent: 'claude', orcaSessionId: 'b', updatedAt: 2 }
  assert.deepEqual(workspaceSessions([
    codex, claude,
    { ...codex, worktreeId: 'elsewhere' },
    { ...codex, kind: 'chat' },
    { ...codex, agent: 'pi' },
    { ...codex, orcaSessionId: null, paneKey: null }
  ], 'folder:w'), [claude, codex])
})

test('lists a terminal before Orca has linked its transcript', () => {
  const terminal = { kind: 'terminal', agent: 'codex', paneKey: 'tab:leaf', orcaSessionId: null, worktreeId: 'w' }
  assert.deepEqual(workspaceSessions([terminal], 'w'), [terminal])
  assert.deepEqual(workspaceSessions([terminal], null), [terminal])
  assert.deepEqual(workspaceSessions([terminal], 'another-workspace'), [])
})

test('restores Codex Mermaid fallback blocks and ignores the surrounding reply', () => {
  const marker = "  This Mermaid diagram exceeds the terminal renderer's size limits."
  const tail = [
    marker, '  flowchart TD', '      A --> B', '  Text after the first diagram.',
    marker, '  flowchart LR', '      C["A wrapped', 'label"] --> D',
    '  Text after the second diagram.', '› User prompt'
  ]
  const tailRows = tail.map((_, index) => ({ wrapped: index === 7, trailingSpaces: index === 6 ? 1 : 0 }))
  assert.deepEqual(diagramsFromTerminal({ tail, tailRows }), [
    'flowchart TD\n    A --> B',
    'flowchart LR\n    C["A wrapped label"] --> D'
  ])
})
