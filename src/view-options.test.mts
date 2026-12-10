import assert from 'node:assert/strict'
import test from 'node:test'
import { activePaneKeys, followActiveAgent } from './terminal-layout.mts'
import { diagramsFromMarkdown } from './transcript.mts'
import { diagramMarkdown, diagramTitle, orientDiagram } from './view-options.mts'

test('follows a changed active tab, retains an unchanged split, and matches the active leaf', () => {
  const group = (tabId: string, activeLeafId: string) => ({ type: 'group' as const, activeTabId: tabId, tabs: [{ tabId, activeLeafId }] })
  const before = activePaneKeys({ type: 'split', first: group('a', 'left'), second: group('b', 'right') })
  const after = activePaneKeys({ type: 'split', first: group('a', 'left'), second: group('c', 'right') })
  assert.deepEqual(before, ['a:left', 'b:right'])
  assert.deepEqual(after, ['a:left', 'c:right'])
  const agents = [{ paneKey: 'a:left' }, { paneKey: 'b:right' }, { paneKey: 'c:right' }, { paneKey: 'c:hidden' }]
  assert.equal(followActiveAgent(agents, before, before, 'b:right'), agents[1])
  assert.equal(followActiveAgent(agents, after, before, 'a:left'), agents[2])
  assert.equal(followActiveAgent(agents, ['c:unknown'], [], null), undefined)
})

test('overrides only the flowchart header while preserving its frontmatter and source', () => {
  const source = '---\ntitle: Demo\n---\n%%{init: {}}%%\nflowchart TD\nA --> B'
  assert.equal(orientDiagram(source, 'LR'), source.replace('flowchart TD', 'flowchart LR'))
  assert.equal(orientDiagram('graph\nA --> B', 'TD'), 'graph TD\nA --> B')
  assert.equal(orientDiagram(source, ''), source)
  const sequence = 'sequenceDiagram\nA->>B: graph TB'
  assert.equal(orientDiagram(sequence, 'LR'), sequence)
})

test('exports fenced Mermaid that round-trips even if a diagram contains backticks', () => {
  const diagrams = ['flowchart TD\nA --> B', 'flowchart LR\nA["```"] --> B']
  assert.deepEqual(diagramsFromMarkdown(diagramMarkdown(diagrams)), diagrams)
})

test('uses authored titles and descriptive fallbacks for diagram disclosures', () => {
  assert.equal(diagramTitle('---\r\ntitle: "Request routing"\r\n---\r\nflowchart LR\r\nA --> B', 0), 'Request routing')
  assert.equal(diagramTitle('%% comment\nsequenceDiagram\naccTitle: Queue worker\nA->>B: Send', 0), 'Queue worker')
  assert.equal(diagramTitle('gantt\n  title Request timing', 0), 'Request timing')
  assert.equal(diagramTitle('flowchart LR\nA["Intake"] --> B[Process]', 0), 'Flowchart · Intake')
  assert.equal(diagramTitle('stateDiagram-v2\n[*] --> Ready', 1), 'State diagram 2')
})
