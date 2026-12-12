import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { AppState } from "react-native";

type LoadState<T> = { status: "loading" } | { status: "ready"; data: T } | { status: "error"; data?: T };

export function useScreenData<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<LoadState<T>>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  const requestRefresh = useRef<(() => void) | null>(null);
  const refresh = useCallback(() => requestRefresh.current?.(), []);

  useFocusEffect(
    useCallback(() => {
      let request: AbortController | undefined;

      function fetchData() {
        request?.abort();
        const controller = new AbortController();
        request = controller;
        const { signal } = controller;
        setRefreshing(true);
        void load(signal)
          .then(
            (data) => {
              if (!signal.aborted) {
                setState({ status: "ready", data });
              }
            },
            () => {
              if (!signal.aborted) {
                setState((previous) => ({
                  status: "error",
                  data: previous.status === "loading" ? undefined : previous.data,
                }));
              }
            },
          )
          .finally(() => {
            if (!signal.aborted) {
              setRefreshing(false);
            }
          });
      }

      requestRefresh.current = fetchData;
      fetchData();
      const subscription = AppState.addEventListener("change", (status) => {
        if (status === "active") {
          fetchData();
        }
      });

      return () => {
        requestRefresh.current = null;
        subscription.remove();
        request?.abort();
      };
    }, [load]),
  );

  return { state, refresh, refreshing };
}
