import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { AuthProvider } from "../auth/AuthContext";
import { tokenStorage } from "../auth/tokenStorage";
import { resetRefreshStateForTests } from "../api/client";
import { formatDueDate } from "../utils/dates";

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

describe("Frontend redesign behaviors", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetRefreshStateForTests();
  });

  it("formats due dates relatively with short calendar date", () => {
    const now = new Date(2026, 11, 27); // 27 Dec 2026
    expect(formatDueDate("2026-12-30", now)).toBe("Due in 3 days (30 Dec)");
    expect(formatDueDate("2026-12-27", now)).toBe("Due today (27 Dec)");
    expect(formatDueDate("2026-12-24", now)).toBe("3 days overdue (24 Dec)");
  });

  it("shows Unavailable instead of Borrowed on Catalog when no copies are free", async () => {
    tokenStorage.setTokens("tok", "ref");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/v1/auth/me/") return jsonResponse(memberUser);
      if (url === "/api/v1/categories/") return jsonResponse([]);
      if (url.startsWith("/api/v1/books/")) {
        return jsonResponse({
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 30,
              title: "Foundation",
              isbn: "9780553293357",
              category: { id: 1, name: "Sci-Fi", slug: "sci-fi", description: "" },
              authors: [{ id: 1, name: "Isaac Asimov", bio: "" }],
              publisher: "",
              publication_year: 1951,
              description: "",
              total_copies: 1,
              available_copies: 0,
              on_hold_copies: 1,
              borrowed_copies: 0,
              waiting_count: 2,
              is_available: false,
              created_at: "2026-12-26T00:00:00Z",
              updated_at: "2026-12-26T00:00:00Z",
            },
          ],
        });
      }
      return jsonResponse({}, 404);
    });

    renderApp("/catalog");
    expect(await screen.findByText("Unavailable")).toBeInTheDocument();
    expect(screen.queryByText("Borrowed")).not.toBeInTheDocument();
  });

  it("explains why borrowing is blocked on book detail instead of showing a failing button", async () => {
    tokenStorage.setTokens("tok", "ref");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/v1/auth/me/") return jsonResponse(memberUser);
      if (url === "/api/v1/books/10/") {
        return jsonResponse({
          id: 10,
          title: "Dune",
          isbn: "9780441172719",
          category: { id: 1, name: "Sci-Fi", slug: "sci-fi", description: "" },
          authors: [{ id: 1, name: "Frank Herbert", bio: "" }],
          publisher: "",
          publication_year: 1965,
          description: "",
          total_copies: 2,
          available_copies: 2,
          on_hold_copies: 0,
          borrowed_copies: 0,
          waiting_count: 0,
          is_available: true,
          created_at: "2026-12-26T00:00:00Z",
          updated_at: "2026-12-26T00:00:00Z",
        });
      }
      if (url === "/api/v1/loans/my-status/") {
        return jsonResponse({
          active_loans_count: 1,
          requested_loans_count: 0,
          max_active_loans: 3,
          overdue_loans_count: 1,
          unpaid_fines_total: "0.00",
          fine_block_limit: "10.00",
          is_blocked_overdue: true,
          is_blocked_fines: false,
          is_limit_reached: false,
          can_request_more: false,
        });
      }
      if (url.startsWith("/api/v1/loans/") || url.startsWith("/api/v1/reservations/")) {
        return jsonResponse({ count: 0, next: null, previous: null, results: [] });
      }
      return jsonResponse({}, 404);
    });

    renderApp("/catalog/10");
    expect(await screen.findByText(/Borrowing and reservations are blocked/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /request to borrow/i })).not.toBeInTheDocument();
  });

  it("focuses Circulation search on load and lets librarian write a custom reject reason", async () => {
    tokenStorage.setTokens("tok", "ref");
    const user = userEvent.setup();
    let capturedReason = "";

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/auth/me/") return jsonResponse(librarianUser);
      if (url === "/api/v1/dashboard/librarian/") {
        return jsonResponse({
          counts: {
            pending_loan_requests: 1,
            active_loans: 0,
            overdue_loans: 0,
            early_return_requests: 0,
            pending_donations: 0,
            approved_donations: 0,
            ready_holds: 0,
            waiting_reservations: 0,
            unpaid_fines_count: 0,
            unpaid_fines_total: "0.00",
            available_copies: 1,
            on_hold_copies: 0,
            damaged_or_lost_copies: 0,
          },
          pending_loan_requests: [],
          overdue_loans: [],
          pending_donations: [],
          approved_donations: [],
          expiring_holds: [],
        });
      }
      if (url.includes("/reject/") && init?.method === "POST") {
        capturedReason = JSON.parse(String(init.body)).reason;
        return jsonResponse({ id: 5, book_title: "Dune", status: "rejected" });
      }
      if (url.startsWith("/api/v1/loans/")) {
        return jsonResponse({
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 5,
              book: 10,
              book_title: "Dune",
              book_isbn: "9780441172719",
              book_authors: ["Frank Herbert"],
              copy: null,
              copy_barcode: null,
              member: 1,
              member_name: "Ada Lovelace",
              member_email: "ada@library.test",
              status: "requested",
              requested_at: "2026-12-26T00:00:00Z",
              issued_by: null,
              issued_by_name: null,
              issued_at: null,
              due_date: null,
              renewal_count: 0,
              renewed_at: null,
              returned_at: null,
              received_by: null,
              received_by_name: null,
              return_condition: "",
              early_return_requested_at: null,
              early_return_note: "",
              notes: "",
              rejection_reason: "",
              is_overdue: false,
              days_overdue: 0,
              fine: null,
            },
          ],
        });
      }
      return jsonResponse({}, 404);
    });

    renderApp("/librarian/circulation");
    const searchBox = await screen.findByLabelText(/scan barcode or search loans/i);
    expect(searchBox).toHaveFocus();

    await user.click(await screen.findByRole("button", { name: /^reject$/i }));
    const reasonInput = await screen.findByLabelText(/reason for rejection/i);
    await user.type(reasonInput, "Copy is under repair.");
    await user.click(screen.getByRole("button", { name: /reject request/i }));

    await waitFor(() => {
      expect(capturedReason).toBe("Copy is under repair.");
    });
  });

  it("toggles password visibility on Sign in", async () => {
    const user = userEvent.setup();
    renderApp("/login");
    const passwordInput = await screen.findByLabelText(/password/i);
    expect(passwordInput).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("button", { name: /^show$/i }));
    expect(passwordInput).toHaveAttribute("type", "text");
    await user.click(screen.getByRole("button", { name: /^hide$/i }));
    expect(passwordInput).toHaveAttribute("type", "password");
  });

  it("lets a member request an early return with an optional note from My loans", async () => {
    tokenStorage.setTokens("tok", "ref");
    const user = userEvent.setup();
    let capturedNote = "";
    let requestedAt: string | null = null;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/auth/me/") return jsonResponse(memberUser);
      if (url === "/api/v1/settings/public/") {
        return jsonResponse({
          loan_days: 14,
          max_active_loans: 3,
          max_renewals: 1,
          fine_per_day: "1.00",
          fine_block_limit: "10.00",
          reservation_hold_hours: 48,
          currency: "USD",
        });
      }
      if (url === "/api/v1/loans/my-status/") {
        return jsonResponse({
          active_loans_count: 1,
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
      if (url.includes("/request-early-return/") && init?.method === "POST") {
        capturedNote = JSON.parse(String(init.body)).note;
        requestedAt = "2026-12-27T01:00:00Z";
        return jsonResponse({
          id: 7,
          book_title: "Dune",
          early_return_requested_at: requestedAt,
          early_return_note: capturedNote,
        });
      }
      if (url.startsWith("/api/v1/loans/")) {
        return jsonResponse({
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 7,
              book: 10,
              book_title: "Dune",
              book_isbn: "9780441172719",
              book_authors: ["Frank Herbert"],
              copy: 1,
              copy_barcode: "DUNE-01",
              member: 1,
              member_name: "Ada Lovelace",
              member_email: "member@library.test",
              status: "active",
              requested_at: "2026-12-20T00:00:00Z",
              issued_by: 2,
              issued_by_name: "Grace Hopper",
              issued_at: "2026-12-20T00:00:00Z",
              due_date: "2027-01-03",
              renewal_count: 0,
              renewed_at: null,
              returned_at: null,
              received_by: null,
              received_by_name: null,
              return_condition: "",
              early_return_requested_at: requestedAt,
              early_return_note: capturedNote,
              notes: "",
              rejection_reason: "",
              is_overdue: false,
              days_overdue: 0,
              fine: null,
            },
          ],
        });
      }
      return jsonResponse({}, 404);
    });

    renderApp("/my-loans");
    await user.click(await screen.findByRole("button", { name: /^return early$/i }));
    await user.type(await screen.findByLabelText(/drop-off note/i), "Dropping off at 10am");
    await user.click(screen.getByRole("button", { name: /^request early return$/i }));

    await waitFor(() => {
      expect(capturedNote).toBe("Dropping off at 10am");
    });
    expect(await screen.findByText(/Early return requested for "Dune"/i)).toBeInTheDocument();
  });

  it("registers a librarian account directly and stores auth tokens", async () => {
    tokenStorage.clear();
    const user = userEvent.setup();
    let capturedEmail = "";

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/auth/register-librarian/" && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { email: string };
        capturedEmail = body.email;
        return jsonResponse(
          {
            access: "lib-access",
            refresh: "lib-refresh",
            user: {
              ...librarianUser,
              email: "clara@athenaeum.local",
              first_name: "Clara",
              last_name: "Barton",
              full_name: "Clara Barton",
            },
          },
          201,
        );
      }
      if (url === "/api/v1/dashboard/librarian/") {
        return jsonResponse({
          counts: {
            pending_loan_requests: 0,
            active_loans: 0,
            overdue_loans: 0,
            early_return_requests: 0,
            pending_donations: 0,
            approved_donations: 0,
            ready_holds: 0,
            waiting_reservations: 0,
            unpaid_fines_count: 0,
            unpaid_fines_total: "0.00",
            available_copies: 0,
            on_hold_copies: 0,
            damaged_or_lost_copies: 0,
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

    renderApp("/register");
    await user.click(await screen.findByRole("tab", { name: /^librarian$/i }));
    await user.type(screen.getByLabelText(/first name/i), "Clara");
    await user.type(screen.getByLabelText(/last name/i), "Barton");
    await user.type(screen.getByLabelText(/email address/i), "clara@athenaeum.local");
    await user.type(screen.getByLabelText(/password/i), "StrongPassword!2026");
    await user.click(screen.getByRole("button", { name: /create librarian account/i }));

    await waitFor(() => {
      expect(capturedEmail).toBe("clara@athenaeum.local");
    });
    expect(tokenStorage.getAccessToken()).toBe("lib-access");
    expect(tokenStorage.getRefreshToken()).toBe("lib-refresh");
  });
});
