import { diagramsFromMarkdown } from './transcript.mts'
import type { DiagramReply } from './transcript.mts'

type Message = {
  type?: string
  role?: string
  content?: { type?: string; text?: string }[]
}

type LogRecord = {
  type?: string
  timestamp?: string
  sessionId?: string
  isSidechain?: boolean
  message?: Message
  payload?: Message
}

export async function readTranscriptFile(file: Blob, signal?: AbortSignal): Promise<DiagramReply[] | null> {
  const replies: DiagramReply[] = []
  let recognized = false
  function readLine(line: string): void {
    let record: LogRecord | null
    try {
      record = JSON.parse(line)
    } catch {
      // An agent can still be writing the final record when the file is picked.
      return
    }
    if (!record) return
    const claude = typeof record.sessionId === 'string' && (record.type === 'user' || record.type === 'assistant')
    const codex = record.type === 'response_item' && record.payload?.type === 'message'
    recognized ||= claude || codex || record.type === 'session_meta'
    const message = claude && record.type === 'assistant' && !record.isSidechain ? record.message : codex ? record.payload : null
    if (message?.role !== 'assistant' || !Array.isArray(message.content)) return
    const textType = codex ? 'output_text' : 'text'
    const markdown = message.content.flatMap((block) =>
      block?.type === textType && typeof block.text === 'string' ? [block.text] : []
    ).join('\n')
    const diagrams = diagramsFromMarkdown(markdown, Infinity)
    if (diagrams.length) replies.push({ diagrams, timestamp: record.timestamp })
  }

  const reader = file.stream().pipeThrough(new TextDecoderStream(), { signal }).getReader()
  let pending = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      const lines = (pending + value).split('\n')
      pending = lines.pop()!
      for (const line of lines) readLine(line)
    }
    if (pending) readLine(pending)
  } finally {
    reader.releaseLock()
  }
  return recognized ? replies.reverse() : null
}
