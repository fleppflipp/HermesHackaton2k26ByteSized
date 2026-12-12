# Background location and rule sync

**Decision:** expo-location `startLocationUpdatesAsync` with an Android foreground service, driving a TaskManager task that syncs about every 60 s.

**Why:** location and pending-task rules must keep blocking or logging while the app is closed. The foreground service (a persistent notification) stops Android from throttling or killing updates, and it needs no paid services or custom native code.

**Rejected:**
- Foreground-only polling: blocks would go stale as soon as the app closes.
- Native geofencing: wouldn't cover usage upload or togetherness, and needs more native code.

**How it works:**
- Each tick, the phone calls `POST /api/groups/:id/rules/evaluate` with its position for every group it belongs to.
- The union of `blockedAppIds` goes to the native blocker through `setRuleBlockedApps`, stored separately from manual blocks.
- Usage sessions since the last tick go to `POST /api/groups/:id/usage`.
- The backend decides per member: `X-User-Id` combined with each rule's `config.userIds`.

**What would change this:** iOS support (would need Screen Time APIs instead), or battery complaints. In that case, raise `timeInterval` or switch to geofencing for location rules only.
