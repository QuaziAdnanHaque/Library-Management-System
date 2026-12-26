import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { catalogApi } from "../api/catalog";
import { useAuth } from "../auth/AuthContext";
import { EmptyState, ErrorState, LoadingState } from "../components/PageState";
import { Pagination } from "../components/Pagination";
import { StatusBadge } from "../components/StatusBadge";

const PAGE_SIZE = 12;

const SORT_LABELS: Record<string, string> = {
  title: "Title (A–Z)",
  "-title": "Title (Z–A)",
  "-publication_year": "Newest published",
  "-available_copies": "Most available",
  "-created_at": "Recently added",
};

export function CatalogPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlSearch = searchParams.get("search") ?? "";
  const category = searchParams.get("category") ?? "";
  const available = searchParams.get("available") ?? "";
  const ordering = searchParams.get("ordering") ?? "title";
  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);

  const [searchInput, setSearchInput] = useState(urlSearch);

  useEffect(() => {
    setSearchInput(urlSearch);
  }, [urlSearch]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === urlSearch) return;
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      if (trimmed) next.set("search", trimmed);
      else next.delete("search");
      next.delete("page");
      setSearchParams(next, { replace: true });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, urlSearch, searchParams, setSearchParams]);

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setSearchParams(next);
  };

  const handleClearFilters = () => {
    setSearchInput("");
    setSearchParams(new URLSearchParams());
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    updateParam("search", searchInput.trim());
  };

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: () => catalogApi.listCategories(),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["books", { search: urlSearch, category, available, ordering, page }],
    queryFn: () =>
      catalogApi.listBooks({
        search: urlSearch,
        category,
        available,
        ordering,
        page,
        page_size: PAGE_SIZE,
      }),
  });

  const selectedCategoryName = categories.find((c) => c.slug === category)?.name ?? category;
  const hasActiveFilters = Boolean(urlSearch || category || available || ordering !== "title");

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Catalog</h1>
          <p className="page-subtitle">Search by title, author, or ISBN, and filter by category or availability.</p>
        </div>
        {(user?.role === "librarian" || user?.role === "admin") && (
          <Link to="/librarian/catalog" className="btn btn-secondary">
            Manage catalog
          </Link>
        )}
      </div>

      <form className="card filter-bar" onSubmit={handleSearchSubmit}>
        <div className="field">
          <label htmlFor="catalog-search">Search</label>
          <input
            id="catalog-search"
            type="search"
            className="input"
            placeholder="Title, author, or ISBN…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="catalog-category">Category</label>
          <select
            id="catalog-category"
            className="select"
            value={category}
            onChange={(e) => updateParam("category", e.target.value)}
          >
            <option value="">All categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.slug}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="catalog-availability">Availability</label>
          <select
            id="catalog-availability"
            className="select"
            value={available}
            onChange={(e) => updateParam("available", e.target.value)}
          >
            <option value="">All books</option>
            <option value="true">Available now</option>
            <option value="false">Unavailable</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="catalog-ordering">Sort by</label>
          <select
            id="catalog-ordering"
            className="select"
            value={ordering}
            onChange={(e) => updateParam("ordering", e.target.value === "title" ? "" : e.target.value)}
          >
            <option value="title">Title (A–Z)</option>
            <option value="-title">Title (Z–A)</option>
            <option value="-publication_year">Newest published</option>
            <option value="-available_copies">Most available</option>
            <option value="-created_at">Recently added</option>
          </select>
        </div>

        <div className="table-actions">
          <button type="submit" className="btn btn-primary">
            Search
          </button>
        </div>
      </form>

      {hasActiveFilters && (
        <div className="chips-row" aria-label="Active filters">
          {urlSearch && (
            <button
              type="button"
              className="filter-chip"
              onClick={() => {
                setSearchInput("");
                updateParam("search", "");
              }}
            >
              Search: {urlSearch} <span aria-hidden="true">×</span>
            </button>
          )}
          {category && (
            <button type="button" className="filter-chip" onClick={() => updateParam("category", "")}>
              Category: {selectedCategoryName} <span aria-hidden="true">×</span>
            </button>
          )}
          {available && (
            <button type="button" className="filter-chip" onClick={() => updateParam("available", "")}>
              {available === "true" ? "Available now" : "Unavailable"} <span aria-hidden="true">×</span>
            </button>
          )}
          {ordering !== "title" && (
            <button type="button" className="filter-chip" onClick={() => updateParam("ordering", "")}>
              Sort: {SORT_LABELS[ordering] ?? ordering} <span aria-hidden="true">×</span>
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleClearFilters}>
            Clear all
          </button>
        </div>
      )}

      {isLoading && <LoadingState message="Loading catalog…" />}
      {isError && <ErrorState message="Unable to load books from the catalog." onRetry={() => refetch()} />}

      {!isLoading && !isError && data && data.results.length === 0 && (
        <div className="card">
          <EmptyState
            title="No books match your search"
            description="Try a shorter search term or remove one of your active filters."
            action={
              hasActiveFilters ? (
                <button type="button" className="btn btn-secondary" onClick={handleClearFilters}>
                  Clear filters
                </button>
              ) : undefined
            }
          />
        </div>
      )}

      {!isLoading && !isError && data && data.results.length > 0 && (
        <>
          <div className="book-grid">
            {data.results.map((book) => {
              const tone = book.category.id % 6;
              const authorList = book.authors.map((a) => a.name).join(", ") || "Unknown author";
              return (
                <Link key={book.id} to={`/catalog/${book.id}`} className="book-card">
                  <div className={`book-cover cover-tone-${tone}`}>
                    <span className="book-cover-category">{book.category.name}</span>
                    <span className="book-cover-title">{book.title}</span>
                  </div>
                  <div className="book-card-body">
                    <div className="book-authors">{authorList}</div>
                    <div className="book-meta">
                      {book.isbn ? `ISBN ${book.isbn}` : "No ISBN"}
                      {book.publication_year ? ` · ${book.publication_year}` : ""}
                    </div>
                    <div className="book-card-footer">
                      <StatusBadge value={book.is_available ? "available" : "unavailable"} />
                      <span className="book-meta">
                        {book.available_copies} of {book.total_copies} available
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>

          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            totalCount={data.count}
            onPageChange={(nextPage) => updateParam("page", nextPage > 1 ? String(nextPage) : "")}
          />
        </>
      )}
    </div>
  );
}
