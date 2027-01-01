# Giving the UI depth

Investigation and working prototype, December 2026. Main target: world-space UI in VR.

**Conclusion:** it is feasible without engine changes. Give a node real 3D geometry once, then
animate a press by changing two object transforms per frame, outside React, Yoga and mesh
generation. The prototype does this, and pointer hits follow the raised faces. It still needs a
test on a headset.

| At rest | "Button" pressed |
| --- | --- |
| ![At rest](images/ui-depth-rest.png) | ![Pressed](images/ui-depth-pressed.png) |

## Why animating through React is slow

A changed prop runs the component, commits it, and sets `needsUpdate`. The layout pass then runs
Yoga, visits every node, and recomputes the UI bounds and collider. A changed layout value
(`top`, `margin`) also makes Yoga report new layouts for siblings, whose objects are all rewritten.

Cost per animated frame of one panel, from `test/e2e/depth-cost.spec.ts` (desktop, headless
Chromium):

| Animated through | 14 nodes | 414 nodes | Engine calls (14 / 414 nodes) |
| --- | --- | --- | --- |
| `pressDepth` (prototype) | 0.1 µs | 0.1 µs | 5 / 5 |
| React, `z` | 18 µs | 134 µs | 63 / 63 |
| React, `top` | 27 µs | 1134 µs | 105 / 4305 |
| Button hover color, per change | 16 µs | 135 µs | 70 / 70 |

This is the time in React and `ReactUiBase.update()`. It excludes the engine's own transform
update and the GPU, and it was not measured on a headset, where the CPU is slower. The prototype's
cost does not depend on the size of the UI.

Wonderland is well suited to this. Its shaders read each object's transform from a texture
(`transformations` in `Text.vert`), so moving an object does not touch vertex data. `Mesh.update()`,
in contrast, uploads the vertices again and is documented as expensive.

## How the prototype works

```tsx
<Button depth={30} pressDepth={22} sideMaterial={dark} ...>
```

- `depth`: height of the front face, in the same units as `width`.
- `pressDepth`: travel of a press, at most `depth`.
- `pressDuration`: seconds, 0.08 by default.
- `sideMaterial`: defaults to the border material, then the panel material.
- `bevel`: size of the edge between the front face and the walls, at most `depth`.
- `bevelSegments`: 1 for a flat chamfer, more for a rounded edge, 4 by default.
- `bevelMaterial`: defaults to the material at the edge of the front face.

They work on `Panel`, `Button` and `Panel9Slice`. A node with `depth` gets this structure:

```
node object          positioned by layout, as before
├─ sides             wall mesh from z = 0 to 1; its z scale is the current height
└─ content           its z position is the current height
   ├─ mesh           the existing front face and border
   └─ children       text, icons, nested panels
```

This is real geometry, so stereo and viewing from the side need no tricks.

A press marks the node in the event dispatch, and `ReactUiBase.update()` moves `content` and scales
`sides` until the animation ends. With nothing animating, it only checks an empty set. A layout pass
during a press keeps the current height. Nodes without `depth` keep their old structure.

A `Button` still re-renders once on press and once on release for its `active` style, not per frame.

### Beveled edges

![Weapon menu with beveled cards](images/ui-bevel.png)

The bevel is one more mesh on the object of the front face, so a press moves both with the same
transform write; the walls are scaled to end below it. The outline of the panel stays the same and
the front face shrinks by the size of the bevel.

- With a lit material (Phong), the bevel catches the light without further settings.
- Without lighting, give it a `bevelMaterial` that is lighter or darker than the front.
- On a `Panel9Slice`, it uses `sideMaterial`, because the front's stretched texture can't continue
  on it.

### Pointer hits

The hit test follows the pointer's ray to the height of each node, in world space (from the
cursor's object) and in perspective screen space (from the eye). A raised node is hit on its front
face and its walls, and hides what is behind it. The world-space collider grows to enclose the
highest node.

- A pressed node still counts at its height at rest. Otherwise, at an angle, a press could move the
  button out from under the pointer and lose the click.
- `x` and `y` in events are where the ray meets that node's front face.
- `FingerCursor` has no ray, so it is treated as pointing straight at the UI.
- `test/e2e/depth.spec.ts` checks points on and beside every button, up to 55 degrees off center,
  against the scene's own transforms.

## 3D models

![Weapon menu seen from the side](images/ui-models.png)

`<Model model={object} />` shows the meshes of a scene object, scaled to fit its layout box (props
in the README). It works like the press animation: the layout pass copies and fits the meshes once,
then `ReactUiBase.update()` only moves one object per model. Three turning models take 0.4 µs and 9
engine calls per frame (`test/e2e/models.spec.ts`, desktop); a menu without movement costs nothing.

The demo's inventory panel (`examples/demo/js/inventory.tsx`) shows 6 to 48 slots with models, and the
frame times while using it. `test/e2e/inventory-cost.spec.ts` measures it on desktop:

| | Before | Now |
| --- | --- | --- |
| Turn 49 models, per frame | 0.01 ms | 0.01 ms |
| Add 18 slots | 6.7 ms | 3.1 ms |
| Add 18 slots with models of 20 000 vertices | 20 ms | 3 ms |
| Meshes left behind by removing 18 slots | 54 | 0 |
| Materials left behind by removing 18 slots | 36 | 0 |

Adding slots became faster by sharing the meshes of equal panels, reusing materials, and measuring
each model only once. These times exclude the GPU, which the demo's readout includes.

- A model stays against its panel and moves forward only as far as its current angle needs. Kept at
  a fixed distance, it appeared beside its card when seen at an angle.
- Pointer hits use the model's flat layout box, not its shape or its distance to the panel.
- In perspective screen space, models near the edge of the screen look stretched, like any object
  there.
- The orthographic demos' UI pipelines use depth function `always`, which hides models.

The world-space demo has a weapon menu (`examples/demo/js/weapon-menu.tsx`) whose weapons are
objects in `ReactUi_worldspace.wlp` with deactivated meshes. To try it on a headset connected by
USB, package the demo and run:

```sh
npx http-server examples/demo/deploy/worldspace -p 8080 -c-1
adb reverse tcp:8080 tcp:8080
```

Then open `http://localhost:8080` in the headset's browser.

## Materials and texture

- **Flat** (the demo's panels): the walls need a different color, or the shape is hard to read.
- **Phong** (or Physical, not tried): light shades the walls; "Lit" in the images uses the demo's
  Phong pipeline. It needs lights that reach the UI, and costs more per pixel.
- **Textures**: 9-slice fronts work. Walls have normals and texture coordinates. Normal maps also
  need tangents, which the meshes do not write.

## What is left

Needed for VR:

1. **A test on a headset**, for frame time and for how the travel and duration feel.

Worth adding:

2. **Finger poke**: the press value can follow a fingertip instead of a timer.
3. **Hover and active colors without React**, by setting the material color directly.
4. **Other animations** (position, scale) through the same `content` object, such as the
   `<Animation>` child idea.

Limits to know about:

- The demo panel's text pipeline uses depth function `always`, so text shows through raised
  buttons and models in front of it. UI with depth should use `less or equal`, like the weapon
  menu's "UI Text Depth Tested".
- The orthographic demos use `always` for panels too. Seen head-on, their walls are invisible
  anyway, so depth has no effect there.
- The walls have no back, which is only visible from behind the panel.
- Each node with `depth` adds two objects and one mesh, and a bevel another mesh.
