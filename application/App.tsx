import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { AppBlockerScreen } from "@/screens/AppBlockerScreen";
import { AppUsageScreen } from "@/screens/AppUsageScreen";
import { startBackgroundSync, syncNow } from "@/sync/backgroundLocation";

const tabs = [
  { key: "usage", label: "Usage" },
  { key: "blocker", label: "Blocker" },
] as const;

export default function App() {
  const [tab, setTab] = useState<(typeof tabs)[number]["key"]>("usage");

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
    <SafeAreaProvider>
      <SafeAreaView style={styles.container}>
        <View style={styles.tabs}>
          {tabs.map(({ key, label }) => (
            <Pressable key={key} style={[styles.tab, tab === key && styles.activeTab]} onPress={() => setTab(key)}>
              <Text style={[styles.tabText, tab === key && styles.activeTabText]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {tab === "usage" ? <AppUsageScreen /> : <AppBlockerScreen />}
        <StatusBar style="auto" />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8FAFC",
  },
  tabs: {
    flexDirection: "row",
    margin: 16,
    marginBottom: 8,
    borderRadius: 10,
    backgroundColor: "#E2E8F0",
    padding: 4,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 8,
    borderRadius: 8,
  },
  activeTab: {
    backgroundColor: "#FFFFFF",
  },
  tabText: {
    fontWeight: "600",
    color: "#64748B",
  },
  activeTabText: {
    color: "#0F172A",
  },
});
