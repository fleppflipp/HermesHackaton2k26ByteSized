import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";

import type { Position } from "@/hooks/useLocation";
import { syncOnce } from "./ruleSync";

const taskName = "rule-sync-location";

export async function stopBackgroundSync() {
  if (await Location.hasStartedLocationUpdatesAsync(taskName)) await Location.stopLocationUpdatesAsync(taskName);
}

function toPosition({ coords }: Location.LocationObject): Position {
  return { latitude: coords.latitude, longitude: coords.longitude };
}

// Must run at bundle load so Android can wake the task while the app is closed.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(taskName, async ({ data, error }) => {
  if (error) {
    console.warn("Background location error", error.message);
    return;
  }
  const latest = data.locations.at(-1);
  await syncOnce(latest && toPosition(latest));
});

/** Syncs rules with a fresh position when the app comes to the foreground. */
export async function syncNow() {
  const { granted } = await Location.getForegroundPermissionsAsync();
  const last = granted
    ? await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null)
    : null;
  await syncOnce(last ? toPosition(last) : undefined);
}

/**
 * Starts ~60 s location updates in a foreground service so rules keep being checked and usage keeps being
 * uploaded while the app is closed. Without location permission, it still syncs task rules on app open.
 */
export async function startBackgroundSync() {
  if (!(await Location.requestForegroundPermissionsAsync()).granted) return;
  if (!(await Location.requestBackgroundPermissionsAsync()).granted) {
    console.warn("Background location denied; rules sync only while the app is open");
    return;
  }
  // Calling start again on an already running task replaces its options.
  // High accuracy uses GPS; Balanced relies on Wi-Fi/cell location, which emulators never report.
  await Location.startLocationUpdatesAsync(taskName, {
    accuracy: Location.Accuracy.High,
    timeInterval: 60_000,
    distanceInterval: 0,
    foregroundService: {
      notificationTitle: "Wellbeing rules active",
      notificationBody: "Checking your group's location rules",
    },
  });
}
