import { tokenStorage } from "../auth/tokenStorage";
import type { ApiErrorEnvelope, RefreshResponse } from "./types";

const API_BASE = "/api/v1";

const AUTH_NO_REFRESH_PATHS = new Set([
  "/auth/login/",
  "/auth/register/",
  "/auth/refresh/",
  "/auth/logout/",
]);

export class ApiError extends Error {
  status: number;
  code: string;
  details: Record<string, string[] | string>;

  constructor(
    status: number,
    code: string,
    message: string,
    details: Record<string, string[] | string> = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let refreshPromise: Promise<string> | null = null;
let authEpoch = 0;
let onUnauthorized: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

export function bumpAuthEpoch(): void {
  authEpoch += 1;
}

export function resetRefreshStateForTests(): void {
  refreshPromise = null;
  authEpoch = 0;
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  try {
    const data = (await response.json()) as Partial<ApiErrorEnvelope>;
    if (data && data.error) {
      return new ApiError(
        response.status,
        data.error.code || "request_failed",
        data.error.message || "Request failed.",
        data.error.details || {},
      );
    }
  } catch {
    // Non-JSON error body
  }
  return new ApiError(response.status, "request_failed", response.statusText || "Request failed.");
}

async function performSingleFlightRefresh(expectedEpoch: number): Promise<string> {
  if (refreshPromise !== null) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    const currentRefresh = tokenStorage.getRefreshToken();
    if (!currentRefresh) {
      throw new ApiError(401, "no_refresh_token", "Session expired. Please sign in again.");
    }

    const response = await fetch(`${API_BASE}/auth/refresh/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh: currentRefresh }),
    });

    if (!response.ok) {
      throw await parseErrorResponse(response);
    }

    const tokens = (await response.json()) as RefreshResponse;

    if (authEpoch !== expectedEpoch) {
      throw new ApiError(401, "session_cleared", "Session was ended while refreshing tokens.");
    }

    tokenStorage.setTokens(tokens.access, tokens.refresh ?? currentRefresh);
    return tokens.access;
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}

interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  skipAuth?: boolean;
  _retried?: boolean;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, skipAuth = false, _retried = false, headers: rawHeaders, ...rest } = options;

  const headers = new Headers(rawHeaders);
  if (body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (!skipAuth) {
    const accessToken = tokenStorage.getAccessToken();
    if (accessToken) {
      headers.set("Authorization", `Bearer ${accessToken}`);
    }
  }

  const requestEpoch = authEpoch;
  const response = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (
    response.status === 401 &&
    !skipAuth &&
    !_retried &&
    !AUTH_NO_REFRESH_PATHS.has(path) &&
    tokenStorage.getRefreshToken()
  ) {
    try {
      const newAccess = await performSingleFlightRefresh(requestEpoch);
      const retryHeaders = new Headers(rawHeaders);
      if (body !== undefined && !retryHeaders.has("Content-Type")) {
        retryHeaders.set("Content-Type", "application/json");
      }
      retryHeaders.set("Authorization", `Bearer ${newAccess}`);
      return await apiRequest<T>(path, {
        ...options,
        headers: retryHeaders,
        _retried: true,
      });
    } catch (err) {
      if (authEpoch === requestEpoch) {
        tokenStorage.clear();
        onUnauthorized?.();
      }
      throw err;
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
