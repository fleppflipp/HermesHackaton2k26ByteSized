import * as Location from "expo-location";
import { useEffect, useState } from "react";

export type Position = { latitude: number; longitude: number };

/** Watches the device position while the app is in the foreground and `enabled` is true. */
export function useLocation(enabled: boolean) {
  const [position, setPosition] = useState<Position | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let subscription: Location.LocationSubscription | undefined;
    let cancelled = false;

    Location.requestForegroundPermissionsAsync()
      .then(async ({ granted }) => {
        if (!granted) {
          setError("Location permission denied");
          return;
        }
        const watch = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, distanceInterval: 20 },
          ({ coords }) => {
            setPosition({ latitude: coords.latitude, longitude: coords.longitude });
            setError(null);
          },
          setError,
        );
        if (cancelled) watch.remove();
        else subscription = watch;
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));

    return () => {
      cancelled = true;
      subscription?.remove();
      setPosition(null);
      setError(null);
    };
  }, [enabled]);

  return { position, error };
}
