import { diagramMarkdown, orientDiagram } from './view-options.mjs'

const main = document.querySelector('main')
const session = document.querySelector('#session')
const orientation = document.querySelector('#orientation')
const zoom = document.querySelector('#zoom')
const exportButton = document.querySelector('#export')
const exportStatus = document.querySelector('#export-status')
const status = document.querySelector('#status')
const diagrams = document.querySelector('#diagrams')
let preferredSession = ''
let workspaceId
let request
let refreshTimer
let visiblePreview = { selectedId: null, diagrams: [] }
let drawVersion = 0
let imageId = 0

function showStatus(message) {
  if (status.textContent !== message) status.textContent = message
}

async function draw(sources) {
  const version = ++drawVersion
  const figures = document.createDocumentFragment()
  const renderer = globalThis.mermaid
  const dark = document.documentElement.classList.contains('dark')
  renderer?.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    htmlLabels: false,
    maxTextSize: 16_000,
    maxEdges: 300,
    suppressErrorRendering: true,
    theme: 'base',
    look: 'classic',
    themeVariables: {
      darkMode: dark,
      fontFamily: 'system-ui, sans-serif',
      primaryColor: dark ? '#2d2c40' : '#f7f6ef',
      primaryBorderColor: dark ? '#c7c2ff' : '#343347',
      primaryTextColor: dark ? '#fbfaf5' : '#1d1d28',
      lineColor: dark ? '#ece9ff' : '#343347',
      edgeLabelBackground: dark ? '#222332' : '#eeedf6'
    }
  })

  for (const [index, source] of sources.entries()) {
    if (version !== drawVersion) return
    const figure = document.createElement('figure')
    const caption = document.createElement('figcaption')
    const details = document.createElement('details')
    const summary = document.createElement('summary')
    const code = document.createElement('pre')
    const label = sources.length === 1 ? 'Mermaid diagram' : `Mermaid diagram ${index + 1}`
    summary.textContent = 'View Mermaid source'
    code.textContent = source
    details.append(summary, code)
    caption.append(details)

    try {
      if (!renderer) throw new Error('Renderer unavailable')
      const { svg } = await renderer.render(`mermaid-sidebar-${++imageId}`, orientDiagram(source, orientation.value))
      const canvas = document.createElement('div')
      canvas.className = 'diagram-viewport'
      canvas.tabIndex = 0
      canvas.setAttribute('role', 'region')
      canvas.setAttribute('aria-label', `${label} canvas`)
      const image = new Image()
      image.alt = label
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
      const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
      const width = Number(root.getAttribute('viewBox')?.trim().split(/\s+/)[2])
      image.style.setProperty('--diagram-width', `${Math.ceil(width > 0 ? width : 640)}px`)
      canvas.append(image)
      figure.append(canvas)
    } catch {
      const error = document.createElement('p')
      error.className = 'render-error'
      error.textContent = renderer ? 'This Mermaid block could not be rendered.' : 'The Mermaid renderer could not be loaded.'
      figure.append(error)
      details.open = true
    }

    figure.append(caption)
    figures.append(figure)
  }

  if (version === drawVersion) diagrams.replaceChildren(figures)
}

function showPreview(preview) {
  session.replaceChildren(
    new Option('Follow active terminal', ''),
    ...preview.sessions.map(({ id, label }) => new Option(label, id))
  )
  if (!preview.sessions.some(({ id }) => id === preferredSession)) preferredSession = ''
  session.value = preferredSession

  const changed = preview.selectedId !== visiblePreview.selectedId
    || JSON.stringify(preview.diagrams) !== JSON.stringify(visiblePreview.diagrams)
  visiblePreview = preview
  exportButton.disabled = !preview.diagrams.length
  if (changed) {
    exportStatus.textContent = ''
    diagrams.replaceChildren()
    void draw(preview.diagrams)
  }

  if (!preview.sessions.length) showStatus('No Codex or Claude Code terminal session found.')
  else if (!preview.selectedId) showStatus('Focus a workspace terminal or choose a session.')
  else if (preview.working && !preview.diagrams.length) showStatus('Waiting for the agent to finish.')
  else if (!preview.diagrams.length && preview.screen) showStatus('Scroll to the Mermaid block in the terminal, then refresh.')
  else if (!preview.diagrams.length) showStatus('No complete Mermaid block in the recent replies.')
  else {
    const active = preview.sessions.find(({ id }) => id === preview.selectedId)
    const count = preview.diagrams.length === 1 ? '1 diagram' : `${preview.diagrams.length} diagrams`
    showStatus(!preferredSession && active ? `${count} · ${active.label}` : count)
  }
}

async function refresh(focusOnly = false) {
  clearTimeout(refreshTimer)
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
      focusOnly
    }, { signal: next.signal })
    if (next.signal.aborted || !preview) return
    showPreview(preview)
  } catch (error) {
    if (!next.signal.aborted) showStatus(error.message || 'Could not load terminal replies.')
  } finally {
    if (request === next) request = undefined
  }
}

session.addEventListener('change', () => {
  preferredSession = session.value
  void refresh()
})
document.querySelector('#refresh').addEventListener('click', () => void refresh())
orientation.addEventListener('change', () => void draw(visiblePreview.diagrams))
zoom.addEventListener('change', () => {
  main.toggleAttribute('data-fit', !zoom.value)
  main.style.setProperty('--diagram-zoom', zoom.value || '1')
})
exportButton.addEventListener('click', async () => {
  try {
    const sources = visiblePreview.diagrams.map((source) => orientDiagram(source, orientation.value))
    const result = await orca.files.saveAs({
      suggestedName: 'mermaid-diagrams.md',
      mimeType: 'text/markdown',
      data: diagramMarkdown(sources)
    })
    if (result.status === 'saved') exportStatus.textContent = 'Markdown saved.'
  } catch {
    exportStatus.textContent = 'Could not save the Markdown file.'
  }
})
orca.on('workspace.changed', ({ context }) => {
  const nextWorkspace = context?.workspaceId ?? null
  if (workspaceId !== nextWorkspace) {
    workspaceId = nextWorkspace
    preferredSession = ''
    exportButton.disabled = true
    diagrams.replaceChildren()
    drawVersion++
    visiblePreview = { selectedId: null, diagrams: [] }
  }
  void refresh()
})
orca.on('agent.status.changed', (event) => {
  const currentWorkspace = workspaceId ?? visiblePreview.workspaceId
  if (preferredSession && event.paneKey !== preferredSession) return
  if (!preferredSession && currentWorkspace && event.workspaceId !== currentWorkspace && event.workspaceListId !== currentWorkspace) return
  if ((event.mainAgent?.state ?? event.state) !== 'done') return
  clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => void refresh(), 750)
})
orca.on('theme', () => void draw(visiblePreview.diagrams))
// shortcut: the host has no terminal focus event, check the visible layout while following.
setInterval(() => {
  if (!document.hidden && !preferredSession && !request && !refreshTimer) void refresh(true)
}, 2000)
void refresh()
