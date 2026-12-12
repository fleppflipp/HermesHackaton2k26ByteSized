import type { Session } from "@/auth";

const apiUrl = (process.env.EXPO_PUBLIC_API_URL as string | undefined)?.trim().replace(/\/+$/, "");
let token: string | undefined;
export let userId: string | undefined;

export function setApiSession(session: Session | null) {
  token = session?.token;
  userId = session?.user.id;
}

export type Group = {
  id: string;
  name: string;
  description: string;
  memberCount: number;
  role: "owner" | "member";
  createdAt: string;
};

export function source(path: string) {
  if (!apiUrl || !token) throw new Error("Missing API session");
  return { uri: apiUrl + "/api" + path, headers: { Authorization: `Bearer ${token}` } };
}

export async function request<T>(path: string, options: RequestInit = {}) {
  const { uri, headers } = source(path);
  const response = await fetch(uri, { ...options, headers: { ...headers, ...options.headers } });
  return result<T>(response);
}

export function sendJson<T>(path: string, method: "POST" | "PUT" | "DELETE", body?: unknown) {
  return request<T>(path, {
    method,
    ...(body !== undefined && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
}

export async function result<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? "Request failed. Please try again.");
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function getGroups(signal: AbortSignal) {
  return request<Group[]>("/groups", { signal });
}
