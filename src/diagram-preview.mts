const dialog = document.querySelector<HTMLDialogElement>('#diagram-preview')!
const title = document.querySelector('#preview-title')!
const canvas = document.querySelector<HTMLElement>('#preview-canvas')!
const image = document.querySelector<HTMLImageElement>('#preview-image')!
const zoom = document.querySelector('#preview-zoom')!
const fullscreen = document.querySelector<HTMLButtonElement>('#preview-fullscreen')!
const status = document.querySelector('#preview-status')!

let x = 0
let y = 0
let scale = 1
let drag: { id: number; x: number; y: number } | undefined
let ownsFullscreen = false

function update(): void {
  image.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
  zoom.textContent = `${Math.round(scale * 100)}%`
}

function fit(): void {
  x = 0
  y = 0
  scale = 1
  update()
}

function zoomBy(factor: number): void {
  scale = Math.max(0.25, Math.min(5, scale * factor))
  update()
}

export function openDiagramPreview(source: HTMLImageElement): void {
  title.textContent = source.alt
  image.alt = source.alt
  image.src = source.src
  fullscreen.hidden = !document.fullscreenEnabled || Boolean(document.fullscreenElement)
  status.textContent = ''
  fit()
  dialog.showModal()
}

document.querySelector('#preview-in')!.addEventListener('click', () => zoomBy(1.25))
document.querySelector('#preview-out')!.addEventListener('click', () => zoomBy(0.8))
document.querySelector('#preview-fit')!.addEventListener('click', fit)
fullscreen.addEventListener('click', async () => {
  try {
    await document.documentElement.requestFullscreen()
    if (dialog.open) ownsFullscreen = true
    else await document.exitFullscreen()
  } catch {
    status.textContent = 'Full screen is unavailable in this Orca view.'
  }
  fullscreen.hidden = true
})
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) ownsFullscreen = false
  if (dialog.open) fullscreen.hidden = !document.fullscreenEnabled || Boolean(document.fullscreenElement)
})
dialog.addEventListener('close', () => {
  if (ownsFullscreen && document.fullscreenElement === document.documentElement) void document.exitFullscreen().catch(() => {})
  ownsFullscreen = false
  image.removeAttribute('src')
})

canvas.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0) return
  drag = { id: event.pointerId, x: event.clientX - x, y: event.clientY - y }
  canvas.setPointerCapture(event.pointerId)
  canvas.toggleAttribute('data-dragging', true)
})
canvas.addEventListener('pointermove', (event) => {
  if (drag?.id !== event.pointerId) return
  x = event.clientX - drag.x
  y = event.clientY - drag.y
  update()
})
canvas.addEventListener('lostpointercapture', (event) => {
  if (drag?.id !== event.pointerId) return
  drag = undefined
  canvas.toggleAttribute('data-dragging', false)
})

const arrowMotion = new Map([
  ['ArrowLeft', [-32, 0]], ['ArrowRight', [32, 0]], ['ArrowUp', [0, -32]], ['ArrowDown', [0, 32]]
])
canvas.addEventListener('keydown', (event) => {
  const motion = arrowMotion.get(event.key)
  if (!motion || event.altKey || event.ctrlKey || event.metaKey) return
  event.preventDefault()
  x += motion[0]
  y += motion[1]
  update()
})
