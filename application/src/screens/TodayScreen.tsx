import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, AppState, Platform } from "react-native";

import { Action, ScreenScroll } from "@/components/ui";
import { BalanceView } from "@/features/balance/BalanceView";
import { syncBalances } from "@/features/balance/sync";
import { userId } from "@/features/api";
import { pushConfigured, registerPush, sendTestNotification } from "@/features/notifications/notifications";
import { StreakView } from "@/features/streak/StreakView";
import { DeviceUsage, useDeviceUsage } from "@/features/usage/DeviceUsage";

export function TodayScreen() {
  const usage = useDeviceUsage();
  const [balanceReload, setBalanceReload] = useState(0);
  const currentUserId = userId;
  useFocusEffect(
    useCallback(() => {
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
    <ScreenScroll
      refreshing={usage.refreshing}
      onRefresh={() => {
        usage.refresh();
        setBalanceReload((count) => count + 1);
      }}
    >
      {pushConfigured && currentUserId && (
        <Action
          secondary
          label="Enable notifications"
          onPress={() =>
            void registerPush(currentUserId, true).catch(() =>
              Alert.alert("Could not enable notifications", "Check your connection and try again."),
            )
          }
        />
      )}
      {__DEV__ && Platform.OS === "android" && (
        <Action secondary label="Send test notification" onPress={() => void sendTestNotification()} />
      )}
      <BalanceView reloadKey={balanceReload} />
      <StreakView />
      <DeviceUsage usage={usage} />
    </ScreenScroll>
  );
}
