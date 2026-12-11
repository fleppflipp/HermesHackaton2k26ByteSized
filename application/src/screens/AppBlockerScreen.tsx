import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  getBlockedApps,
  getInstalledApps,
  isAccessibilityServiceEnabled,
  isBlockingEnabled,
  isSupported,
  openAccessibilitySettings,
  setBlockedApps,
  setBlockingEnabled,
  type InstalledApp,
} from "../../modules/app-blocker";

export function AppBlockerScreen() {
  const supported = isSupported();
  const [loading, setLoading] = useState(supported);
  const [serviceEnabled, setServiceEnabled] = useState(false);
  const [blockingOn, setBlockingOn] = useState(true);
  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [blockedSet, setBlockedSet] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!supported) return;

    let cancelled = false;

    void Promise.all([isAccessibilityServiceEnabled(), isBlockingEnabled(), getInstalledApps(), getBlockedApps()]).then(
      ([perm, enabled, installed, blocked]) => {
        if (cancelled) return;
        setServiceEnabled(perm);
        setBlockingOn(enabled);
        setApps(installed);
        setBlockedSet(new Set(blocked));
        setLoading(false);
      },
    );

    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void isAccessibilityServiceEnabled().then((perm) => {
          if (!cancelled) setServiceEnabled(perm);
        });
      }
    });

    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [supported]);

  const handleToggleMaster = useCallback(async (value: boolean) => {
    setBlockingOn(value);
    await setBlockingEnabled(value);
  }, []);

  const handleToggleApp = useCallback(
    async (packageName: string, shouldBlock: boolean) => {
      const next = new Set(blockedSet);
      if (shouldBlock) {
        next.add(packageName);
      } else {
        next.delete(packageName);
      }
      setBlockedSet(next);
      await setBlockedApps(Array.from(next));
    },
    [blockedSet],
  );

  const filteredApps = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return apps;
    return apps.filter(
      (app) => app.appName.toLowerCase().includes(trimmed) || app.packageName.toLowerCase().includes(trimmed),
    );
  }, [apps, query]);

  if (!isSupported()) {
    return (
      <View style={styles.centered}>
        <Text style={styles.title}>App Blocker</Text>
        <Text style={styles.muted}>App blocking is only available on Android development builds.</Text>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" />
        <Text style={styles.muted}>Loading installed apps...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>App Blocker</Text>
        <Text style={styles.subtitle}>
          {blockedSet.size} app{blockedSet.size === 1 ? "" : "s"} selected
        </Text>
      </View>

      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.cardTitle}>Accessibility Service</Text>
            <Text style={[styles.statusText, serviceEnabled ? styles.statusActive : styles.statusInactive]}>
              {serviceEnabled ? "Active" : "Not enabled"}
            </Text>
          </View>
          <Pressable
            style={styles.button}
            onPress={() => {
              void openAccessibilitySettings();
            }}
          >
            <Text style={styles.buttonText}>{serviceEnabled ? "Settings" : "Enable"}</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.cardTitle}>Blocking Enabled</Text>
            <Text style={styles.muted}>Shows lock overlay when a blocked app opens</Text>
          </View>
          <Switch value={blockingOn} onValueChange={handleToggleMaster} />
        </View>
      </View>

      <TextInput
        style={styles.searchInput}
        placeholder="Search installed apps..."
        placeholderTextColor="#94A3B8"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
      />

      <FlatList
        data={filteredApps}
        keyExtractor={(item) => item.packageName}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => {
          const isBlocked = blockedSet.has(item.packageName);
          return (
            <View style={styles.appRow}>
              <View style={styles.appInfo}>
                <Text style={styles.appName} numberOfLines={1}>
                  {item.appName}
                </Text>
                <Text style={styles.packageName} numberOfLines={1}>
                  {item.packageName}
                </Text>
              </View>
              <Switch
                value={isBlocked}
                onValueChange={(value) => {
                  void handleToggleApp(item.packageName, value);
                }}
              />
            </View>
          );
        }}
        ListEmptyComponent={<Text style={styles.emptyText}>No matching apps found.</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
    backgroundColor: "#F8FAFC",
  },
  header: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: "#0F172A",
  },
  subtitle: {
    fontSize: 13,
    color: "#64748B",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  rowText: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: "#0F172A",
  },
  statusText: {
    fontSize: 13,
    fontWeight: "600",
    marginTop: 2,
  },
  statusActive: {
    color: "#16A34A",
  },
  statusInactive: {
    color: "#DC2626",
  },
  muted: {
    fontSize: 13,
    color: "#64748B",
    marginTop: 2,
  },
  button: {
    backgroundColor: "#2563EB",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
  searchInput: {
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#0F172A",
    marginBottom: 8,
  },
  listContent: {
    paddingBottom: 24,
  },
  appRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  appInfo: {
    flex: 1,
    marginRight: 12,
  },
  appName: {
    fontSize: 15,
    fontWeight: "600",
    color: "#0F172A",
  },
  packageName: {
    fontSize: 12,
    color: "#64748B",
    marginTop: 2,
  },
  emptyText: {
    textAlign: "center",
    color: "#64748B",
    marginTop: 24,
    fontSize: 14,
  },
});
