import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { catalogApi } from "../../api/catalog";
import { ApiError } from "../../api/client";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";

type Tab = "books" | "categories" | "authors";

export function ManageCatalogPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("books");
  const [page, setPage] = useState(1);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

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

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: () => catalogApi.listCategories(),
  });

  const { data: authorsData } = useQuery({
    queryKey: ["authors"],
    queryFn: () => catalogApi.listAuthors(),
  });

  const { data: booksData, isLoading: booksLoading } = useQuery({
    queryKey: ["manage-books", page],
    queryFn: () => catalogApi.listBooks({ page, page_size: 12, ordering: "-created_at" }),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["books"] });
    queryClient.invalidateQueries({ queryKey: ["manage-books"] });
    queryClient.invalidateQueries({ queryKey: ["categories"] });
    queryClient.invalidateQueries({ queryKey: ["authors"] });
  };

  const showError = (err: unknown, fallback: string) => {
    setFeedback({ type: "error", text: err instanceof ApiError ? err.message : fallback });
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
      setAuthorsInput("");
      setPublisher("");
      setPublicationYear("");
      setDescription("");
      setFeedback({ type: "success", text: `Added "${book.title}" to the catalog.` });
      invalidateAll();
    },
    onError: (err) => showError(err, "Failed to create book."),
  });

  const deleteBookMutation = useMutation({
    mutationFn: (id: number) => catalogApi.deleteBook(id),
    onSuccess: () => {
      setFeedback({ type: "success", text: "Book deleted." });
      invalidateAll();
    },
    onError: (err) => showError(err, "Could not delete book."),
  });

  const createCategoryMutation = useMutation({
    mutationFn: () => catalogApi.createCategory({ name: catName.trim(), description: catDescription.trim() }),
    onSuccess: (cat) => {
      setCatName("");
      setCatDescription("");
      setFeedback({ type: "success", text: `Created category "${cat.name}".` });
      invalidateAll();
    },
    onError: (err) => showError(err, "Could not create category."),
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: (id: number) => catalogApi.deleteCategory(id),
    onSuccess: () => {
      setFeedback({ type: "success", text: "Category deleted." });
      invalidateAll();
    },
    onError: (err) => showError(err, "Could not delete category."),
  });

  const createAuthorMutation = useMutation({
    mutationFn: () => catalogApi.createAuthor({ name: authorName.trim(), bio: authorBio.trim() }),
    onSuccess: (author) => {
      setAuthorName("");
      setAuthorBio("");
      setFeedback({ type: "success", text: `Created author "${author.name}".` });
      invalidateAll();
    },
    onError: (err) => showError(err, "Could not create author."),
  });

  const deleteAuthorMutation = useMutation({
    mutationFn: (id: number) => catalogApi.deleteAuthor(id),
    onSuccess: () => {
      setFeedback({ type: "success", text: "Author deleted." });
      invalidateAll();
    },
    onError: (err) => showError(err, "Could not delete author."),
  });

  const handleBookSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    createBookMutation.mutate();
  };

  const handleCategorySubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    createCategoryMutation.mutate();
  };

  const handleAuthorSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    createAuthorMutation.mutate();
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Manage Catalog</h1>
          <p className="page-subtitle">Add titles, categories, and authors. Open any book to manage its physical copies.</p>
        </div>
        <Link to="/catalog" className="btn btn-secondary">
          Browse Catalog
        </Link>
      </div>

      {feedback && (
        <div className={`alert alert-${feedback.type}`} role="alert">
          {feedback.text}
        </div>
      )}

      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "books"}
          className={`tab-btn${tab === "books" ? " active" : ""}`}
          onClick={() => setTab("books")}
        >
          Books ({booksData?.count ?? 0})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "categories"}
          className={`tab-btn${tab === "categories" ? " active" : ""}`}
          onClick={() => setTab("categories")}
        >
          Categories ({categories.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "authors"}
          className={`tab-btn${tab === "authors" ? " active" : ""}`}
          onClick={() => setTab("authors")}
        >
          Authors ({authorsData?.count ?? 0})
        </button>
      </div>

      {tab === "books" && (
        <>
          <div className="card">
            <h2>Add New Book</h2>
            <form className="form-grid" onSubmit={handleBookSubmit}>
              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="book-title">Title</label>
                  <input
                    id="book-title"
                    className="input"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="book-isbn">ISBN (optional)</label>
                  <input
                    id="book-isbn"
                    className="input"
                    placeholder="978-0-13-468599-1"
                    value={isbn}
                    onChange={(e) => setIsbn(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="book-category">Category</label>
                  <select
                    id="book-category"
                    className="select"
                    required
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                  >
                    <option value="">Select category…</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>{cat.name}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="book-authors">Authors (comma-separated)</label>
                  <input
                    id="book-authors"
                    className="input"
                    required
                    placeholder="Joshua Bloch, Brian Goetz"
                    value={authorsInput}
                    onChange={(e) => setAuthorsInput(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="book-publisher">Publisher</label>
                  <input
                    id="book-publisher"
                    className="input"
                    value={publisher}
                    onChange={(e) => setPublisher(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="book-year">Publication year</label>
                  <input
                    id="book-year"
                    type="number"
                    className="input"
                    min={1400}
                    max={2100}
                    value={publicationYear}
                    onChange={(e) => setPublicationYear(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="book-description">Description</label>
                <textarea
                  id="book-description"
                  className="textarea"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div>
                <button type="submit" className="btn btn-primary" disabled={createBookMutation.isPending}>
                  {createBookMutation.isPending ? "Saving…" : "Add Book"}
                </button>
              </div>
            </form>
          </div>

          <div className="card section-gap">
            <h2>Catalog Titles</h2>
            {booksLoading ? (
              <p>Loading books…</p>
            ) : !booksData || booksData.results.length === 0 ? (
              <div className="empty-state">No books in the catalog yet.</div>
            ) : (
              <>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Title</th>
                        <th>Authors</th>
                        <th>Category</th>
                        <th>ISBN</th>
                        <th>Copies</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {booksData.results.map((book) => (
                        <tr key={book.id}>
                          <td>
                            <Link to={`/catalog/${book.id}`}>{book.title}</Link>
                          </td>
                          <td>{book.authors.map((a) => a.name).join(", ")}</td>
                          <td>{book.category.name}</td>
                          <td className="mono">{book.isbn ?? "—"}</td>
                          <td>
                            <StatusBadge value={book.is_available ? "available" : "borrowed"} />{" "}
                            <span className="book-meta">
                              {book.available_copies}/{book.total_copies}
                            </span>
                          </td>
                          <td className="table-actions">
                            <Link to={`/catalog/${book.id}`} className="btn btn-secondary btn-sm">
                              Copies
                            </Link>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => deleteBookMutation.mutate(book.id)}
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={page} pageSize={12} totalCount={booksData.count} onPageChange={setPage} />
              </>
            )}
          </div>
        </>
      )}

      {tab === "categories" && (
        <div className="card">
          <h2>Categories</h2>
          <form className="filter-bar" onSubmit={handleCategorySubmit}>
            <div className="field">
              <label htmlFor="cat-name">Category name</label>
              <input id="cat-name" className="input" required value={catName} onChange={(e) => setCatName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="cat-desc">Description</label>
              <input id="cat-desc" className="input" value={catDescription} onChange={(e) => setCatDescription(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary" disabled={createCategoryMutation.isPending}>
              Add Category
            </button>
          </form>

          <div className="table-wrap">
            <table className="data-table">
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
                    <td>{cat.name}</td>
                    <td className="mono">{cat.slug}</td>
                    <td>{cat.description || "—"}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => deleteCategoryMutation.mutate(cat.id)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "authors" && (
        <div className="card">
          <h2>Authors</h2>
          <form className="filter-bar" onSubmit={handleAuthorSubmit}>
            <div className="field">
              <label htmlFor="author-name">Author name</label>
              <input id="author-name" className="input" required value={authorName} onChange={(e) => setAuthorName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="author-bio">Bio</label>
              <input id="author-bio" className="input" value={authorBio} onChange={(e) => setAuthorBio(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary" disabled={createAuthorMutation.isPending}>
              Add Author
            </button>
          </form>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Bio</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(authorsData?.results ?? []).map((author) => (
                  <tr key={author.id}>
                    <td>{author.name}</td>
                    <td>{author.bio || "—"}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => deleteAuthorMutation.mutate(author.id)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
