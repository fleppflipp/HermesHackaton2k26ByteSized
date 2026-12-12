import { useFonts } from "expo-font";
import {
  clearLastNotificationResponse,
  DEFAULT_ACTION_IDENTIFIER,
  useLastNotificationResponse,
} from "expo-notifications";
import { router, Tabs, useRootNavigationState } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { AppState, Image, Platform, Pressable, Text, View, type ImageSourcePropType } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { restoreSession, signIn, signOut, type Session } from "@/auth";
import modules from "@/components/navigation.module.css";
import { SearchBadge } from "@/components/SearchBadge";
import { Action, Loading, useUiStyles } from "@/components/ui";
import { setApiSession } from "@/features/api";
import { registerPush, testNotificationType } from "@/features/notifications/notifications";
import { SignInScreen } from "@/screens/SignInScreen";
import { startBackgroundSync, stopBackgroundSync, syncNow } from "@/sync/backgroundLocation";
import { useTheme } from "@/theme/useTheme";
import { requestRuleNotifications } from "../../modules/app-blocker";

const destinations = [
  {
    route: "index",
    label: "Today",
    title: "Prezent",
    brand: true,
    icon: { ios: "house", android: "home", web: "home" },
  },
  {
    route: "tasks",
    label: "Tasks",
    title: "Tasks",
    icon: { ios: "checkmark.circle", android: "check_circle", web: "check_circle" },
  },
  {
    route: "groups",
    label: "Groups",
    title: "Groups",
    icon: { ios: "person.2", android: "group", web: "group" },
  },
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

function NotificationNavigation() {
  const response = useLastNotificationResponse();
  const navigationKey = useRootNavigationState()?.key;
  const handled = useRef(new Set<string>());

  useEffect(() => {
    if (!navigationKey || response?.actionIdentifier !== DEFAULT_ACTION_IDENTIFIER) return;
    const request = response.notification.request;
    const data = request.content.data;
    if (handled.current.has(request.identifier)) return;
    const validGroup =
      typeof data?.groupId === "string" && (data.groupId === "solo" || /^[a-f0-9]{24}$/i.test(data.groupId));
    const validSubmission = typeof data?.submissionId === "string" && /^[a-f0-9]{24}$/i.test(data.submissionId);
    if (data?.type === "group_usage" && typeof data.groupId === "string" && /^[a-f0-9]{24}$/i.test(data.groupId)) {
      router.navigate({
        pathname: "/statistics",
        params: { groupId: data.groupId, notificationId: request.identifier },
      });
    } else if (data?.type === "balance_depleted" && validGroup) {
      router.navigate({
        pathname: "/balance",
        params: { groupId: data.groupId as string, notificationId: request.identifier },
      });
    } else if (
      (data?.type === "task_approved" || data?.type === "proof_review" || data?.type === "proof_rejected") &&
      validGroup &&
      (validSubmission ||
        (data.type === "task_approved" && (data.submissionId === undefined || data.submissionId === null)))
    ) {
      router.navigate({
        pathname: "/tasks",
        params: {
          groupId: data.groupId as string,
          notificationId: request.identifier,
          ...(validSubmission && { submissionId: data.submissionId as string }),
        },
      });
    } else if (data?.type === testNotificationType) router.navigate("/tasks");
    else return;
    handled.current.add(request.identifier);
    clearLastNotificationResponse();
  }, [navigationKey, response]);

  return null;
}

export default function RootLayout() {
  const ui = useUiStyles();
  useFonts({
    Rubik: require("../../assets/Rubik.ttf") as number,
    Inter: require("../../assets/Inter.ttf") as number,
  });
  const theme = useTheme();
  const styles = modules[theme];
  const { width, height, borderRadius } = styles.mark;

  const [session, updateSession] = useState<Session | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [restoreError, setRestoreError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (session) void registerPush(session.user.id, false).catch(() => undefined);
  }, [session]);

  function setSession(next: Session | null) {
    setApiSession(next);
    updateSession(next);
  }

  useEffect(() => {
    if (!restoring) return;
    let active = true;
    void restoreSession()
      .then((next) => {
        if (active) setSession(next);
      })
      .catch(() => {
        if (active) setRestoreError(true);
      })
      .finally(() => {
        if (active) setRestoring(false);
      });
    return () => {
      active = false;
    };
  }, [restoring]);

  // Once signed in, starts the background rule sync and re-syncs whenever the app returns to the foreground.
  const signedIn = session !== null;
  useEffect(() => {
    if (!signedIn) return;
    void requestRuleNotifications()
      .then(startBackgroundSync)
      .catch((error: unknown) => console.warn("Background sync setup failed", error))
      .then(syncNow);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void syncNow();
    });
    return () => {
      subscription.remove();
      void stopBackgroundSync().catch(() => console.warn("Could not stop background rule sync"));
    };
  }, [signedIn]);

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

  if (restoring) {
    return (
      <SafeAreaView style={[styles.scene, ui.scroll]}>
        <View style={ui.content}>
          <Loading label="Checking your session…" />
        </View>
      </SafeAreaView>
    );
  }
  if (!session) {
    return (
      <SafeAreaView style={[styles.scene, ui.scroll]}>
        {restoreError ? (
          <View style={ui.content}>
            <Text style={ui.body}>Could not verify your session. Check your connection and try again.</Text>
            {message && (
              <Text style={ui.error} accessibilityRole="alert">
                {message}
              </Text>
            )}
            <Pressable
              disabled={busy}
              onPress={() => {
                setRestoreError(false);
                setRestoring(true);
              }}
            >
              <Text style={ui.accent}>Retry</Text>
            </Pressable>
            <Pressable disabled={busy} onPress={() => void handleSignOut()}>
              <Text style={ui.accent}>Sign out on this device</Text>
            </Pressable>
          </View>
        ) : (
          <SignInScreen busy={busy} error={message} onSignIn={() => void handleSignIn()} />
        )}
      </SafeAreaView>
    );
  }
  const header = (title: string, { brand = false, goBack = false } = {}) => (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.headerBackground}>
      <View style={styles.header}>
        {brand && (
          <Image
            accessible={false}
            source={require("../../assets/prezent-logo-mark.png") as ImageSourcePropType}
            style={{ width, height, borderRadius }}
          />
        )}
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {brand && (
          <Text numberOfLines={1} style={[ui.scroll, ui.meta]}>
            {session.user.displayName}
          </Text>
        )}
        {brand && (
          <Pressable disabled={busy} onPress={() => void handleSignOut()}>
            <Text style={styles.activeText}>Sign out</Text>
          </Pressable>
        )}
        {goBack && <Action secondary label="Back to Today" onPress={() => router.navigate("/")} />}
      </View>
      {message && (
        <Text style={ui.error} accessibilityRole="alert">
          {message}
        </Text>
      )}
    </SafeAreaView>
  );

  return (
    <>
      <StatusBar style={theme === "dark" ? "light" : "dark"} />
      <Tabs
        backBehavior="initialRoute"
        initialRouteName="index"
        screenLayout={({ children, route }) => (
          <View style={ui.scroll}>
            {children}
            {route.name !== "assistant" && <SearchBadge />}
          </View>
        )}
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
        <Tabs.Screen
          name="balance"
          options={{ href: null, title: "Balance", header: () => header("Balance", { goBack: true }) }}
        />
        <Tabs.Screen
          name="assistant"
          options={{ href: null, title: "Ask Pipi", header: () => header("Ask Pipi", { goBack: true }) }}
        />
        {destinations.map(({ route, label, title, icon, brand }) => (
          <Tabs.Screen
            key={route}
            name={route}
            options={{
              title: label,
              tabBarAccessibilityLabel: label,
              header: () => header(title, { brand }),
              tabBarIcon: ({ focused, color }) => (
                <View style={[styles.tabIcon, focused && styles.tabIconActive]}>
                  <SymbolView
                    accessible={false}
                    name={icon}
                    tintColor={focused ? styles.tabIconActiveColor.color : color}
                    size={Number(styles.icon.width)}
                  />
                </View>
              ),
            }}
          />
        ))}
      </Tabs>
      {Platform.OS === "android" && <NotificationNavigation />}
    </>
  );
}
