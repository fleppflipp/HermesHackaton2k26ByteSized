import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AppState, Button, FlatList, StyleSheet, Text, View } from "react-native";

import AppUsageModule, { type AppUsage } from "./modules/app-usage";

function formatDuration(ms: number) {
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return "< 1 min";
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export default function App() {
  const [hasPermission, setHasPermission] = useState(false);
  const [usage, setUsage] = useState<AppUsage[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const appUsage = AppUsageModule;
    if (!appUsage) return;
    const refresh = () =>
      appUsage
        .hasPermission()
        .then(async (granted) => {
          setHasPermission(granted);
          if (granted) setUsage(await appUsage.getTodayUsage());
          setError(null);
        })
        .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    void refresh();
    // Re-check after the user returns from the usage access settings screen.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => subscription.remove();
  }, []);

  if (!AppUsageModule) {
    return (
      <View style={styles.centered}>
        <Text>App usage is only available on Android.</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Text style={styles.message}>Could not read app usage: {error}</Text>
      </View>
    );
  }

  if (!hasPermission) {
    return (
      <View style={styles.centered}>
        <Text style={styles.message}>Allow usage access to see today&apos;s screen time.</Text>
        <Button title="Grant usage access" onPress={() => AppUsageModule?.openPermissionSettings()} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={usage}
        keyExtractor={(item) => item.packageName}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Text style={styles.appName}>{item.appName}</Text>
            <Text>{formatDuration(item.totalTimeMs)}</Text>
          </View>
        )}
        ListEmptyComponent={<Text>No app usage recorded today.</Text>}
      />
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
    paddingTop: 64,
    paddingHorizontal: 16,
  },
  centered: {
    flex: 1,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 16,
  },
  message: {
    textAlign: "center",
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 12,
  },
  appName: {
    flexShrink: 1,
    fontWeight: "600",
  },
});
