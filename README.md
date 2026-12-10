# Mermaid Sidebar for Orca

Preview Mermaid diagrams from Codex and Claude Code terminal replies in Orca's right sidebar. Browse session history, choose a diagram style, and explore diagrams in an expanded canvas.

![Mermaid Sidebar cover with a colorful flowchart](media/cover.png)

[Sidebar](media/preview.png) · [Expanded preview](media/expanded-preview.png) · [Request timing (Gantt)](media/timing.png) · [Latency over time (XY chart)](media/latency.png) · [Sequence diagram](media/sequence.png)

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
- **Latest** shows the newest reply with Mermaid. **History** lists Mermaid replies in the selected conversation, newest first. Open a reply to render its diagrams. When Orca links the local terminal to its session log, History reads that log directly. Otherwise it uses up to 100 recent entries from Orca, which may shorten older replies.
- If the log is unavailable automatically or the sidebar only shows part of a large history, use **Copy log path** in Orca's **Agent Session History** for that conversation. In Mermaid Sidebar, switch to **History** and choose **Open session log…** to open that `.jsonl` file. **Back to live session** resumes the terminal preview.
- **Flowchart layout** lets you keep the original direction or render flowcharts top to bottom or left to right. Other diagram types keep their original layout.
- **Diagram style** offers **Technical**, **Sketch**, and **Cartoon**. Which shapes change depends on the diagram type and its Mermaid configuration.
- Each diagram has a collapsible title. The sidebar uses titles from Mermaid frontmatter, `accTitle`, or the diagram's `title` line when available.
- **Open preview** fills the sidebar with a blurred backdrop. Drag the canvas or focus it and use the arrow keys. Use the zoom controls, **Fit** to reset, and **Close** or `Esc` to return. **Full screen** is available when the host permits it.
- **Diagram zoom** offers **Fit panel** and fixed scales from 100% to 200%. At a fixed scale, widening the sidebar reveals more of the diagram without enlarging its text. Scroll inside the diagram when it is wider than the sidebar.
- **Save Markdown** saves a snapshot of the current diagrams. To view it in Floating Workspace, paste the saved Markdown into one of its Markdown tabs. Orca 1.4.262 hosts the live plugin panel in the right sidebar.

## Access and data

The worker reads session metadata, active tab layout and the selected terminal's recent transcript through the local Orca CLI. For a longer history it uses Orca's local hook records to locate the exact session log and reads it in read-only mode. It uses the visible terminal screen when it cannot find Mermaid blocks in the transcript. If a screen-only diagram has scrolled away, bring it into view and click **Refresh**. Session logs you open are read in the panel. The renderer receives the extracted Mermaid blocks, and the plugin makes no network requests or stores conversation history. The trusted worker runs with your OS account's permissions.

The preview supports Codex and Claude Code sessions reported by the local Orca runtime. Latest mode displays up to eight diagrams from the most recent reply with Mermaid. The renderer accepts Mermaid blocks up to 16,000 characters.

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
