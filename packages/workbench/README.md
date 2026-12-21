# React UI Workbench

See, inspect and edit `@wonderlandengine/react-ui` components while they are rendered by
Wonderland Engine itself: the same runtime, materials, fonts and Yoga layout as your game,
not an HTML imitation.

- **Stories**: render one component at a time with mock data, without playing to the
  point in the game where it appears.
- **Inspector**: component tree, layout boxes drawn over the canvas, pick a component by
  clicking it, live-edit props and `useState` values.
- **Back to code**: jump to the JSX that created a component, and write an edited
  literal prop (`fontSize={24}`) back into the source file.
- **VS Code**: the same workbench in a panel beside the editor, with a _Preview_ link
  above every story (`tools/vscode-react-ui-workbench`).
- **Wonderland Editor**: a plugin that puts a picture of each world-space UI in the
  scene view, at its real size, so you can place it (a note on a door, a sign).

## Quick start

The workbench needs a packaged project (Wonderland Editor's _Package_, or
`wonderland-editor --package`): it serves the runtime, scene and assets from there and
replaces only the JavaScript bundle.

```sh
npm i -D @wonderlandengine/react-ui-workbench playwright-core
npx react-ui-workbench --deploy deploy --entry js/index.js
```

Open the printed URL. Options can also live in `react-ui-workbench.json` in the project
root (see `examples/demo/react-ui-workbench.json`):

| Option    | Default       | Meaning                                                  |
| --------- | ------------- | -------------------------------------------------------- |
| `deploy`  | `deploy`      | Packaged project (has `index.html`)                      |
| `entry`   | `js/index.js` | The project's application entry point                    |
| `stories` | `["js"]`      | Folders searched for `*.ui.tsx`                          |
| `port`    | `5180`        | `0` picks a free port                                    |
| `editor`  | `vscode`      | URL scheme for _open in editor_ (`vscode-insiders`, ...) |

In this repository: package `examples/demo/ReactUi_screenspace.wlp`, then
`npm run workbench`.

Use a **screen-space** project for stories: the UI root then spans the canvas, and the
canvas size menu shows the UI at different resolutions. A world-space project works too;
the stories then render on the panel in the scene.

## Stories: how a UI gets its data

A UI usually needs data (inventory, quest state, text) and context (providers, the
component's materials). The workbench solves this the way Storybook, Ladle and React
Cosmos do: **components get their data through props, and a story supplies mock props**.
A story file sits next to the component:

```tsx
// js/ui/door-note.ui.tsx
import {DoorNote} from './door-note.js';

export default {title: 'Door note', component: DoorNote};

export const Locked = {args: {title: 'Locked', text: 'Find the key.', locked: true}};
export const Open = {args: {title: 'Storage', text: 'Rope.', locked: false}};
```

- `args` show up as editable fields: change text, numbers, colors and booleans and see
  the UI re-layout immediately. JSON fields edit arrays and objects (an inventory list).
- `render(args, {root})` renders anything, for components that need more than props.
  `root` is the scene's `ReactUiBase` component, e.g. to pass its editor properties.
- `decorators: [(story, args) => <GameState.Provider value={mock}>{story()}</GameState.Provider>]`
  wraps a story in providers, for components that read global state through context.
- `layout: 'fill'` gives the story the whole root instead of centering it.

The practical rule for UI code: **keep components pure** (data in through props or
context, events out through callbacks), and fetch or subscribe to game state in a thin
container component. The pure part is then previewable with any data, including edge
cases that are hard to reach in the game (empty inventory, 40-character names).

Types for story files are in `@wonderlandengine/react-ui-workbench` (`Meta`, `Story`).

## Inspector

- **Pick** (or `I`): hover the canvas to highlight a component, click to select it.
- **Bounds**: outline every layout box, to see paddings, gaps and overflow.
- **Components**: the tree of components the story rendered; **Host nodes** also shows
  the `container`/`roundedRectangle`/`text3d` nodes Yoga lays out.
- **Props / State**: edit values live (React DevTools' own `overrideProps` /
  `overrideHookState`). An edit lasts until the parent re-renders; **Remount** drops all.
- **⤓** writes the current value into the JSX where the element is written. Only literal
  values are replaced; a computed prop (`color={locked ? a : b}`) is left for you.
- The source link opens the file at that line in your editor.

Saving a file rebuilds and reloads the page; the story, its edited args and the selection
come back.

React DevTools (browser extension or `npx react-devtools`) also works with the workbench
and with any development build of a project.

## VS Code

`tools/vscode-react-ui-workbench` is a VS Code extension: _React UI: Open React UI
Workbench_ starts the server for the project of the open file and shows it in a panel;
story files get a **▶ Preview in Wonderland** link above each story; _open in editor_
jumps to the line in the same window. Install it from the folder (`code
--install-extension` after `npx @vscode/vsce package`, or _Developer: Install Extension
from Location..._).

## Wonderland Editor: UI previews in the scene view

Wonderland Editor does not run component code, so it cannot show a React UI. The
workbench's editor plugin shows a stand-in instead:

1. Install the workbench in the project as a dev dependency
   (`npm i -D <path-to>/packages/workbench`), then in _Views > Plugins_ check **Enable
   plugins for this project** and **React UI Previews**.
2. Click **Update previews**. The plugin packages the project, renders it headless
   (`react-ui-workbench capture`, with the installed Edge or Chrome), photographs every
   world-space UI head-on on a transparent background, and adds a textured quad named
   `react-ui-preview` under each UI object, at the UI's size and position.
3. Move, rotate and scale the UI object; the preview follows. With **Update after
   packaging** the previews refresh whenever the project is packaged.

`ReactUiBase` removes `react-ui-preview` children when it starts, so the stand-ins never
show in the game. With **Strip previews from packages** (on by default) the plugin also
deletes them just before the Editor packages and recreates them, as they were, right
after, so they stay out of the package. With it off, **Remove previews** before a
release build: until then they are packaged, and a UI that starts inactive shows its
picture until it is activated. UI objects are matched by name path; give them unique
names.

The Editor runs plugins in its own Node.js 18, which Playwright does not support, so the
capture runs as a separate process with Node.js 20 or newer: `node` from PATH, or the
executable in the `REACT_UI_WORKBENCH_NODE` environment variable. Its output goes to the
Editor's log, prefixed `[react-ui-previews]`.

`react-ui-workbench capture --deploy <dir> --entry <file> --out <dir>` runs the capture
alone and writes `<object path>.png` and `manifest.json`.

## Limits

- Needs a packaged project; after changing scene, materials or fonts, package again.
  Component code changes don't need packaging.
- Write-back handles literal props on elements written as JSX; it does not move
  elements, add children or edit styles kept in variables.
- Pick and bounds use the Yoga layout boxes. Content drawn outside its box (text
  overflow) is not pickable.
- The Editor plugin and VS Code extension are prototypes; see the repository's notes.
