export function activePaneKeys(node) {
  if (node?.type === 'split') return [...activePaneKeys(node.first), ...activePaneKeys(node.second)]
  const tab = node?.tabs?.find(({ tabId }) => tabId === node.activeTabId)
  return tab?.activeLeafId ? [`${tab.tabId}:${tab.activeLeafId}`] : []
}

export function followActiveAgent(agents, panes, previousPanes, previousId) {
  const active = agents.filter(({ paneKey }) => panes.includes(paneKey))
  // A tab change within a split is observable even though Orca doesn't expose the focused split.
  if (previousPanes.length) {
    const changed = active.find(({ paneKey }) => !previousPanes.includes(paneKey))
    if (changed) return changed
  }
  return active.find(({ paneKey }) => paneKey === previousId) ?? active[0]
}
