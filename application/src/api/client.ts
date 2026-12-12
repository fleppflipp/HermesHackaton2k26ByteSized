import * as SecureStore from "expo-secure-store";

const baseUrl = (process.env.EXPO_PUBLIC_API_URL as string | undefined) ?? "http://10.0.2.2:8080";
const userIdKey = "userId";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: { method?: string; body?: unknown; userId?: string } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: init.method ?? "GET",
    headers: {
      ...(init.body !== undefined && { "Content-Type": "application/json" }),
      ...(init.userId && { "X-User-Id": init.userId }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
    throw new ApiError(response.status, payload.code, payload.error ?? `HTTP ${response.status}`);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

/** Returns this device's backend profile id, creating the profile on first use. */
export async function getUserId() {
  const stored = await SecureStore.getItemAsync(userIdKey);
  if (stored) return stored;
  const { id } = await request<{ id: string }>("/api/users", {
    method: "POST",
    body: { displayName: "Phone user" },
  });
  await SecureStore.setItemAsync(userIdKey, id);
  return id;
}

/** Calls the backend as the device's user (X-User-Id). */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}) {
  return request<T>(path, { ...init, userId: await getUserId() });
}
