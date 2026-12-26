import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { catalogApi } from "../../api/catalog";
import { ApiError } from "../../api/client";
import type { Author, Book, Category } from "../../api/types";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Drawer } from "../../components/Drawer";
import { EmptyState, ErrorState, LoadingState, StatusNotice } from "../../components/PageState";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";

type Tab = "books" | "categories" | "authors";
type DeleteTarget =
  | { kind: "book"; item: Book }
  | { kind: "category"; item: Category }
  | { kind: "author"; item: Author };

export function ManageCatalogPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("books");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Book form state
  const [title, setTitle] = useState("");
  const [isbn, setIsbn] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [authorsInput, setAuthorsInput] = useState("");
  const [publisher, setPublisher] = useState("");
  const [publicationYear, setPublicationYear] = useState("");
  const [description, setDescription] = useState("");

  // Category form state
  const [catName, setCatName] = useState("");
  const [catDescription, setCatDescription] = useState("");

  // Author form state
  const [authorName, setAuthorName] = useState("");
  const [authorBio, setAuthorBio] = useState("");

  const { data: allCategories = [] } = useQuery({
    queryKey: ["categories", ""],
    queryFn: () => catalogApi.listCategories(),
  });

  const { data: categories = [], isLoading: catsLoading, isError: catsError, refetch: refetchCats } = useQuery({
    queryKey: ["categories", tab === "categories" ? search : ""],
    queryFn: () => catalogApi.listCategories(tab === "categories" ? search.trim() : undefined),
    enabled: tab === "categories",
  });

  const { data: authorsData, isLoading: authorsLoading, isError: authorsError, refetch: refetchAuthors } = useQuery({
    queryKey: ["authors", tab === "authors" ? search : ""],
    queryFn: () => catalogApi.listAuthors(tab === "authors" ? search.trim() : undefined),
  });

  const { data: booksData, isLoading: booksLoading, isError: booksError, refetch: refetchBooks } = useQuery({
    queryKey: ["manage-books", page, tab === "books" ? search : ""],
    queryFn: () => catalogApi.listBooks({ search: tab === "books" ? search.trim() : "", page, page_size: 12, ordering: "-created_at" }),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["books"] });
    queryClient.invalidateQueries({ queryKey: ["manage-books"] });
    queryClient.invalidateQueries({ queryKey: ["categories"] });
    queryClient.invalidateQueries({ queryKey: ["authors"] });
  };

  const createBookMutation = useMutation({
    mutationFn: () => {
      const authorNames = authorsInput
        .split(",")
        .map((n) => n.trim())
        .filter(Boolean);
      return catalogApi.createBook({
        title: title.trim(),
        isbn: isbn.trim() || null,
        category: Number(categoryId),
        author_names: authorNames,
        publisher: publisher.trim(),
        publication_year: publicationYear.trim() ? Number(publicationYear) : null,
        description: description.trim(),
      });
    },
    onSuccess: (book) => {
      setTitle("");
      setIsbn("");
      setCategoryId("");
      setAuthorsInput("");
      setPublisher("");
      setPublicationYear("");
      setDescription("");
      setFormError(null);
      setDrawerOpen(false);
      setFeedback({ type: "success", text: `Added "${book.title}" to the catalog.` });
      invalidateAll();
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.message : "Failed to create book."),
  });

  const createCategoryMutation = useMutation({
    mutationFn: () => catalogApi.createCategory({ name: catName.trim(), description: catDescription.trim() }),
    onSuccess: (cat) => {
      setCatName("");
      setCatDescription("");
      setFormError(null);
      setDrawerOpen(false);
      setFeedback({ type: "success", text: `Created category "${cat.name}".` });
      invalidateAll();
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.message : "Could not create category."),
  });

  const createAuthorMutation = useMutation({
    mutationFn: () => catalogApi.createAuthor({ name: authorName.trim(), bio: authorBio.trim() }),
    onSuccess: (author) => {
      setAuthorName("");
      setAuthorBio("");
      setFormError(null);
      setDrawerOpen(false);
      setFeedback({ type: "success", text: `Created author "${author.name}".` });
      invalidateAll();
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.message : "Could not create author."),
  });

  const deleteMutation = useMutation({
    mutationFn: async (target: DeleteTarget) => {
      if (target.kind === "book") await catalogApi.deleteBook(target.item.id);
      else if (target.kind === "category") await catalogApi.deleteCategory(target.item.id);
      else await catalogApi.deleteAuthor(target.item.id);
    },
    onSuccess: (_, target) => {
      const label = target.kind === "book" ? target.item.title : target.item.name;
      setDeleteTarget(null);
      setDeleteError(null);
      setFeedback({ type: "success", text: `Deleted ${target.kind} "${label}".` });
      invalidateAll();
    },
    onError: (err) => setDeleteError(err instanceof ApiError ? err.message : "Could not delete item."),
  });

  const switchTab = (nextTab: Tab) => {
    setTab(nextTab);
    setSearch("");
    setPage(1);
    setFormError(null);
    setDrawerOpen(false);
  };

  const addButtonLabel =
    tab === "books" ? "Add book" : tab === "categories" ? "Add category" : "Add author";

  const deleteName = deleteTarget
    ? deleteTarget.kind === "book"
      ? deleteTarget.item.title
      : deleteTarget.item.name
    : "";

  const handleBookSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    createBookMutation.mutate();
  };

  const handleCategorySubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    createCategoryMutation.mutate();
  };

  const handleAuthorSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    createAuthorMutation.mutate();
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Manage catalog</h1>
          <p className="page-subtitle">Open any book to manage its physical copies and barcodes.</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setFormError(null);
            setDrawerOpen(true);
          }}
        >
          {addButtonLabel}
        </button>
      </div>

      {feedback && (
        <StatusNotice type={feedback.type} text={feedback.text} onDismiss={() => setFeedback(null)} />
      )}

      <div className="tabs" role="tablist" aria-label="Catalog sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "books"}
          className={`tab-btn${tab === "books" ? " active" : ""}`}
          onClick={() => switchTab("books")}
        >
          <span>Books</span>
          <span className="tab-count">{booksData?.count ?? 0}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "categories"}
          className={`tab-btn${tab === "categories" ? " active" : ""}`}
          onClick={() => switchTab("categories")}
        >
          <span>Categories</span>
          <span className="tab-count">{allCategories.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "authors"}
          className={`tab-btn${tab === "authors" ? " active" : ""}`}
          onClick={() => switchTab("authors")}
        >
          <span>Authors</span>
          <span className="tab-count">{authorsData?.count ?? 0}</span>
        </button>
      </div>

      <div className="card">
        <div className="search-toolbar">
          <div className="field">
            <label htmlFor="manage-search">
              Search {tab}
            </label>
            <input
              id="manage-search"
              type="search"
              className="input"
              placeholder={
                tab === "books"
                  ? "Title, author, or ISBN…"
                  : tab === "categories"
                    ? "Category name…"
                    : "Author name…"
              }
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          {search && (
            <button type="button" className="btn btn-secondary" onClick={() => setSearch("")}>
              Clear
            </button>
          )}
        </div>

        {tab === "books" && (
          <>
            {booksLoading && <LoadingState message="Loading books…" />}
            {booksError && <ErrorState message="Could not load books." onRetry={() => refetchBooks()} />}
            {!booksLoading && !booksError && (!booksData || booksData.results.length === 0) && (
              <EmptyState
                title="No books found"
                description={search ? "Try a different search term." : "Add your first title to start cataloging copies."}
                action={
                  <button type="button" className="btn btn-primary" onClick={() => setDrawerOpen(true)}>
                    Add book
                  </button>
                }
              />
            )}
            {!booksLoading && !booksError && booksData && booksData.results.length > 0 && (
              <>
                <div className="table-wrap">
                  <table className="data-table responsive-table">
                    <thead>
                      <tr>
                        <th>Title</th>
                        <th>Authors</th>
                        <th>Category</th>
                        <th>ISBN</th>
                        <th>Availability</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {booksData.results.map((book) => (
                        <tr key={book.id}>
                          <td data-label="Title">
                            <Link to={`/catalog/${book.id}`}>{book.title}</Link>
                          </td>
                          <td data-label="Authors">{book.authors.map((a) => a.name).join(", ")}</td>
                          <td data-label="Category">{book.category.name}</td>
                          <td data-label="ISBN" className="mono">{book.isbn ?? "—"}</td>
                          <td data-label="Availability">
                            <StatusBadge value={book.is_available ? "available" : "unavailable"} />{" "}
                            <span className="book-meta">{book.available_copies}/{book.total_copies}</span>
                          </td>
                          <td className="td-actions">
                            <div className="table-actions">
                              <Link to={`/catalog/${book.id}`} className="btn btn-secondary btn-sm">
                                Copies
                              </Link>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeleteTarget({ kind: "book", item: book });
                                }}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={page} pageSize={12} totalCount={booksData.count} onPageChange={setPage} />
              </>
            )}
          </>
        )}

        {tab === "categories" && (
          <>
            {catsLoading && <LoadingState message="Loading categories…" />}
            {catsError && <ErrorState message="Could not load categories." onRetry={() => refetchCats()} />}
            {!catsLoading && !catsError && categories.length === 0 && (
              <EmptyState
                title="No categories found"
                description={search ? "Try a different search term." : "Create a category to organize books."}
                action={
                  <button type="button" className="btn btn-primary" onClick={() => setDrawerOpen(true)}>
                    Add category
                  </button>
                }
              />
            )}
            {!catsLoading && !catsError && categories.length > 0 && (
              <div className="table-wrap">
                <table className="data-table responsive-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Slug</th>
                      <th>Description</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categories.map((cat) => (
                      <tr key={cat.id}>
                        <td data-label="Name">{cat.name}</td>
                        <td data-label="Slug" className="mono">{cat.slug}</td>
                        <td data-label="Description">{cat.description || "—"}</td>
                        <td className="td-actions">
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget({ kind: "category", item: cat });
                            }}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === "authors" && (
          <>
            {authorsLoading && <LoadingState message="Loading authors…" />}
            {authorsError && <ErrorState message="Could not load authors." onRetry={() => refetchAuthors()} />}
            {!authorsLoading && !authorsError && (authorsData?.results.length ?? 0) === 0 && (
              <EmptyState
                title="No authors found"
                description={search ? "Try a different search term." : "Add an author before linking books."}
                action={
                  <button type="button" className="btn btn-primary" onClick={() => setDrawerOpen(true)}>
                    Add author
                  </button>
                }
              />
            )}
            {!authorsLoading && !authorsError && authorsData && authorsData.results.length > 0 && (
              <div className="table-wrap">
                <table className="data-table responsive-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Bio</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {authorsData.results.map((author) => (
                      <tr key={author.id}>
                        <td data-label="Name">{author.name}</td>
                        <td data-label="Bio">{author.bio || "—"}</td>
                        <td className="td-actions">
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget({ kind: "author", item: author });
                            }}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      <Drawer
        open={drawerOpen}
        title={addButtonLabel}
        onClose={() => setDrawerOpen(false)}
      >
        {formError && <StatusNotice type="error" text={formError} />}

        {tab === "books" && (
          <form className="form-grid" onSubmit={handleBookSubmit}>
            <div className="field">
              <label htmlFor="book-title">Title</label>
              <input id="book-title" className="input" required value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="book-isbn">ISBN (optional)</label>
              <input id="book-isbn" className="input mono" placeholder="978-0-13-468599-1" value={isbn} onChange={(e) => setIsbn(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="book-category">Category</label>
              <select id="book-category" className="select" required value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Select category…</option>
                {allCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="book-authors">Authors (comma-separated)</label>
              <input id="book-authors" className="input" required placeholder="Joshua Bloch, Brian Goetz" value={authorsInput} onChange={(e) => setAuthorsInput(e.target.value)} />
            </div>
            <div className="form-row-2">
              <div className="field">
                <label htmlFor="book-publisher">Publisher</label>
                <input id="book-publisher" className="input" value={publisher} onChange={(e) => setPublisher(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="book-year">Publication year</label>
                <input id="book-year" type="number" className="input" min={1400} max={2100} value={publicationYear} onChange={(e) => setPublicationYear(e.target.value)} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="book-description">Description</label>
              <textarea id="book-description" className="textarea" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <div className="dialog-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setDrawerOpen(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={createBookMutation.isPending}>
                {createBookMutation.isPending ? "Saving…" : "Save book"}
              </button>
            </div>
          </form>
        )}

        {tab === "categories" && (
          <form className="form-grid" onSubmit={handleCategorySubmit}>
            <div className="field">
              <label htmlFor="cat-name">Category name</label>
              <input id="cat-name" className="input" required value={catName} onChange={(e) => setCatName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="cat-desc">Description</label>
              <textarea id="cat-desc" className="textarea" rows={3} value={catDescription} onChange={(e) => setCatDescription(e.target.value)} />
            </div>
            <div className="dialog-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setDrawerOpen(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={createCategoryMutation.isPending}>
                {createCategoryMutation.isPending ? "Saving…" : "Save category"}
              </button>
            </div>
          </form>
        )}

        {tab === "authors" && (
          <form className="form-grid" onSubmit={handleAuthorSubmit}>
            <div className="field">
              <label htmlFor="author-name">Author name</label>
              <input id="author-name" className="input" required value={authorName} onChange={(e) => setAuthorName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="author-bio">Bio</label>
              <textarea id="author-bio" className="textarea" rows={3} value={authorBio} onChange={(e) => setAuthorBio(e.target.value)} />
            </div>
            <div className="dialog-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setDrawerOpen(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={createAuthorMutation.isPending}>
                {createAuthorMutation.isPending ? "Saving…" : "Save author"}
              </button>
            </div>
          </form>
        )}
      </Drawer>

      <ConfirmDialog
        open={deleteTarget !== null}
        title={deleteTarget ? `Delete ${deleteTarget.kind} "${deleteName}"?` : "Delete item?"}
        description="Items that are linked to existing books or circulation records cannot be deleted."
        confirmLabel="Delete"
        tone="danger"
        isSubmitting={deleteMutation.isPending}
        error={deleteError}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget);
        }}
      />
    </div>
  );
}
