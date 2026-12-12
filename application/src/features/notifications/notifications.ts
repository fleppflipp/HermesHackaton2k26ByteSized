import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Alert, Platform } from "react-native";
import { result, source } from "@/features/api";

const channelId = "tasks";
export const testNotificationType = "test";
const extra = Constants.expoConfig?.extra as
  { eas?: { projectId?: string }; pushFirebaseConfigured?: boolean } | undefined;
const projectId = extra?.eas?.projectId ?? Constants.easConfig?.projectId;
export const pushConfigured = Platform.OS === "android" && Boolean(projectId) && extra?.pushFirebaseConfigured === true;

async function ensureChannel() {
  await Notifications.setNotificationChannelAsync(channelId, {
    name: "Tasks",
    importance: Notifications.AndroidImportance.HIGH,
  });
}

export async function registerPush(userId: string, ask: boolean) {
  if (!pushConfigured || !projectId) return;
  const { uri, headers } = source("/push/token");
  const consentKey = `push-consent-${userId}`;
  if (!ask && (await SecureStore.getItemAsync(consentKey)) !== "yes") return;
  await ensureChannel();
  let permission = await Notifications.getPermissionsAsync();
  if (ask && !permission.granted && permission.canAskAgain) permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) {
    if (ask) Alert.alert("Notifications are off", "Allow notifications in Android settings to receive updates.");
    return;
  }
  const pushToken = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await result(
    await fetch(uri, {
      method: "PUT",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ token: pushToken }),
    }),
  );
  if (ask) await SecureStore.setItemAsync(consentKey, "yes");
  if (ask) Alert.alert("Notifications enabled", "This device can receive Prezent updates.");
}

if (Platform.OS === "android") {
  Notifications.setNotificationHandler({
    handleNotification: () =>
      Promise.resolve({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
  });
}

let sending = false;

export async function sendTestNotification() {
  if (sending) return;
  sending = true;
  try {
    await ensureChannel();

    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) {
      permission = await Notifications.requestPermissionsAsync();
    }

    if (!permission.granted) {
      Alert.alert("Notifications are off", "You can allow notifications in Prezent’s Android settings.");
      return;
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Prezent test notification",
        body: "Tap to open Tasks.",
        data: { type: testNotificationType },
      },
      trigger: { channelId },
    });
  } catch {
    Alert.alert("Could not send test notification", "Please try again.");
  } finally {
    sending = false;
  }
}
