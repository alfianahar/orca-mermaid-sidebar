const leadingMetadata = /^(?:---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n)?(?:\s+|%%\{[\s\S]*?\}%%|%%[^\r\n]*)*/

export function orientDiagram(source: string, direction: string): string {
  if (direction !== 'TD' && direction !== 'LR') return source
  const prefix = leadingMetadata.exec(source)?.[0] ?? ''
  const body = source.slice(prefix.length)
  return prefix + body.replace(/^(flowchart|graph)(?![\w-])(?:[ \t]+(?:TB|TD|BT|RL|LR)\b)?/, `$1 ${direction}`)
}

const diagramKinds = new Map([
  ['flowchart', 'Flowchart'], ['graph', 'Flowchart'], ['sequenceDiagram', 'Sequence diagram'],
  ['stateDiagram', 'State diagram'], ['stateDiagram-v2', 'State diagram'], ['classDiagram', 'Class diagram'],
  ['erDiagram', 'ER diagram'], ['gantt', 'Gantt chart'], ['xychart', 'XY chart'], ['xychart-beta', 'XY chart'],
  ['mindmap', 'Mind map'], ['timeline', 'Timeline'], ['journey', 'User journey'], ['pie', 'Pie chart'],
  ['gitGraph', 'Git graph'], ['sankey-beta', 'Sankey diagram'], ['quadrantChart', 'Quadrant chart']
])

export function diagramTitle(source: string, index: number): string {
  const [prefix = '', frontmatter = ''] = leadingMetadata.exec(source) ?? []
  const body = source.slice(prefix.length)
  const title = /^title:[ \t]*(.+)$/m.exec(frontmatter)?.[1]
    ?? /^[ \t]*(?:accTitle[ \t]*:[ \t]*|title(?:[ \t]*:[ \t]*|[ \t]+))([^\r\n]+)$/m.exec(body)?.[1]
  const cleanTitle = title?.trim().replace(/^(['"])(.*)\1$/, '$2').trim()
  if (cleanTitle && !/^[|>][-+]?\d?$/.test(cleanTitle)) return cleanTitle

  const kind = diagramKinds.get(body.split(/[\s;]/, 1)[0]) ?? 'Mermaid diagram'
  const nodeLabel = kind === 'Flowchart'
    ? /^[ \t]*[\w-]+\["?([^"\]\n]+)"?\]/m.exec(body)?.[1]?.trim()
    : undefined
  return nodeLabel ? `${kind} · ${nodeLabel}` : `${kind} ${index + 1}`
}

export function diagramMarkdown(sources: string[]): string {
  return sources.map((source) => {
    const backticks = [...source.matchAll(/`+/g)].reduce((length, match) => Math.max(length, match[0].length + 1), 3)
    const fence = '`'.repeat(backticks)
    return `${fence}mermaid\n${source}\n${fence}\n`
  }).join('\n')
}
