# Prezent mobile application

Prezent is an Expo Router and React Native app. Android is the MVP target. Reuse the app's existing UI, navigation, and native modules.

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

Run `npm run check` for type checking and lint. For a native or branding change, keep the Android smoke test focused on the changed behavior.

## UI and navigation

- Keep app copy and route paths in English. Put route components in `src/app/`, screen composition in `src/screens/`, reusable UI in `src/components/`, and data access in `src/features/`.
- Co-locate `*.module.css` files with the screens or components they style. Define colors, typography, spacing, dimensions, and other visual values as custom properties in `src/theme/tokens.css`. Define dark palette overrides under `:root[data-theme="dark"]`. Select the module's `light` or `dark` styles with `useTheme()`.
- Metro compiles these modules into React Native style objects on mobile and web. Use single local class selectors, React Native style properties in kebab-case, and single CSS variable references such as `padding: var(--space-4)`. Use React state for selected and pressed styles. Pass live layout values, such as a progress width, through the component's style prop.
- Own usage reads foreground activity for launchable apps from local midnight with Android Usage Access. The app keeps this data on the device. Refresh usage on focus, return from system settings, or pull to refresh.
- The individual app switches and the master switch use the existing Android blocker store. The Android Accessibility service enforces enabled rules. Usage Access and Accessibility are separate system settings. Test both on an Android development build and rebuild after native module or manifest changes.
- For group statistics, set `EXPO_PUBLIC_API_URL` to the backend origin and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` to the backend Google web client ID in `application/.env.local`. For an Android emulator with the backend running on the host, use `http://10.0.2.2:8080`. Restart Metro after changing the environment. The group view reads the existing group membership, detail, and statistics endpoints using the signed-in account.
- To verify the CSS pipeline after changing Metro or styles, run `npx expo export --platform android`. To verify Android behavior, grant Usage Access, open another app, and return to check its usage. Then enable the Accessibility service, choose a blocked app, and verify that the overlay appears when that app opens.
- If a Windows native build fails with a dirty Ninja manifest and CMake path-length warnings, build from a short local project path.
- The visible tabs are **Today**, **Tasks**, **Statistics**, and **Personal rules**. Today shows the scoped spendable balance separately from the daily device usage total. The hidden `/balance` route shows recent transactions and owner-only policy settings. **Earn time** opens Tasks with the same group or Solo scope.
- Tasks displays proof and review status. Use the final server approval and balance response for available time. Statistics separates **My usage** from **Group**. Group statistics keeps current balances separate from date-filtered usage and logs.
- Use Expo Router for navigation. Keep route files in `src/app/` and non-route components, hooks, and utilities outside it.
- The display name, `prezent://` scheme, and Android launcher icon are configured in `app.json`. Edit the source artwork in `assets/prezent-logo.svg` and update its raster variants when it changes. The launcher uses `icon.png`, the transparent `android-icon-foreground.png`, and the Android themed `android-icon-monochrome.png`. The Today header uses `prezent-logo-mark.png`. The Android Accessibility service appears as **Prezent App Blocker**.

## Balance and usage

- For the development API, set `EXPO_PUBLIC_API_URL` to the backend origin and `EXPO_PUBLIC_DEV_USER_ID` to a test profile ID in `application/.env.local`. For the Android emulator, use `http://10.0.2.2:8080`. Restart Metro after changing the environment.
- Keep balance requests and UI in `src/features/balance/`. Resolve Solo through `PUT /api/groups/solo`. Read space details before requesting `/balance`, since the balance read can create a record with the current starting grant. Show server-confirmed balances and preserve zero, negative debt, and positive balances as distinct states.
- The daily **My usage** total reads foreground activity for launchable apps from local midnight with Android Usage Access. That aggregate stays on the device. Balance sync sends eligible timestamped intervals to the relevant Solo space or group with stable event IDs. Refresh on screen focus, return from system settings, or user refresh where available.
- The Android Accessibility service combines the personal blocker list with synced server balance blocks. The personal master switch controls personal rules. The balance sync forwards only server decisions with source `balance` and effect `block`; `log` policies show usage in group statistics. A space picker changes the visible balance while sync evaluates all eligible spaces.
- In the MVP, Android reconciles app usage when Today or Balance loads or resumes. An already-open external app can run past its allowance until the next sync. Usage Access and Accessibility are separate settings.

## Android build and smoke test

- `android/` and `ios/` are generated and ignored. Keep durable native configuration in `app.json`, config plugins, or local Expo modules. After changing the name, scheme, or icon, sync Android with `npx expo prebuild --platform android --no-clean`, then rebuild with `npx expo run:android`.
- Use the Android development build for local native modules. For a branding smoke test, check the launcher name and icon and open Today. For a balance smoke test, grant Usage Access and Accessibility, use a regulated app, return to Prezent, and check the debit and the next open in Block mode. A Log policy should allow the next open.
- After Metro or styling pipeline changes, verify with `npx expo export --platform android` if needed. If a Windows native build fails with a dirty Ninja manifest and CMake path-length warnings, build from a short local project path.
