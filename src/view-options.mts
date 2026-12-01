export function orientDiagram(source: string, direction: string): string {
  if (direction !== 'TD' && direction !== 'LR') return source
  const prefix = /^(?:---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n)?(?:\s+|%%\{[\s\S]*?\}%%|%%[^\r\n]*)*/.exec(source)?.[0] ?? ''
  const body = source.slice(prefix.length)
  return prefix + body.replace(/^(flowchart|graph)(?![\w-])(?:[ \t]+(?:TB|TD|BT|RL|LR)\b)?/, `$1 ${direction}`)
}

export function diagramMarkdown(sources: string[]): string {
  return sources.map((source) => {
    const backticks = [...source.matchAll(/`+/g)].reduce((length, match) => Math.max(length, match[0].length + 1), 3)
    const fence = '`'.repeat(backticks)
    return `${fence}mermaid\n${source}\n${fence}\n`
  }).join('\n')
}
