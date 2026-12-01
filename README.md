# Mermaid Sidebar for Orca

Preview Mermaid diagrams from Codex and Claude Code terminal replies in Orca's right sidebar. Render diagrams locally with flowchart orientation, fixed zoom, fit-to-panel, and Markdown export.

![Mermaid Sidebar with two flowcharts from a sample terminal session](media/preview.png)

[Request timing (Gantt)](media/timing.png) · [Latency over time (XY chart)](media/latency.png) · [Sequence diagram](media/sequence.png)

## Install

Requires Orca Desktop 1.4.262 or later with the Orca CLI registered. On Linux outside Orca, use `orca-ide` in place of `orca`.

```sh
orca plugin install alfianahar/orca-mermaid-sidebar@v0.2.1
```

Review the access Orca displays. If you approve it, rerun the exact command with the fingerprint Orca prints. Open **Mermaid Sidebar** in the right sidebar, or run:

```sh
orca plugin open alfianahar.mermaid-sidebar
```

## Use the sidebar

- Ask Codex or Claude Code for a fenced Markdown code block with the `mermaid` language.
- **Follow active terminal** uses the active tab and pane in the reported workspace. In split layouts Orca reports one active tab per group. The sidebar follows a detected tab change and retains its selection when more than one active tab is reported. Choose a session manually to pin it or select a session in another local workspace.
- **Flowchart layout** lets you keep the original direction or render flowcharts top to bottom or left to right. Other diagram types keep their original layout.
- **Diagram zoom** offers **Fit panel** and fixed scales from 100% to 200%. At a fixed scale, widening the sidebar reveals more of the diagram without enlarging its text. Scroll inside the diagram when it is wider than the sidebar.
- **Save Markdown** saves a snapshot of the current diagrams. To view it in Floating Workspace, paste the saved Markdown into one of its Markdown tabs. Orca 1.4.262 hosts the live plugin panel in the right sidebar.

## Access and data

The worker reads session metadata, active tab layout and the selected terminal's transcript through the local Orca CLI. It uses the visible terminal screen when it cannot find Mermaid blocks in the transcript. If a screen-only diagram has scrolled away, bring it into view and click **Refresh**. The renderer receives the extracted Mermaid blocks, and the plugin makes no network requests or stores conversation history. The trusted worker runs with your OS account's permissions.

The preview supports Codex and Claude Code sessions reported by the local Orca runtime. It displays up to eight diagrams from the most recent reply with Mermaid among the last 30 transcript entries.

## Development

Orca loads the TypeScript panel and worker directly. Node.js 22.18 or newer runs the tests, and the compiler and Node typings are development dependencies.

```sh
npm ci
orca plugin types .
npm run typecheck
npm test
orca plugin validate .
orca plugin dev load .
```

The renderer is the unmodified browser distribution from [Mermaid 12.4.0](https://www.npmjs.com/package/mermaid/v/12.4.0). See [the bundled license](vendor/MERMAID-LICENSE).
