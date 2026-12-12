---
name: better-ui
description: Polish and review surfaces, icons, and touch feedback in Prezent's Expo and React Native app.
---

# UI polish

Check that the interaction works before tuning its appearance. Follow `application/AGENTS.md` and reuse Prezent's shared components, theme tokens, and visual conventions. Check Android first, then any other affected platform.

Use colocated `*.module.css` files for static styles, with one local class per selector and React Native style properties in kebab-case. Read theme tokens from `src/theme/tokens.css`, select the light or dark styles with `useTheme()`, and compose state styles in React. Numbers in the recipes describe React Native layout units. Use the existing tokens when the app already has a consistent convention.

## Surfaces

- For concentric surfaces with an even inset, set the outer radius to the inner radius plus the padding and any border width. Use each surface's own radius token when the inset is asymmetric or the padding exceeds 24.
- Adjust optical alignment by eye. For a button with a trailing icon, try 2 less padding on the icon side. For a centered play triangle, try shifting it toward its point.
- Use borders for boundaries such as dividers, input edges, and selected states. Follow the app's elevation convention for depth. Check shadow support on the target Android versions before using `boxShadow`.
- Where a content image needs an edge, use an inset border overlay with pure black at 10% opacity in light mode and pure white at 10% in dark mode. Leave transparent artwork such as logos and illustrations alone.

Read [surfaces.md](surfaces.md) for native recipes.

## Touch feedback and scrolling

Use the shared control's pressed style. For a custom control built on `Pressable`, compose styles with the `pressed` state or use the existing Android ripple convention. Give a selection its own persistent state and expose it with the appropriate `accessibilityState` field. Keep pointer hover, where supported, independent of touch feedback.

Use the existing Expo Router modal or sheet pattern for scrollable overlays. Give the overlay its own bounded `ScrollView` or list, and verify that dragging at the ends leaves the background in place. For a custom overlay presented within a screen, suspend the background scroll while the overlay is open if its gestures can reach the background. Restore normal scrolling on dismiss.

## Icons

Use the existing icon component and one icon family per platform on each surface. Pass state colors from the theme, match the icon's visual weight to the label, and use outline and filled variants as a state pair where the icon set supports it. Mirror only glyphs whose meaning follows reading direction. See [icons.md](icons.md) for Expo Symbols, sizing, and RTL.

## Verification

Exercise the affected interactions in light and dark themes on Android. Check applicable default, pressed, selected, disabled, and data states, and verify that overlays scroll and dismiss correctly. Check directional icons in RTL when changed. If device testing is unavailable, trace the implemented states in code and report which behavior remains unverified.

Use [reporting.md](reporting.md) for a standalone review.
