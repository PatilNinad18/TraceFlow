async function request(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<Response> {
  return fetch("/api" + path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json", ...mutationHeaders(method) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function mutationHeaders(method = "POST"): Record<string, string> {
  return method === "GET" ? {} : { "X-Tracelyt-Request": "1" };
}
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

let refresh: Promise<void> | undefined;
let generation = 0;
export function resetRequests() {
  generation++;
  refresh = undefined;
}
export function sessionVersion() {
  return generation;
}
export function expireSession() {
  window.dispatchEvent(new Event("tracelyt:expired"));
}
async function renew() {
  // Multiple polling requests and browser tabs may share the same refresh cookie.
  const rotate = async () => {
    if (navigator.locks) {
      const current = await request("/auth/me");
      if (current.status !== 401) return decode(current);
    }
    return decode(await request("/auth/refresh", "POST"));
  };
  if (navigator.locks)
    await navigator.locks.request("tracelyt-session", rotate);
  else await rotate();
}

export async function refreshSession() {
  const version = generation;
  refresh ??= renew().finally(() => {
    if (generation === version) refresh = undefined;
  });
  try {
    await refresh;
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 401 &&
      generation === version
    )
      expireSession();
    throw error;
  }
}

async function decode<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new ApiError(
      response.status,
      error?.error?.message ||
        `API request failed (${response.status}). Check that the server is running.`,
    );
  }
  const json = await response.json();
  return json.data as T;
}

export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const version = generation;
  let response = await request(path, method, body);
  const canRefresh = !path.startsWith("/auth/") || path === "/auth/me";
  if (response.status === 401 && canRefresh && version === generation) {
    await refreshSession();
    if (version === generation) response = await request(path, method, body);
    if (response.status === 401 && version === generation) expireSession();
  }
  if (generation !== version) throw new Error("Session changed");
  return decode<T>(response);
}
