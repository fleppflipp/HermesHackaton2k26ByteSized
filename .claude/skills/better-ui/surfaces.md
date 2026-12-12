# Surfaces

## Concentric border radius

For two rounded surfaces with an even inset:

```text
outerRadius = innerRadius + padding + borderWidth
```

An inner radius of 12, padding of 8, and outer border of 1 give an outer radius of 21. Choose matching tokens in `src/theme/tokens.css`; the module compiler resolves a single `var(--token)` reference per declaration.

## Optical alignment

Use `paddingStart` and `paddingEnd` for text and icon alignment (`padding-start` and `padding-end` in a CSS module). Start with 16 on the text side and 14 on the trailing icon side, then judge by eye. Keep the existing touch target.

For a centered right-pointing play triangle, apply `transform: [{ translateX: 2 }]` to the glyph wrapper through its native style. Keep the shift toward the triangle's point in RTL. For another asymmetric glyph, adjust its asset when the project owns it or nudge the wrapper when the symbol comes from a library.

## Elevation and borders

Use the existing surface and depth conventions. When a surface needs a shadow, a shared token can hold a layered `boxShadow` value, for example:

```css
/* In tokens.css, inside the light theme's :root rule */
--surface-shadow: 0px 0px 0px 1px rgba(0, 0, 0, 0.06),
  0px 1px 2px -1px rgba(0, 0, 0, 0.06),
  0px 2px 4px 0px rgba(0, 0, 0, 0.04);
```

Apply it with `box-shadow: var(--surface-shadow)` in a colocated CSS module. Check the effect in both themes. A subtle border can define a dark surface where the shadow is hard to see. Put clipping on the inner content when it would otherwise cut off elevation on the outside.

React Native's `boxShadow` requires the New Architecture. Outset shadows require Android 9+ and inset shadows require Android 10+. Use the existing surface border when shadow support is unavailable and the boundary matters. [React Native 0.86 View style props](https://reactnative.dev/docs/0.86/view-style-props#boxshadow)

## Image outlines

Render the image inside a rounded, clipped wrapper. Add a decorative sibling `View` over the image with absolute positioning, all four edges set to 0, the same corner radius, and `borderWidth: 1`. Set `pointerEvents="none"` so the decorative overlay leaves the image and its interactions accessible. The image keeps its dimensions and the border draws inside the boundary.

Use a theme token with `rgba(0, 0, 0, 0.1)` in light mode and `rgba(255, 255, 255, 0.1)` in dark mode.
