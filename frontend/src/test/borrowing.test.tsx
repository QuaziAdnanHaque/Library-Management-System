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

const bookDune = {
  id: 10,
  title: "Dune",
  isbn: "9780441172719",
  category: { id: 1, name: "Sci-Fi", slug: "sci-fi", description: "" },
  authors: [{ id: 1, name: "Frank Herbert", bio: "" }],
  publisher: "Chilton",
  publication_year: 1965,
  description: "Classic.",
  total_copies: 1,
  available_copies: 1,
  on_hold_copies: 0,
  borrowed_copies: 0,
  waiting_count: 0,
  is_available: true,
  created_at: "2026-12-26T00:00:00Z",
  updated_at: "2026-12-26T00:00:00Z",
};

describe("Borrowing, returns, and fines UI flows", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetRefreshStateForTests();
  });

  it("allows a member to request an available book from the detail page", async () => {
    tokenStorage.setTokens("tok", "ref");
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/auth/me/") return jsonResponse(memberUser);
      if (url === "/api/v1/books/10/") return jsonResponse(bookDune);
      if (url.startsWith("/api/v1/reservations/")) {
        return jsonResponse({ count: 0, next: null, previous: null, results: [] });
      }
      if (url === "/api/v1/loans/my-status/") {
        return jsonResponse({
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
        });
      }
      if (url.startsWith("/api/v1/loans/") && init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({ book_id: 10 });
        return jsonResponse({ id: 99, status: "requested" }, 201);
      }
      if (url.startsWith("/api/v1/loans/")) {
        return jsonResponse({ count: 0, next: null, previous: null, results: [] });
      }
      return jsonResponse({}, 404);
    });

    renderApp("/catalog/10");
    const borrowBtn = await screen.findByRole("button", { name: /request to borrow/i });
    await user.click(borrowBtn);

    expect(await screen.findByText(/Loan request submitted/i)).toBeInTheDocument();
  });

  it("shows overdue block banner and unpaid fines on My Loans page", async () => {
    tokenStorage.setTokens("tok", "ref");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/v1/auth/me/") return jsonResponse(memberUser);
      if (url === "/api/v1/loans/my-status/") {
        return jsonResponse({
          active_loans_count: 1,
          requested_loans_count: 0,
          max_active_loans: 3,
          overdue_loans_count: 1,
          unpaid_fines_total: "12.00",
          fine_block_limit: "10.00",
          is_blocked_overdue: true,
          is_blocked_fines: true,
          is_limit_reached: false,
          can_request_more: false,
        });
      }
      if (url.startsWith("/api/v1/loans/")) {
        return jsonResponse({ count: 0, next: null, previous: null, results: [] });
      }
      return jsonResponse({}, 404);
    });

    renderApp("/my-loans");
    expect(await screen.findByText(/Borrowing is blocked until your overdue book/i)).toBeInTheDocument();
    expect(await screen.findByText(/exceed the \$10.00 limit/i)).toBeInTheDocument();
  });

  it("allows a librarian to mark an unpaid fine as paid", async () => {
    tokenStorage.setTokens("tok", "ref");
    const user = userEvent.setup();
    let fineStatus = "unpaid";

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/auth/me/") return jsonResponse(librarianUser);
      if (url.startsWith("/api/v1/fines/5/pay/") && init?.method === "POST") {
        fineStatus = "paid";
        return jsonResponse({ id: 5, status: "paid" });
      }
      if (url.startsWith("/api/v1/fines/")) {
        return jsonResponse({
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 5,
              loan: 12,
              book_title: "Dune",
              copy_barcode: "DUNE-001",
              member: 1,
              member_name: "Ada Lovelace",
              member_email: "member@library.test",
              reason: "overdue",
              days_overdue: 3,
              rate_per_day: "1.00",
              amount: "3.00",
              status: fineStatus,
              resolved_by: null,
              resolved_by_name: null,
              resolved_at: null,
              notes: "",
              created_at: "2026-12-26T00:00:00Z",
            },
          ],
        });
      }
      return jsonResponse({}, 404);
    });

    renderApp("/librarian/fines");
    expect(await screen.findByText("$3.00")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /mark paid/i }));
    await user.click(await screen.findByRole("button", { name: /confirm payment/i }));
    expect(await screen.findByText(/Fine #5 marked as paid/i)).toBeInTheDocument();
  });
});
