import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback } from "react";
import { AppState, I18nManager, Pressable, Text, View } from "react-native";

import { ScreenScroll, Section, useUiStyles } from "@/components/ui";
import { isApiConfigured } from "@/features/api";
import { BalanceView } from "@/features/balance/BalanceView";
import { syncBalances } from "@/features/balance/sync";
import { DeviceUsage, useDeviceUsage } from "@/features/usage/DeviceUsage";

function NavigationRow({ href, label, caption }: { href: Href; label: string; caption: string }) {
  const ui = useUiStyles();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityHint={caption}
      style={({ pressed }) => [ui.row, pressed && ui.pressed]}
      onPress={() => router.navigate(href)}
    >
      <View style={ui.rowCopy}>
        <Text style={ui.label}>{label}</Text>
        <Text style={ui.meta}>{caption}</Text>
      </View>
      <Text accessible={false} style={[ui.accent, I18nManager.isRTL && { transform: [{ scaleX: -1 }] }]}>
        ›
      </Text>
    </Pressable>
  );
}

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
      <Section title="Overview">
        <NavigationRow href="/tasks" label="Tasks" caption="Submit proof and review group tasks" />
        <NavigationRow href="/statistics" label="Statistics" caption="Today's usage by app" />
        <NavigationRow href="/locations" label="Locations" caption="Where your group members are" />
        <NavigationRow href="/personal-rules" label="Personal rules" caption="Block apps on this device" />
      </Section>
    </ScreenScroll>
  );
}
