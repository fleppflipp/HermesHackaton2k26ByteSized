This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Jelen UI

- Use `ui-preview/jelen.html` at the repository root as the UI reference. Keep the Hungarian interface and route components in `src/app/`. Put screen composition in `src/screens/`, reusable UI in `src/components/`, and data access in `src/features/`.
- Co-locate `*.module.css` files with the screens or components they style. Define colors, typography, spacing, dimensions, and other visual values as custom properties in `src/theme/tokens.css`. Define dark palette overrides under `:root[data-theme="dark"]`. Select the module's `light` or `dark` styles with `useTheme()`.
- Metro compiles these modules into React Native style objects on mobile and web. Use single local class selectors, React Native style properties in kebab-case, and single CSS variable references such as `padding: var(--space-4)`. Use React state for selected and pressed styles. Pass live layout values, such as a progress width, through the component's style prop.
- Own usage reads foreground activity for launchable apps from local midnight with Android Usage Access. The app keeps this data on the device. Refresh usage on focus, return from system settings, or pull to refresh.
- The individual app switches and the master switch use the existing Android blocker store. The Android Accessibility service enforces enabled rules. Usage Access and Accessibility are separate system settings. Test both on an Android development build and rebuild after native module or manifest changes.
- For group statistics, set `EXPO_PUBLIC_API_URL` to the backend origin and `EXPO_PUBLIC_DEV_USER_ID` to a test profile ID in `application/.env.local`. For an Android emulator with the backend running on the host, use `http://10.0.2.2:8080`. Restart Metro after changing the environment. The group view reads the existing group membership, detail, and statistics endpoints in development.
- To verify the CSS pipeline after changing Metro or styles, run `npx expo export --platform android`. To verify Android behavior, grant Usage Access, open another app, and return to check its usage. Then enable the Accessibility service, choose a blocked app, and verify that the overlay appears when that app opens.
- If a Windows native build fails with a dirty Ninja manifest and CMake path-length warnings, build from a short local project path.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
