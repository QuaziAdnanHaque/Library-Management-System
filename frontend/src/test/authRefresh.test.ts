import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  apiRequest,
  bumpAuthEpoch,
  resetRefreshStateForTests,
  setUnauthorizedHandler,
} from "../api/client";
import { tokenStorage } from "../auth/tokenStorage";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("API client single-flight JWT refresh", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    resetRefreshStateForTests();
    setUnauthorizedHandler(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("deduplicates parallel 401 responses into exactly one refresh request", async () => {
    tokenStorage.setTokens("expired-access", "old-refresh");

    let refreshCalls = 0;
    const seenAuthHeaders: string[] = [];

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const auth = new Headers(init?.headers).get("Authorization") ?? "";

      if (url === "/api/v1/auth/refresh/") {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 25));
        expect(JSON.parse(String(init?.body))).toEqual({ refresh: "old-refresh" });
        return jsonResponse({ access: "fresh-access", refresh: "fresh-refresh" });
      }

      seenAuthHeaders.push(auth);
      if (auth === "Bearer expired-access") {
        return jsonResponse(
          { error: { code: "token_not_valid", message: "Expired token", details: {} } },
          401,
        );
      }

      return jsonResponse({ endpoint: url, ok: true });
    });

    const results = await Promise.all([
      apiRequest<{ endpoint: string }>("/auth/me/"),
      apiRequest<{ endpoint: string }>("/settings/public/"),
      apiRequest<{ endpoint: string }>("/books/"),
    ]);

    expect(refreshCalls).toBe(1);
    expect(tokenStorage.getAccessToken()).toBe("fresh-access");
    expect(tokenStorage.getRefreshToken()).toBe("fresh-refresh");
    expect(results.map((r) => r.endpoint)).toEqual([
      "/api/v1/auth/me/",
      "/api/v1/settings/public/",
      "/api/v1/books/",
    ]);
    expect(seenAuthHeaders.filter((h) => h === "Bearer fresh-access")).toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(7); // 3 initial 401 + 1 refresh + 3 retries
  });

  it("clears tokens and notifies unauthorized handler when refresh fails", async () => {
    tokenStorage.setTokens("expired-access", "bad-refresh");
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input) === "/api/v1/auth/refresh/") {
        return jsonResponse(
          { error: { code: "token_not_valid", message: "Blacklisted", details: {} } },
          401,
        );
      }
      return jsonResponse(
        { error: { code: "token_not_valid", message: "Expired", details: {} } },
        401,
      );
    });

    await expect(apiRequest("/auth/me/")).rejects.toThrow("Blacklisted");
    expect(tokenStorage.getAccessToken()).toBeNull();
    expect(tokenStorage.getRefreshToken()).toBeNull();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("does not restore rotated tokens if logout happened while refresh was in flight", async () => {
    tokenStorage.setTokens("expired-access", "old-refresh");

    let resolveRefresh!: (resp: Response) => void;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input) === "/api/v1/auth/refresh/") {
        return new Promise<Response>((resolve) => {
          resolveRefresh = resolve;
        });
      }
      return jsonResponse(
        { error: { code: "token_not_valid", message: "Expired", details: {} } },
        401,
      );
    });

    const requestPromise = apiRequest("/auth/me/");
    // Wait for refresh fetch to be initiated
    await new Promise((resolve) => setTimeout(resolve, 10));

    // User logs out while refresh is still in flight
    bumpAuthEpoch();
    tokenStorage.clear();

    resolveRefresh(jsonResponse({ access: "late-access", refresh: "late-refresh" }));

    await expect(requestPromise).rejects.toThrow("Session was ended while refreshing tokens.");
    expect(tokenStorage.getAccessToken()).toBeNull();
    expect(tokenStorage.getRefreshToken()).toBeNull();
  });
});
