declare const process: {
  env: {
    EXPO_PUBLIC_API_URL?: string;
    EXPO_PUBLIC_DEV_USER_ID?: string;
  };
};

const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
export const userId = process.env.EXPO_PUBLIC_DEV_USER_ID?.trim();

export const isApiConfigured = __DEV__ && Boolean(apiUrl && userId);

export type Group = { id: string; name: string };

export function source(path: string) {
  if (!isApiConfigured || !apiUrl || !userId) throw new Error("Missing development API configuration");
  return { uri: apiUrl + "/api" + path, headers: { "X-User-Id": userId } };
}

export async function request<T>(path: string, options: RequestInit = {}) {
  const { uri, headers } = source(path);
  const response = await fetch(uri, { ...options, headers: { ...headers, ...options.headers } });
  return result<T>(response);
}

export async function result<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? "Request failed. Please try again.");
  }
  return (await response.json()) as T;
}

export function getGroups(signal: AbortSignal) {
  return request<Group[]>("/groups", { signal });
}
