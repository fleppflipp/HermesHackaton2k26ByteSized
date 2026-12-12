import * as SecureStore from "expo-secure-store";
import { GoogleOneTapSignIn, isSuccessResponse } from "react-native-nitro-google-signin";
import { apiRequest, ApiError } from "@/api/client";
import { clearSyncedRules } from "../modules/app-blocker";

export type User = { id: string; displayName: string; avatarUrl: string | null };
export type Session = { token: string; user: User };
const sessionKey = "sessionToken";
const sessionCheckTimeoutMs = 8_000;
const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID as string | undefined;

function configure(nonce?: string) {
  if (!webClientId) throw new Error("Missing EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID configuration.");
  GoogleOneTapSignIn.configure({ webClientId, nonce });
}

/** The saved session token; readable from background tasks, where React state is not available. */
export function getSessionToken() {
  return SecureStore.getItemAsync(sessionKey);
}

export async function restoreSession(): Promise<Session | null> {
  const token = await getSessionToken();
  if (!token) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), sessionCheckTimeoutMs);
  try {
    const { user } = await apiRequest<{ user: User }>("/api/auth/me", { token, signal: controller.signal });
    return { token, user };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await SecureStore.deleteItemAsync(sessionKey);
      return null;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function signIn(): Promise<Session | null> {
  const { nonce } = await apiRequest<{ nonce: string }>("/api/auth/nonce", { method: "POST", body: {} });
  configure(nonce);
  await GoogleOneTapSignIn.checkPlayServices();
  const result = await GoogleOneTapSignIn.presentExplicitSignIn();
  if (!isSuccessResponse(result)) return null;
  if (!result.data.idToken) throw new Error("Google did not return an ID token.");
  const { sessionToken, user } = await apiRequest<{ sessionToken: string; user: User }>("/api/auth/google", {
    method: "POST",
    body: { idToken: result.data.idToken },
  });
  await SecureStore.setItemAsync(sessionKey, sessionToken);
  return { token: sessionToken, user };
}

export async function signOut(token?: string): Promise<boolean> {
  const savedToken = token ?? (await getSessionToken());
  let revoked = true;
  if (savedToken) {
    try {
      await apiRequest<void>("/api/auth/logout", { method: "POST", token: savedToken });
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) revoked = false;
    }
  }
  await SecureStore.deleteItemAsync(sessionKey);
  await clearSyncedRules();
  try {
    configure();
    await GoogleOneTapSignIn.signOut();
  } catch {
    // The local session is already removed even if Google cleanup fails.
  }
  return revoked;
}
