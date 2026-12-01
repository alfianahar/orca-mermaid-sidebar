export type LayoutNode =
  | { type: 'split'; first: LayoutNode; second: LayoutNode }
  | { type: 'group'; activeTabId: string | null; tabs: { tabId: string; activeLeafId?: string | null }[] }

export function activePaneKeys(node?: LayoutNode): string[] {
  if (node?.type === 'split') return [...activePaneKeys(node.first), ...activePaneKeys(node.second)]
  const tab = node?.tabs?.find(({ tabId }) => tabId === node.activeTabId)
  return tab?.activeLeafId ? [`${tab.tabId}:${tab.activeLeafId}`] : []
}

export function followActiveAgent<T extends { paneKey?: string | null }>(
  agents: T[], panes: string[], previousPanes: string[], previousId?: string | null
): T | undefined {
  const active = agents.filter(({ paneKey }) => paneKey && panes.includes(paneKey))
  // A tab change within a split is observable even though Orca doesn't expose the focused split.
  if (previousPanes.length) {
    const changed = active.find(({ paneKey }) => paneKey && !previousPanes.includes(paneKey))
    if (changed) return changed
  }
  return active.find(({ paneKey }) => paneKey === previousId) ?? active[0]
}
