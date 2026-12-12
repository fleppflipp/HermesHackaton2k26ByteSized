const baseUrl = (process.env.EXPO_PUBLIC_API_URL as string | undefined)?.replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string; signal?: AbortSignal } = {},
): Promise<T> {
  if (!baseUrl) throw new Error("Missing EXPO_PUBLIC_API_URL configuration.");
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as { error?: string; code?: string } | null;
    throw new ApiError(response.status, error?.error ?? "Request failed.", error?.code);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
