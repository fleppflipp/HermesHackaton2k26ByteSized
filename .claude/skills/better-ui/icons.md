# Icons

## Match visual weight to nearby text

For vector icon sets with adjustable strokes, use these rendered widths as starting points. Check them at the actual display size.

| Adjacent text | Rendered stroke width |
| --- | --- |
| Regular (400), 14–16 | 1.5 |
| Medium or semibold (500–600) | 2 |
| Bold (700) or emphasized standalone icon | 2.5 |

A stroke of 2 on a 24-unit view box renders at about 1.33 when the icon is drawn at size 16. Use the existing icon library's documented weight or absolute stroke option if available. For native symbols with named weights, match by eye. An inline icon can start at 1–1.25 times the label's font size. Check its smallest supported size and its alignment with larger system text.

## Use theme colors and native variants

Reuse Prezent's `SymbolView` pattern for new icons near its existing symbols. Supply Material Symbol names for Android and web and SF Symbol names for iOS. Use `tintColor` with the theme or navigation state color. Choose a matching outline and filled pair where the platform's glyph set offers one, such as a bookmark toggle. Use color or weight for selection if the set has a single variant. Expose checked, selected, and disabled state as appropriate on the control. Keep the disabled appearance separate from its interaction and accessibility state. [Expo SDK 57 Symbols](https://docs.expo.dev/versions/v57.0.0/sdk/symbols/)

## Mirror directional icons in RTL

Prefer the mirroring already provided by the navigation component or icon set. Where a custom directional glyph needs manual mirroring, use `I18nManager.isRTL` to apply `transform: [{ scaleX: -1 }]` to its wrapper only in RTL. Check the resulting glyph on the device so it flips once. [React Native 0.86 I18nManager](https://reactnative.dev/docs/0.86/i18nmanager)

- Mirror back and forward arrows, reading-direction chevrons, and glyphs for text alignment or indentation.
- Keep media playback symbols, checkmarks, brand marks, and physical objects in their original orientation.
- For a composite icon, check the base glyph and badges independently. Give icon-only controls an accessible name on the control.
