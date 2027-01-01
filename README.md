# React-based UI in Wonderland Engine

[![Build & Test](https://github.com/WonderlandEngine/wonderland-react-ui/actions/workflows/npm-build.yml/badge.svg)](https://github.com/WonderlandEngine/wonderland-react-ui/actions/workflows/npm-build.yml)
[![NPM Package][npm]](https://www.npmjs.com/package/@wonderlandengine/react-ui)
[![NPM Downloads][npm-downloads]](https://img.shields.io/npm/dw/@wonderlandengine/react-ui)
[![Discord][discord]](https://discord.wonderlandengine.com)

Performant react-based 3D UI. Write your UI code with declarative React-based Syntax and render to
[Wonderland Engine](https://wonderlandengine.com/) at the speed of light.

[Live Example](https://wonderlandengine.github.io/wonderland-react-ui)

![demo-gif](https://github.com/WonderlandEngine/wonderland-react-ui/blob/main/images/react-ui-image-small.gif)

## Setup

1. Ensure you are using Wonderland Editor 1.2+

2. Ensure your project `tsconfig.json` includes:
```json
{
  "compilerOptions": {
    "jsx": "react"
  }
}
```
3. Ensure you have `--bundle` in "Views > Project Settings > esbuildFlagsEditor"

### Pipelines

You need three pipelines:

### UI Text

A `Text` pipeline with the following Depth settings:

![pipeline-settings-text](https://github.com/WonderlandEngine/wonderland-react-ui/blob/main/images/pipeline-settings-text.png)

### UI Color

A `Flat` pipeline with the following Depth settings:

![pipeline-settings](https://github.com/WonderlandEngine/wonderland-react-ui/blob/main/images/pipeline-settings.png)

### UI Color Textured

A copy of `UI Color`, with the `TEXTURED` feature enabled.


## Production Notes

Make sure to add `--minify` in your `esbuildFlags` when building production applications.

## State

This library is in an early development stage. It has nowhere near the widget library you would expect from
a complete component library nor API stability to ensure that future versions do not require changes to your code.

We are grateful for contributions!

## Browser tests

Playwright runs each packaged demo project (perspective and orthographic, world and screen space,
and world space with PhysX) in headless Chromium with software WebGL. It
clicks **Add Item** and **Remove** on the canvas and checks Wonderland's live scene, including
repeated additions and preserving the other list items when removing one. There are no engine
mocks, fixed click coordinates, or headset requirements. These tests cover desktop interactions,
not WebXR input.

Visual regression tests compare the rendered canvas with the baselines in
`test/e2e/__screenshots__`. SwiftShader renders the canvas in software, so one set of baselines is
shared by every OS. Up to 100 pixels may differ, which is enough for anti-aliasing noise but not
for a changed widget. When a visual change is intended, review the new images and commit them:

```sh
npm run test:e2e:update
```

The tests hide the HTML VR button and briefly resize the viewport before capturing. Under
SwiftShader, Wonderland keeps showing its loading screen until the canvas is resized; hardware
GPUs aren't affected.

From the repository root, with Node.js 20+ and a signed-in Wonderland Editor installed:

```sh
npm ci
npm run build
npm --prefix examples/demo ci
npm --prefix examples/demo run build:wl
npx playwright install chromium
npm run test:e2e
```

`build:wl` packages all projects; `build:wl:<name>` packages one, and Playwright tests whichever
are packaged (`--project=<name>` picks one). Rebuild React UI and repackage after changing source. If the CLI can't find the
Editor, set `WONDERLAND_EDITOR_PATH` to its executable. On Linux, use
`npx playwright install --with-deps chromium` to install browser system dependencies too.

Only packaging needs the Editor. To test an existing package, set `WLE_DEPLOY_DIR` to the
directory containing its `index.html` (and `WLE_PROJECT` to its name if it isn't `worldspace`)
and run Playwright. The GitHub Pages workflow does this
with the artifact from its existing Wonderland packaging job and only deploys if the test passes.

### Reproducing a bug with TSX

Package the scenes once. For scenario tests, Playwright intercepts the request for the project's
`ReactUi_<name>-bundle.js` and serves an in-memory esbuild bundle from the editor's
`entries/<name>/index.js`.
It substitutes a test component for the `ReactUi` registration and imports React UI from
the workspace source. The browser still loads the packaged API, runtime, scene, and materials.
No test code is added to the deployed example.

1. Add `test/e2e/scenarios/my-bug.tsx` following `issue-22.tsx`. Export `const ReactUi =
   scenario(MyComponent)` to inherit the scene's component properties and material context.
2. In `test/e2e/scenarios.spec.ts`, call `await openScenario(page, 'my-bug', 'Initial label')`,
   then use `clickSceneLabel` and `readScene` to exercise and inspect the live UI.
3. Run `npm run test:e2e -- scenarios.spec.ts`. TSX and renderer edits need no editor
   rebuild. Repackage when changing scene assets or editor configuration.

The [issue 22](https://github.com/WonderlandEngine/wonderland-react-ui/issues/22) scenario
checks that text alignment updates correctly when switching between branches.

## Components

The following widgets/components are currently available:

### MaterialContext.Provider

The ReactUIBase needs to know which materials/pipelines you would like to use as a base to create texts and panels.
This material will be cloned and its color updated based on the color properties of each component:

```ts
const materials: {
    panelMaterial?: Material | null;
    panelMaterialTextured?: Material | null;
    textMaterial?: Material | null;
};
```

Pass this as context to your app code:

```jsx
<MaterialContext.Provider value={materials}>
    {/* You app code */}
</MaterialContext.Provider>
```

`ReactUiBase` has these three properties, so inside its `render()` you can pass the component
itself: `<MaterialContext.Provider value={this}>`. Without a material, `Panel` and
`Panel9Slice` render nothing visible and log a warning once.

### Button

```jsx
<Button
    onClick={() => console.log("Clicked!")}
    hovered={{
        backgroundColor: 0xff0000ff
    }}
    active={{
        backgroundColor: 0x00ff00ff
    }}
    padding={20}
>
    <Text>Click Me!</Text>
</Button>
```

### Text

```jsx
<Text fontSize={20}>Click Me!</Text>
```

### Panel

Panel rendered as a rectangle with rounded corners:

```jsx
<Panel
    backgroundColor={0xff00ffff}
    rounding={10}
    resolution={8}
    width="80%"
    height="100%"
>
    {/* ... */}
</Panel>
```

### Column

Flex-box column:

```jsx
<Column rowGap={10}>
    {/* ... */}
</Column>
```

### Row

Flex-box row:

```jsx
<Row columnGap={10}>
    {/* ... */}
</Row>
```

### ProgressBar

```jsx
<ProgressBar value={health/maxHealth}>
    <Text>{`Health: ${health} / ${maxHealth}`}</Text>
</ProgressBar>
```

### Plane

Simple plane mesh:

```jsx
<Plane width={100} height={100} material={coinIconTextureMat} mesh={planeMesh} />
```

### Image

A `Panel`, but with a `src` property to load an image from a URL and display:

```jsx
<Image width={100} height={100} src="grumpy-cat.jpg" />
```

### Panel9Slice

A `Panel` with a 9-slice texture.

```jsx
<Panel9Slice width={100} height={100} texture={someNineSliceTexture} />
```

### Depth and beveled edges

`Panel`, `Button` and `Panel9Slice` can be raised as real 3D geometry, which moves when pressed
without re-rendering React:

```jsx
<Panel
    width={200}
    height={80}
    rounding={20}
    depth={30}
    pressDepth={20}
    bevel={6}
    material={litMaterial}
/>
```

`bevelSegments={1}` makes a flat chamfer instead of a rounded edge. Use a lit material such as
Phong, or set `sideMaterial` and `bevelMaterial` to other colors, so that the shape is visible.

### Slider

Lets the user choose a number by dragging the thumb or pressing the track:

```jsx
<Slider width={300} defaultValue={0.5} onChange={(volume) => (audio.volume = volume)} />

<Slider min={0} max={180} step={15} value={speed} onChange={setSpeed} thumbDepth={10} />
```

Moving the thumb doesn't re-render React or run a layout, so with `defaultValue` a drag costs only
what `onChange` does. With `value`, the thumb goes back on release unless you set the new value.
`onChangeEnd` is called once when the thumb is released.

Style it with `trackColor`, `fillColor`, `thumbColor` (or `trackMaterial` etc.), `trackHeight`,
`thumbSize`, `thumbRounding`, `thumbDepth` and `thumbBevel`. In world space, a drag ends when the
cursor leaves the UI. On desktop, the `mouse-look` component turns the view with the same button by
default; set its `mouseButtonIndex` to 2 to look around with the right button instead.

### Model

Shows a 3D model from your scene, e.g. a weapon in a menu:

```tsx
export class WeaponMenu extends ReactUiBase {
    static TypeName = 'weapon-menu';

    /** Assign the weapon's object in the Wonderland Editor. */
    @property.object()
    blaster!: Object3D;

    render() {
        return (
            <MaterialContext.Provider value={this}>
                <Panel width={180} height={200} onClick={() => equip('blaster')}>
                    <Model
                        model={this.blaster}
                        width={160}
                        height={130}
                        rotation={[0, 90, 0]}
                        hoverSpin={120}
                        hoverScale={1.2}
                    />
                    <Text>Blaster</Text>
                </Panel>
            </MaterialContext.Provider>
        );
    }
}
```

The model is scaled to fit `width` and `height` at every angle, so always set both.

| Prop            | Effect                                                                  |
| --------------- | ----------------------------------------------------------------------- |
| `rotation`      | Rotation at rest, in degrees around x, y and z                          |
| `modelScale`    | Size relative to the largest that fits                                  |
| `spin`          | Degrees per second around the vertical axis                             |
| `hoverSpin`     | `spin` while hovered; without `spin`, the model turns back afterwards   |
| `hoverScale`    | Size while hovered, e.g. `1.2`                                          |
| `hoverDepth`    | Distance to move towards the viewer while hovered                       |
| `hoverDuration` | Duration of the hover effects in seconds                                |

- These animations don't re-render React or run a layout.
- Hover effects follow the nearest element that handles pointer events: above, pointing anywhere
  at the panel turns the blaster. `Model` also takes `onClick`, `onHover` etc. itself.
- To hide the original in the scene, deactivate its mesh components. Only meshes are copied, not
  scripts or colliders, and materials are shared with the original. Skinned meshes are shown
  without animation.
- The UI's pipelines need a depth function such as `less or equal`. With `always`, as in the
  orthographic demos, panels are drawn over the model.

For menus with many models, such as an inventory:

- Wrap the slots in `React.memo` and pass them stable props, so that selecting one renders only the
  slots that change (see `examples/demo/js/inventory.tsx`).
- Give slots a shared `material` instead of a `backgroundColor`, which needs a material per slot.

### Host elements

The components above are built from the renderer's host elements, which you can also use
directly in JSX (TypeScript knows their props, and a `ref` receives the `Object3D`):

| Element              | Props                                        |
| -------------------- | -------------------------------------------- |
| `<container>`        | Flexbox layout (`YogaNodeProps`) and events  |
| `<roundedRectangle>` | `RoundedRectangleProps`: materials, rounding |
| `<nineSlice>`        | `NineSliceProps`: material, texture, borders |
| `<mesh>`             | `MeshProps`: material, mesh                  |
| `<model>`            | `ModelProps`: model, rotation, spin, hover   |
| `<slider>`           | `SliderProps`: range, value, materials       |
| `<text3d>`           | `TextProps`: `text`, font size, alignment    |

```tsx
<container flexDirection={FlexDirection.Row} padding={10}>
    <roundedRectangle material={myMaterial} rounding={8} width={100} height={40}>
        <text3d text="Hello" fontSize={20} textAlign="center" />
    </roundedRectangle>
</container>
```

Unlike the components, host elements clone and color nothing: pass them materials
yourself. The text element is `text3d` because `text` is an SVG element.

[npm]: https://img.shields.io/npm/v/@wonderlandengine/react-ui
[npm-downloads]: https://img.shields.io/npm/dw/@wonderlandengine/react-ui
[discord]: https://img.shields.io/discord/669166325456699392
