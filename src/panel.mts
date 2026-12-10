import { openDiagramPreview } from './diagram-preview.mts'
import { diagramMarkdown, diagramTitle, orientDiagram } from './view-options.mts'
import { readTranscriptFile } from './transcript-file.mts'
import type { Preview } from './contracts.mts'
import type { DiagramReply } from './transcript.mts'

declare global {
  var mermaid: {
    initialize(config: Record<string, unknown>): void
    render(id: string, source: string): Promise<{ svg: string }>
  } | undefined
}

const main = document.querySelector('main')!
const session = document.querySelector<HTMLSelectElement>('#session')!
const mode = document.querySelector<HTMLSelectElement>('#mode')!
const diagramStyle = document.querySelector<HTMLSelectElement>('#diagram-style')!
const orientation = document.querySelector<HTMLSelectElement>('#orientation')!
const zoom = document.querySelector<HTMLSelectElement>('#zoom')!
const refreshButton = document.querySelector<HTMLButtonElement>('#refresh')!
const exportButton = document.querySelector<HTMLButtonElement>('#export')!
const historyActions = document.querySelector<HTMLElement>('#history-actions')!
const logInput = document.querySelector<HTMLInputElement>('#session-log')!
const closeLog = document.querySelector<HTMLButtonElement>('#close-log')!
const exportStatus = document.querySelector('#export-status')!
const status = document.querySelector('#status')!
const diagrams = document.querySelector('#diagrams')!
const emptyPreview: Preview = { workspaceId: null, activePanes: [], sessions: [], selectedId: null, diagrams: [], working: false }
let preferredSession = ''
let workspaceId: string | null | undefined
let request: AbortController | undefined
let refreshTimer: number | undefined
let visiblePreview = emptyPreview
let drawVersion = 0
let imageId = 0
let log: { name: string; replies?: DiagramReply[]; error?: string } | undefined
type DiagramCard = { source: string; title: string; disclosure: HTMLDetailsElement; body: HTMLElement; version?: number }
let cards: DiagramCard[] = []
const replyTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function showStatus(message: string): void {
  if (status.textContent !== message) status.textContent = message
}

function centerStateLabels(svg: Element): void {
  svg.querySelectorAll('.node.statediagram-state').forEach((node) => {
    const box = node.querySelector<SVGRectElement>(':scope > rect.label-container')
    const label = node.querySelector<SVGGElement>(':scope > g.label')
    if (!box || !label || label.transform.baseVal.numberOfItems !== 1) return

    // Mermaid sizes simple state boxes equally and offsets labels to the left edge.
    const offset = label.transform.baseVal.getItem(0)
    if (offset.type !== SVGTransform.SVG_TRANSFORM_TRANSLATE) return
    const center = box.x.baseVal.value + box.width.baseVal.value / 2 - offset.matrix.e
    label.querySelectorAll('text > tspan.row').forEach((row) => {
      row.setAttribute('x', String(center))
      row.setAttribute('text-anchor', 'middle')
    })
  })
}

function initializeRenderer(): void {
  const dark = document.documentElement.classList.contains('dark')
  const palette = getComputedStyle(document.documentElement)
  const color = (token: string) => palette.getPropertyValue(token).trim()
  const background = color('--sheet')
  const textColor = color('--ink')
  const lineColor = color('--edge')
  const look = diagramStyle.value
  const fill = color('--accent-wash')
  const accent = color('--accent')
  const themeCSS = look === 'neo'
    ? `.node > :is(rect, polygon, path, circle) { stroke-width: 2.5px; stroke: ${accent}; fill: ${fill}; rx: 14px; }
       .node:nth-child(3n + 2) > :is(rect, polygon, path, circle) { fill: ${dark ? '#23434b' : '#d6f2e9'}; }
       .node:nth-child(3n) > :is(rect, polygon, path, circle) { fill: ${dark ? '#4a333f' : '#ffe4eb'}; }`
    : `.node > polygon { fill: ${fill}; stroke: ${accent}; }`
  globalThis.mermaid?.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    htmlLabels: false,
    maxTextSize: 16_000,
    maxEdges: 300,
    suppressErrorRendering: true,
    theme: 'base',
    look,
    handDrawnSeed: 27,
    themeCSS,
    themeVariables: {
      darkMode: dark,
      fontFamily: look === 'handDrawn' ? 'Comic Sans MS, Chalkboard SE, system-ui, sans-serif' : 'system-ui, sans-serif',
      background,
      textColor,
      primaryColor: color('--node'),
      primaryBorderColor: color('--line'),
      primaryTextColor: textColor,
      lineColor,
      edgeLabelBackground: background,
      noteBkgColor: color('--accent-wash'),
      noteBorderColor: color('--line'),
      noteTextColor: textColor,
      xyChart: {
        backgroundColor: background,
        titleColor: textColor,
        dataLabelColor: textColor,
        legendTextColor: textColor,
        xAxisLabelColor: textColor,
        yAxisLabelColor: textColor,
        xAxisTitleColor: textColor,
        yAxisTitleColor: textColor,
        xAxisTickColor: lineColor,
        yAxisTickColor: lineColor,
        xAxisLineColor: lineColor,
        yAxisLineColor: lineColor,
        plotColorPalette: `${color('--accent')}, ${dark ? '#87d2c2, #f0b894' : '#2a756d, #9a4d30'}`
      }
    }
  })
}

async function drawCard(card: DiagramCard): Promise<void> {
  const { body, disclosure, source, title } = card
  if (!disclosure.open || disclosure.closest('.reply:not([open])') || card.version === drawVersion) return
  const version = card.version = drawVersion
  const figure = document.createElement('figure')
  const caption = document.createElement('figcaption')
  const details = document.createElement('details')
  const summary = document.createElement('summary')
  const code = document.createElement('pre')
  summary.textContent = 'View Mermaid source'
  code.textContent = source
  details.append(summary, code)
  const renderer = globalThis.mermaid
  try {
    if (!renderer) throw new Error('Renderer unavailable')
    const { svg } = await renderer.render(`mermaid-sidebar-${++imageId}`, orientDiagram(source, orientation.value))
    const canvas = document.createElement('div')
    canvas.className = 'diagram-viewport'
    canvas.tabIndex = 0
    canvas.setAttribute('role', 'region')
    canvas.setAttribute('aria-label', `${title} canvas`)
    const image = new Image()
    image.alt = title
    const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
    const stateDiagram = root.getAttribute('aria-roledescription') === 'stateDiagram'
    if (stateDiagram) centerStateLabels(root)
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(stateDiagram ? root.outerHTML : svg)}`
    const width = Number(root.getAttribute('viewBox')?.trim().split(/\s+/)[2])
    image.style.setProperty('--diagram-width', `${Math.ceil(width > 0 ? width : 640)}px`)
    canvas.append(image)
    figure.append(canvas)
    const actions = document.createElement('div')
    actions.className = 'diagram-actions'
    const open = document.createElement('button')
    open.type = 'button'
    open.textContent = 'Open preview'
    open.setAttribute('aria-label', `Open preview for ${title}`)
    open.addEventListener('click', () => openDiagramPreview(image))
    actions.append(open)
    caption.append(actions)
  } catch {
    const error = document.createElement('p')
    error.className = 'render-error'
    error.textContent = renderer ? 'This Mermaid block could not be rendered.' : 'The Mermaid renderer could not be loaded.'
    figure.append(error)
    details.open = true
  }
  caption.append(details)
  figure.append(caption)
  if (version === drawVersion) body.replaceChildren(figure)
}

function redraw(): void {
  drawVersion++
  initializeRenderer()
  for (const card of cards) {
    card.body.replaceChildren()
    void drawCard(card)
  }
}

function showDiagrams(): void {
  const preview = visiblePreview
  const history = mode.value === 'history'
  const replies = log ? log.replies ?? [] : preview.replies?.length ? preview.replies
    : preview.diagrams.length ? [{ diagrams: preview.diagrams }] : []
  const count = replies.reduce((sum, reply) => sum + reply.diagrams.length, 0)
  const countLabel = count === 1 ? '1 diagram' : `${count} diagrams`

  historyActions.hidden = !history
  closeLog.hidden = !log
  session.disabled = Boolean(log)
  refreshButton.disabled = Boolean(log)
  exportButton.disabled = !count
  exportStatus.textContent = ''
  const content = document.createDocumentFragment()
  cards = []
  replies.forEach(({ diagrams: sources, timestamp }, index) => {
    const grid = document.createElement('div')
    grid.className = 'diagram-grid'
    const replyCards = sources.map((source, diagramIndex) => {
      const title = diagramTitle(source, diagramIndex)
      const disclosure = document.createElement('details')
      disclosure.className = 'diagram'
      disclosure.open = diagramIndex === 0
      const summary = document.createElement('summary')
      summary.textContent = title
      const body = document.createElement('div')
      const card = { source, title, disclosure, body }
      disclosure.addEventListener('toggle', () => void drawCard(card))
      disclosure.append(summary, body)
      grid.append(disclosure)
      return card
    })
    cards.push(...replyCards)
    if (!history) {
      content.append(grid)
      return
    }
    const disclosure = document.createElement('details')
    disclosure.className = 'reply'
    disclosure.open = index === 0
    const summary = document.createElement('summary')
    const time = timestamp ? Date.parse(timestamp) : NaN
    const title = Number.isFinite(time) ? replyTime.format(time) : `Mermaid reply ${replies.length - index}`
    const label = sources.length === 1 ? '1 diagram' : `${sources.length} diagrams`
    summary.textContent = `${title} · ${label}`
    disclosure.addEventListener('toggle', () => replyCards.forEach((card) => void drawCard(card)))
    disclosure.append(summary, grid)
    content.append(disclosure)
  })
  diagrams.replaceChildren(content)
  redraw()

  if (log) {
    showStatus(log.error ?? (log.replies ? `${countLabel} · ${log.name}` : `Opening ${log.name}…`))
  } else if (!preview.sessions.length) showStatus('No Codex or Claude Code terminal session found.')
  else if (!preview.selectedId) showStatus('Focus a workspace terminal or choose a session.')
  else if (preview.working && !count) showStatus('Waiting for the agent to finish.')
  else if (history && preview.historyLog === 'limited') showStatus(`${countLabel} · Open the session log to see older replies.`)
  else if (history && preview.historyLog === 'full') showStatus(`${countLabel} · Session log`)
  else if (preview.screen && history) showStatus(count ? `${countLabel} · Visible terminal screen` : 'No readable Mermaid history from Orca. Open the session log to check older replies.')
  else if (!count && preview.screen) showStatus('Scroll to the Mermaid block in the terminal, then refresh.')
  else if (history) showStatus(`${countLabel} · Recent replies from Orca`)
  else if (!count) showStatus('No complete Mermaid block in the recent replies.')
  else {
    const active = preview.sessions.find(({ id }) => id === preview.selectedId)
    showStatus(!preferredSession && active ? `${countLabel} · ${active.label}` : countLabel)
  }
}

function showPreview(preview: Preview): void {
  session.replaceChildren(
    new Option('Follow active terminal', ''),
    ...preview.sessions.map(({ id, label }) => new Option(label, id))
  )
  if (!preview.sessions.some(({ id }) => id === preferredSession)) preferredSession = ''
  session.value = preferredSession

  const changed = preview.selectedId !== visiblePreview.selectedId
    || JSON.stringify(preview.diagrams) !== JSON.stringify(visiblePreview.diagrams)
    || JSON.stringify(preview.replies) !== JSON.stringify(visiblePreview.replies)
    || preview.historyLog !== visiblePreview.historyLog
    || preview.working !== visiblePreview.working || preview.screen !== visiblePreview.screen
    || JSON.stringify(preview.sessions) !== JSON.stringify(visiblePreview.sessions)
  visiblePreview = preview
  if (changed) {
    showDiagrams()
  }
}

async function refresh(focusOnly = false): Promise<void> {
  if (log) return
  window.clearTimeout(refreshTimer)
  refreshTimer = undefined
  request?.abort()
  const next = new AbortController()
  request = next
  try {
    const preview = await orca.plugin.request('preview', {
      sessionId: preferredSession,
      workspaceId: workspaceId ?? null,
      activePanes: visiblePreview.activePanes ?? [],
      previousWorkspaceId: visiblePreview.workspaceId ?? null,
      previousSelectedId: visiblePreview.selectedId,
      focusOnly,
      history: mode.value === 'history'
    }, { signal: next.signal })
    if (next.signal.aborted || !preview) return
    showPreview(preview)
  } catch (error) {
    if (!next.signal.aborted) showStatus(error instanceof Error ? error.message : 'Could not load terminal replies.')
  } finally {
    if (request === next) request = undefined
  }
}

session.addEventListener('change', () => {
  preferredSession = session.value
  void refresh()
})
refreshButton.addEventListener('click', () => void refresh())
mode.addEventListener('change', () => {
  log = undefined
  visiblePreview = { ...visiblePreview, diagrams: [], replies: undefined, historyLog: undefined }
  showDiagrams()
  void refresh()
})
document.querySelector('#open-log')!.addEventListener('click', () => logInput.click())
logInput.addEventListener('change', async () => {
  const file = logInput.files?.[0]
  logInput.value = ''
  if (!file) return
  request?.abort()
  const opening: NonNullable<typeof log> = { name: file.name }
  log = opening
  showDiagrams()
  try {
    const replies = await readTranscriptFile(file)
    if (replies) opening.replies = replies
    else opening.error = 'Choose a Codex or Claude Code session log (.jsonl).'
  } catch {
    opening.error = 'Could not read this session log.'
  }
  if (log === opening) showDiagrams()
})
closeLog.addEventListener('click', () => {
  log = undefined
  showDiagrams()
  document.querySelector<HTMLButtonElement>('#open-log')!.focus()
  void refresh()
})
orientation.addEventListener('change', redraw)
diagramStyle.addEventListener('change', redraw)
zoom.addEventListener('change', () => {
  main.toggleAttribute('data-fit', !zoom.value)
  main.style.setProperty('--diagram-zoom', zoom.value || '1')
})
exportButton.addEventListener('click', async () => {
  try {
    const sources = cards.map(({ source }) => orientDiagram(source, orientation.value))
    const result = await orca.files?.saveAs({
      suggestedName: 'mermaid-diagrams.md',
      mimeType: 'text/markdown',
      data: diagramMarkdown(sources)
    })
    if (result?.status === 'saved') exportStatus.textContent = 'Markdown saved.'
    if (!result) exportStatus.textContent = 'Saving Markdown requires Orca Desktop.'
  } catch {
    exportStatus.textContent = 'Could not save the Markdown file.'
  }
})
orca.on('workspace.changed', ({ context }) => {
  const nextWorkspace = context?.workspaceId ?? null
  if (workspaceId !== nextWorkspace) {
    workspaceId = nextWorkspace
    preferredSession = ''
    visiblePreview = emptyPreview
    if (!log) showDiagrams()
  }
  void refresh()
})
orca.on('agent.status.changed', (event) => {
  const currentWorkspace = workspaceId ?? visiblePreview.workspaceId
  if (preferredSession && event.paneKey !== preferredSession) return
  if (!preferredSession && currentWorkspace && event.workspaceId !== currentWorkspace && event.workspaceListId !== currentWorkspace) return
  if ((event.mainAgent?.state ?? event.state) !== 'done') return
  window.clearTimeout(refreshTimer)
  refreshTimer = window.setTimeout(() => void refresh(), 750)
})
orca.on('theme', redraw)
// shortcut: the host has no terminal focus event, check the visible layout while following.
setInterval(() => {
  if (!document.hidden && !preferredSession && !request && !refreshTimer) void refresh(true)
}, 2000)
showDiagrams()
void refresh()
