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
  email: "librarian@library.test",
  first_name: "Grace",
  last_name: "Hopper",
  full_name: "Grace Hopper",
  role: "librarian",
  membership_number: null,
};

const categories = [
  { id: 1, name: "Science Fiction", slug: "sci-fi", description: "" },
  { id: 2, name: "Computer Science", slug: "cs", description: "" },
];

const bookDune = {
  id: 10,
  title: "Dune",
  isbn: "9780441172719",
  category: categories[0],
  authors: [{ id: 1, name: "Frank Herbert", bio: "" }],
  publisher: "Chilton",
  publication_year: 1965,
  description: "Desert planet epic.",
  total_copies: 2,
  available_copies: 1,
  on_hold_copies: 0,
  borrowed_copies: 1,
  waiting_count: 0,
  is_available: true,
  created_at: "2026-12-26T00:00:00Z",
  updated_at: "2026-12-26T00:00:00Z",
};

const sampleCopy = {
  id: 50,
  book: 10,
  book_title: "Dune",
  barcode: "DUNE-001",
  condition: "good",
  status: "available",
  acquisition_source: "purchase",
  notes: "",
  created_at: "2026-12-26T00:00:00Z",
  updated_at: "2026-12-26T00:00:00Z",
};

describe("Catalog UI flows", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetRefreshStateForTests();
  });

  it("searches and filters books in the catalog", async () => {
    tokenStorage.setTokens("tok", "ref");
    const user = userEvent.setup();
    const seenUrls: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      seenUrls.push(url);
      if (url === "/api/v1/auth/me/") return jsonResponse(memberUser);
      if (url === "/api/v1/categories/") return jsonResponse(categories);
      if (url.startsWith("/api/v1/books/")) {
        return jsonResponse({ count: 1, next: null, previous: null, results: [bookDune] });
      }
      return jsonResponse({}, 404);
    });

    renderApp("/catalog");
    expect(await screen.findByText("Frank Herbert")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 available")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/search/i), "dune");
    await user.click(screen.getByRole("button", { name: /^search$/i }));

    await waitFor(() => {
      expect(seenUrls.some((u) => u.includes("search=dune"))).toBe(true);
    });

    await user.selectOptions(screen.getByLabelText(/category/i), "sci-fi");
    await waitFor(() => {
      expect(seenUrls.some((u) => u.includes("category=sci-fi"))).toBe(true);
    });

    await user.selectOptions(screen.getByLabelText(/availability/i), "true");
    await waitFor(() => {
      expect(seenUrls.some((u) => u.includes("available=true"))).toBe(true);
    });
  });

  it("hides physical copies table from members and redirects them from /librarian/catalog", async () => {
    tokenStorage.setTokens("tok", "ref");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/v1/auth/me/") return jsonResponse(memberUser);
      if (url === "/api/v1/books/10/") return jsonResponse(bookDune);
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
      if (url === "/api/v1/dashboard/member/") {
        return jsonResponse({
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
        });
      }
      return jsonResponse({}, 404);
    });

    const { unmount } = renderApp("/catalog/10");
    expect(await screen.findByRole("heading", { name: "Dune" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Physical Copies" })).not.toBeInTheDocument();
    unmount();

    renderApp("/librarian/catalog");
    expect(await screen.findByRole("heading", { name: "Welcome, Ada" })).toBeInTheDocument();
  });

  it("shows physical copies management to librarians", async () => {
    tokenStorage.setTokens("tok", "ref");
    const user = userEvent.setup();
    let copiesList = [sampleCopy];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/auth/me/") return jsonResponse(librarianUser);
      if (url === "/api/v1/books/10/") return jsonResponse(bookDune);
      if (url === "/api/v1/books/10/copies/") return jsonResponse(copiesList);
      if (url === "/api/v1/copies/" && init?.method === "POST") {
        const added = { ...sampleCopy, id: 51, barcode: "DUNE-002" };
        copiesList = [...copiesList, added];
        return jsonResponse(added, 201);
      }
      return jsonResponse({}, 404);
    });

    renderApp("/catalog/10");
    expect(await screen.findByRole("heading", { name: "Physical Copies" })).toBeInTheDocument();
    expect(await screen.findByText("DUNE-001")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/barcode/i), "DUNE-002");
    await user.click(screen.getByRole("button", { name: /add copy/i }));

    expect(await screen.findByText(/Added copy DUNE-002/i)).toBeInTheDocument();
    expect(await screen.findByText("DUNE-002")).toBeInTheDocument();
  });
});
