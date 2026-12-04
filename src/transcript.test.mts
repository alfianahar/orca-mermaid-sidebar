import assert from 'node:assert/strict'
import test from 'node:test'
import { diagramsFromMarkdown, diagramsFromTerminal, latestDiagrams, workspaceSessions } from './transcript.mts'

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
