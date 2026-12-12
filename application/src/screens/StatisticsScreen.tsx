import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { ScreenScroll, useUiStyles } from "@/components/ui";
import { DeviceUsage, useDeviceUsage } from "@/features/usage/DeviceUsage";
import { GroupUsage } from "@/features/usage/GroupUsage";
import { useTheme } from "@/theme/useTheme";

import modules from "./StatisticsScreen.module.css";

const scopes = [
  { id: "own", label: "Saját" },
  { id: "group", label: "Csoport" },
] as const;

function OwnUsage() {
  const usage = useDeviceUsage();
  return (
    <ScreenScroll refreshing={usage.refreshing} onRefresh={usage.refresh}>
      <DeviceUsage usage={usage} showApps />
    </ScreenScroll>
  );
}

export function StatisticsScreen() {
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  const [scope, setScope] = useState<(typeof scopes)[number]["id"]>("own");

  return (
    <View style={ui.scroll}>
      <View accessibilityRole="tablist" accessibilityLabel="Statisztika nézete" style={styles.segments}>
        {scopes.map(({ id, label }) => (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected: id === scope }}
            onPress={() => setScope(id)}
            style={({ pressed }) => [styles.segment, id === scope && styles.active, pressed && ui.pressed]}
          >
            <Text style={[styles.label, id === scope && styles.activeLabel]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {scope === "own" ? <OwnUsage /> : <GroupUsage />}
    </View>
  );
}
