import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { restoreSession, signIn, signOut, type Session } from "@/auth";
import { AppBlockerScreen } from "@/screens/AppBlockerScreen";
import { AppUsageScreen } from "@/screens/AppUsageScreen";
import { SignInScreen } from "@/screens/SignInScreen";

const tabs = [
  { key: "usage", label: "Usage" },
  { key: "blocker", label: "Blocker" },
] as const;

export default function App() {
  const [tab, setTab] = useState<(typeof tabs)[number]["key"]>("usage");
  const [session, setSession] = useState<Session | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [restoreError, setRestoreError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function restore() {
    setRestoring(true);
    setRestoreError(false);
    try {
      setSession(await restoreSession());
    } catch {
      setRestoreError(true);
    } finally {
      setRestoring(false);
    }
  }

  useEffect(() => {
    void restoreSession()
      .then(setSession)
      .catch(() => setRestoreError(true))
      .finally(() => setRestoring(false));
  }, []);

  async function handleSignIn() {
    setBusy(true);
    setMessage(null);
    try {
      const next = await signIn();
      if (next) setSession(next);
    } catch {
      setMessage("Sign-in failed. Check your connection and Google configuration, then try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    setBusy(true);
    try {
      const revoked = await signOut(session?.token);
      setSession(null);
      setRestoreError(false);
      setMessage(revoked ? null : "Signed out on this device, but the server session could not be revoked.");
    } catch {
      setMessage("Could not remove the local session. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container}>
        {restoring ? (
          <ActivityIndicator style={styles.center} />
        ) : restoreError ? (
          <View style={styles.center}>
            <Text>Could not verify your session. Check your connection and try again.</Text>
            {message && <Text accessibilityRole="alert">{message}</Text>}
            <Pressable disabled={busy} onPress={() => void restore()}>
              <Text>Retry</Text>
            </Pressable>
            <Pressable disabled={busy} onPress={() => void handleSignOut()}>
              <Text>Sign out on this device</Text>
            </Pressable>
          </View>
        ) : !session ? (
          <SignInScreen busy={busy} error={message} onSignIn={() => void handleSignIn()} />
        ) : (
          <>
            <View style={styles.account}>
              <Text numberOfLines={1} style={styles.accountName}>
                {session.user.displayName}
              </Text>
              <Pressable disabled={busy} onPress={() => void handleSignOut()}>
                <Text>Sign out</Text>
              </Pressable>
            </View>
            {message && <Text accessibilityRole="alert">{message}</Text>}
            <View style={styles.tabs}>
              {tabs.map(({ key, label }) => (
                <Pressable key={key} style={[styles.tab, tab === key && styles.activeTab]} onPress={() => setTab(key)}>
                  <Text style={[styles.tabText, tab === key && styles.activeTabText]}>{label}</Text>
                </Pressable>
              ))}
            </View>
            {tab === "usage" ? <AppUsageScreen /> : <AppBlockerScreen />}
          </>
        )}
        <StatusBar style="auto" />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F8FAFC" },
  center: { flex: 1, justifyContent: "center", padding: 24, gap: 16 },
  account: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 12,
  },
  accountName: { flex: 1, color: "#0F172A", fontWeight: "600" },
  tabs: { flexDirection: "row", margin: 16, marginBottom: 8, borderRadius: 10, backgroundColor: "#E2E8F0", padding: 4 },
  tab: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 8 },
  activeTab: { backgroundColor: "#FFFFFF" },
  tabText: { fontWeight: "600", color: "#64748B" },
  activeTabText: { color: "#0F172A" },
});
