import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { catalogApi } from "../api/catalog";
import { useAuth } from "../auth/AuthContext";
import { Pagination } from "../components/Pagination";
import { StatusBadge } from "../components/StatusBadge";

const PAGE_SIZE = 12;

export function CatalogPage() {
  const { user } = useAuth();
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [category, setCategory] = useState("");
  const [available, setAvailable] = useState("");
  const [ordering, setOrdering] = useState("title");
  const [page, setPage] = useState(1);

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: () => catalogApi.listCategories(),
  });

  const { data, isLoading, isError } = useQuery({
    queryKey: ["books", { search: appliedSearch, category, available, ordering, page }],
    queryFn: () =>
      catalogApi.listBooks({
        search: appliedSearch,
        category,
        available,
        ordering,
        page,
        page_size: PAGE_SIZE,
      }),
  });

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAppliedSearch(searchInput.trim());
    setPage(1);
  };

  const handleClearFilters = () => {
    setSearchInput("");
    setAppliedSearch("");
    setCategory("");
    setAvailable("");
    setOrdering("title");
    setPage(1);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Library Catalog</h1>
          <p className="page-subtitle">Search by title, author, or ISBN, and filter by category or availability.</p>
        </div>
        {(user?.role === "librarian" || user?.role === "admin") && (
          <Link to="/librarian/catalog" className="btn btn-primary">
            Manage Catalog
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
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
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
            onChange={(e) => {
              setAvailable(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All books</option>
            <option value="true">Available now</option>
            <option value="false">None available</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="catalog-ordering">Sort by</label>
          <select
            id="catalog-ordering"
            className="select"
            value={ordering}
            onChange={(e) => {
              setOrdering(e.target.value);
              setPage(1);
            }}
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
          <button type="button" className="btn btn-secondary" onClick={handleClearFilters}>
            Reset
          </button>
        </div>
      </form>

      {isLoading && <div className="card">Loading catalog…</div>}
      {isError && (
        <div className="alert alert-error" role="alert">
          Unable to load books from the catalog.
        </div>
      )}

      {data && data.results.length === 0 && (
        <div className="card empty-state">
          <h2>No books found</h2>
          <p>Try adjusting your search terms or clearing active filters.</p>
        </div>
      )}

      {data && data.results.length > 0 && (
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
                      <StatusBadge value={book.is_available ? "available" : "borrowed"} />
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
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
