import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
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

function renderApp(initialPath: string) {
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

const memberUser = {
  id: 1,
  email: "member@library.test",
  first_name: "Ada",
  last_name: "Lovelace",
  full_name: "Ada Lovelace",
  role: "member",
  membership_number: "MEM-1111AAAA",
  phone: "",
  date_joined: "2026-12-26T00:00:00Z",
};

const librarianUser = {
  ...memberUser,
  id: 2,
  email: "lib@library.test",
  first_name: "Grace",
  last_name: "Hopper",
  full_name: "Grace Hopper",
  role: "librarian",
  membership_number: null,
};

describe("Donations and dashboards UI flows", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetRefreshStateForTests();
  });

  it("lets a member submit a book donation", async () => {
    tokenStorage.setTokens("tok", "ref");
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/auth/me/") return jsonResponse(memberUser);
      if (url === "/api/v1/categories/") return jsonResponse([{ id: 1, name: "Software", slug: "software", description: "" }]);
      if (url.startsWith("/api/v1/donations/") && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        expect(body.title).toBe("Clean Code");
        return jsonResponse({ id: 4, title: "Clean Code", status: "pending" }, 201);
      }
      if (url.startsWith("/api/v1/donations/")) {
        return jsonResponse({ count: 0, next: null, previous: null, results: [] });
      }
      return jsonResponse({}, 404);
    });

    renderApp("/my-donations");
    await user.type(await screen.findByLabelText(/book title/i), "Clean Code");
    await user.type(screen.getByLabelText(/authors/i), "Robert C. Martin");
    await user.click(screen.getByRole("button", { name: /submit donation/i }));

    expect(await screen.findByText(/Donation proposal for "Clean Code" submitted/i)).toBeInTheDocument();
  });

  it("renders librarian dashboard KPIs and actionable tables", async () => {
    tokenStorage.setTokens("tok", "ref");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/v1/auth/me/") return jsonResponse(librarianUser);
      if (url === "/api/v1/dashboard/librarian/") {
        return jsonResponse({
          counts: {
            pending_loan_requests: 4,
            active_loans: 10,
            overdue_loans: 2,
            early_return_requests: 1,
            pending_donations: 3,
            approved_donations: 1,
            ready_holds: 2,
            waiting_reservations: 5,
            unpaid_fines_count: 3,
            unpaid_fines_total: "19.50",
            available_copies: 42,
            on_hold_copies: 2,
            damaged_or_lost_copies: 1,
          },
          pending_loan_requests: [],
          overdue_loans: [],
          pending_donations: [],
          approved_donations: [],
          expiring_holds: [],
        });
      }
      return jsonResponse({}, 404);
    });

    renderApp("/");
    expect(await screen.findByRole("heading", { name: "Welcome, Grace" })).toBeInTheDocument();
    expect(await screen.findByText("$19.50")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
  });
});
