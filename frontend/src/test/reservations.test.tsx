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

const unavailableBook = {
  id: 20,
  title: "Foundation",
  isbn: "9780553293357",
  category: { id: 1, name: "Sci-Fi", slug: "sci-fi", description: "" },
  authors: [{ id: 2, name: "Isaac Asimov", bio: "" }],
  publisher: "Gnome",
  publication_year: 1951,
  description: "Classic sci-fi.",
  total_copies: 1,
  available_copies: 0,
  on_hold_copies: 0,
  borrowed_copies: 1,
  waiting_count: 1,
  is_available: false,
  created_at: "2026-12-26T00:00:00Z",
  updated_at: "2026-12-26T00:00:00Z",
};

describe("Reservations UI flows", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetRefreshStateForTests();
  });

  it("lets a member join the reservation queue when no copy is available", async () => {
    tokenStorage.setTokens("tok", "ref");
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/auth/me/") return jsonResponse(memberUser);
      if (url === "/api/v1/books/20/") return jsonResponse(unavailableBook);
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
      if (url.startsWith("/api/v1/loans/")) {
        return jsonResponse({ count: 0, next: null, previous: null, results: [] });
      }
      if (url.startsWith("/api/v1/reservations/") && init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({ book_id: 20 });
        return jsonResponse({ id: 7, book: 20, status: "waiting", queue_position: 2 }, 201);
      }
      if (url.startsWith("/api/v1/reservations/")) {
        return jsonResponse({ count: 0, next: null, previous: null, results: [] });
      }
      return jsonResponse({}, 404);
    });

    renderApp("/catalog/20");
    const joinBtn = await screen.findByRole("button", { name: /join reservation queue/i });
    await user.click(joinBtn);
    expect(await screen.findByText(/position #2/i)).toBeInTheDocument();
  });

  it("shows queue position and Request Pickup button for ready holds", async () => {
    tokenStorage.setTokens("tok", "ref");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/v1/auth/me/") return jsonResponse(memberUser);
      if (url.startsWith("/api/v1/reservations/")) {
        return jsonResponse({
          count: 2,
          next: null,
          previous: null,
          results: [
            {
              id: 1,
              book: 20,
              book_title: "Foundation",
              book_isbn: "9780553293357",
              copy: 5,
              copy_barcode: "FND-001",
              member: 1,
              member_name: "Ada Lovelace",
              member_email: "member@library.test",
              status: "ready",
              queue_position: null,
              created_at: "2026-12-24T00:00:00Z",
              ready_at: "2026-12-26T00:00:00Z",
              hold_expires_at: "2026-12-28T00:00:00Z",
              fulfilled_at: null,
              cancelled_at: null,
            },
            {
              id: 2,
              book: 21,
              book_title: "Dune",
              book_isbn: "9780441172719",
              copy: null,
              copy_barcode: null,
              member: 1,
              member_name: "Ada Lovelace",
              member_email: "member@library.test",
              status: "waiting",
              queue_position: 3,
              created_at: "2026-12-25T00:00:00Z",
              ready_at: null,
              hold_expires_at: null,
              fulfilled_at: null,
              cancelled_at: null,
            },
          ],
        });
      }
      return jsonResponse({}, 404);
    });

    renderApp("/my-reservations");
    expect(await screen.findByText("Foundation")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /request pickup/i })).toBeInTheDocument();
    expect(screen.getByText("#3")).toBeInTheDocument();
  });
});
