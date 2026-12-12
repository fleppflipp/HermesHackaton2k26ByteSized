import { Tabs } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { useEffect } from "react";
import { AppState, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import modules from "@/components/navigation.module.css";
import { startBackgroundSync, syncNow } from "@/sync/backgroundLocation";
import { useTheme } from "@/theme/useTheme";

const destinations = [
  { route: "index", label: "Today", title: "Jelen", brand: true, icon: { ios: "house", android: "home", web: "home" } },
  {
    route: "statistics",
    label: "Statistics",
    title: "Statistics",
    icon: { ios: "chart.bar", android: "bar_chart", web: "bar_chart" },
  },
  {
    route: "locations",
    label: "Locations",
    title: "Locations",
    icon: { ios: "location", android: "location_on", web: "location_on" },
  },
  {
    route: "personal-rules",
    label: "Personal rules",
    title: "Personal rules",
    icon: { ios: "hand.raised", android: "block", web: "block" },
  },
] satisfies { route: string; label: string; title: string; brand?: boolean; icon: SymbolViewProps["name"] }[];

export default function RootLayout() {
  const theme = useTheme();
  const styles = modules[theme];

  // Starts the background rule sync and re-syncs whenever the app comes back to the foreground.
  useEffect(() => {
    void startBackgroundSync()
      .then(syncNow)
      .catch((error: unknown) => console.warn("Background sync setup failed", error));
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void syncNow();
    });
    return () => subscription.remove();
  }, []);

  return (
    <>
      <StatusBar style={theme === "dark" ? "light" : "dark"} />
      <Tabs
        backBehavior="initialRoute"
        screenOptions={{
          sceneStyle: styles.scene,
          tabBarStyle: styles.tabBar,
          tabBarItemStyle: styles.tab,
          tabBarLabelStyle: styles.tabLabel,
          tabBarLabelPosition: "below-icon",
          tabBarActiveTintColor: styles.activeText.color?.toString(),
          tabBarInactiveTintColor: styles.inactiveText.color?.toString(),
          tabBarHideOnKeyboard: true,
        }}
      >
        {destinations.map(({ route, label, title, icon, brand }) => (
          <Tabs.Screen
            key={route}
            name={route}
            options={{
              title: label,
              tabBarAccessibilityLabel: label,
              header: () => (
                <SafeAreaView edges={["top", "left", "right"]} style={styles.headerBackground}>
                  <View style={styles.header}>
                    {brand && <View style={styles.mark} />}
                    <Text accessibilityRole="header" style={styles.title}>
                      {title}
                    </Text>
                  </View>
                </SafeAreaView>
              ),
              tabBarIcon: ({ focused, color }) => (
                <View style={[styles.tabIcon, focused && styles.tabIconActive]}>
                  <SymbolView accessible={false} name={icon} tintColor={color} size={Number(styles.icon.width)} />
                </View>
              ),
            }}
          />
        ))}
      </Tabs>
    </>
  );
}
