import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { AppState } from "react-native";

import { ScreenScroll } from "@/components/ui";
import { isApiConfigured } from "@/features/api";
import { BalanceView } from "@/features/balance/BalanceView";
import { syncBalances } from "@/features/balance/sync";
import { DeviceUsage, useDeviceUsage } from "@/features/usage/DeviceUsage";

export function TodayScreen() {
  const usage = useDeviceUsage();
  useFocusEffect(
    useCallback(() => {
      if (!isApiConfigured) return;
      const sync = () => {
        void syncBalances().catch(() => undefined);
      };
      sync();
      const listener = AppState.addEventListener("change", (status) => {
        if (status === "active") sync();
      });
      return () => listener.remove();
    }, []),
  );
  return (
    <ScreenScroll refreshing={usage.refreshing} onRefresh={usage.refresh}>
      {isApiConfigured && <BalanceView />}
      <DeviceUsage usage={usage} />
    </ScreenScroll>
  );
}
