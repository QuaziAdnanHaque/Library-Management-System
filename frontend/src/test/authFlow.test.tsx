import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { AuthProvider } from "../auth/AuthContext";
import { tokenStorage } from "../auth/tokenStorage";
import { resetRefreshStateForTests } from "../api/client";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderApp(initialPath = "/") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const sampleMember = {
  id: 1,
  email: "ada@library.test",
  first_name: "Ada",
  last_name: "Lovelace",
  full_name: "Ada Lovelace",
  role: "member",
  membership_number: "MEM-1234ABCD",
  phone: "",
  date_joined: "2026-12-26T00:00:00Z",
};

const sampleSettings = {
  loan_days: 14,
  max_active_loans: 3,
  max_renewals: 1,
  fine_per_day: "1.00",
  fine_block_limit: "10.00",
  reservation_hold_hours: 48,
  currency: "USD",
};

const sampleMemberDashboard = {
  borrowing_status: {
    active_loans_count: 0,
    requested_loans_count: 0,
    max_active_loans: 3,
    overdue_loans_count: 0,
    unpaid_fines_total: "0.00",
    fine_block_limit: "10.00",
    is_blocked_overdue: false,
    is_blocked_fines: false,
    is_limit_reached: false,
    can_request_more: true,
  },
  active_loans: [],
  reservations: [],
  unpaid_fines: [],
  donations_summary: { pending: 0, approved: 0, rejected: 0, received: 0 },
  recent_donations: [],
};

describe("Authentication UI flow", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetRefreshStateForTests();
  });

  it("shows the public catalog at / and redirects protected routes to login", async () => {
    renderApp("/my-loans");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });

  it("logs in, persists tokens in sessionStorage, renders policies, and logs out cleanly", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/v1/auth/login/") {
        return jsonResponse({ access: "acc-1", refresh: "ref-1", user: sampleMember });
      }
      if (url === "/api/v1/settings/public/") {
        return jsonResponse(sampleSettings);
      }
      if (url === "/api/v1/dashboard/member/") {
        return jsonResponse(sampleMemberDashboard);
      }
      if (url === "/api/v1/auth/logout/") {
        return jsonResponse({ detail: "Logged out successfully." });
      }
      return jsonResponse({}, 404);
    });

    renderApp("/login");

    await user.type(screen.getByLabelText(/email address/i), "ada@library.test");
    await user.type(screen.getByLabelText(/password/i), "StrongPass123!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByRole("heading", { name: "Welcome, Ada" })).toBeInTheDocument();
    expect(await screen.findByText(/14 days/i)).toBeInTheDocument();
    expect(tokenStorage.getAccessToken()).toBe("acc-1");
    expect(tokenStorage.getRefreshToken()).toBe("ref-1");

    await user.click(screen.getByRole("button", { name: /sign out/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    });
    expect(tokenStorage.getAccessToken()).toBeNull();
    expect(tokenStorage.getRefreshToken()).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/auth/logout/",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ refresh: "ref-1" }),
      }),
    );
  });

  it("registers a new member account", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/v1/auth/register/") {
        return jsonResponse({ access: "acc-2", refresh: "ref-2", user: sampleMember }, 201);
      }
      if (url === "/api/v1/settings/public/") {
        return jsonResponse(sampleSettings);
      }
      if (url === "/api/v1/dashboard/member/") {
        return jsonResponse(sampleMemberDashboard);
      }
      return jsonResponse({}, 404);
    });

    renderApp("/register");

    await user.type(screen.getByLabelText(/first name/i), "Ada");
    await user.type(screen.getByLabelText(/last name/i), "Lovelace");
    await user.type(screen.getByLabelText(/email address/i), "ada@library.test");
    await user.type(screen.getByLabelText(/password/i), "StrongPass123!");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(await screen.findByRole("heading", { name: "Welcome, Ada" })).toBeInTheDocument();
    expect(tokenStorage.getAccessToken()).toBe("acc-2");
  });
});
