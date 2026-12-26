import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { catalogApi } from "../api/catalog";
import { circulationApi } from "../api/circulation";
import { ApiError } from "../api/client";
import { reservationsApi } from "../api/reservations";
import type { CopyCondition, CopyStatus } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { StatusBadge } from "../components/StatusBadge";

const CONDITIONS: CopyCondition[] = ["new", "good", "fair", "poor", "damaged"];
const EDITABLE_STATUSES: CopyStatus[] = ["available", "lost", "damaged"];

export function BookDetailPage() {
  const { id } = useParams<{ id: string }>();
  const bookId = Number(id);
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isStaff = user?.role === "librarian" || user?.role === "admin";

  const [barcode, setBarcode] = useState("");
  const [condition, setCondition] = useState<CopyCondition>("good");
  const [copyStatus, setCopyStatus] = useState<CopyStatus>("available");
  const [notes, setNotes] = useState("");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [borrowFeedback, setBorrowFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const { data: myBookReservations } = useQuery({
    queryKey: ["my-book-reservations", bookId],
    queryFn: () => reservationsApi.list({ book: bookId, page_size: 20 }),
    enabled: !isStaff && Boolean(user) && Number.isFinite(bookId) && bookId > 0,
  });

  const activeMemberReservation = (myBookReservations?.results ?? []).find(
    (r) => r.status === "ready" || r.status === "waiting",
  );

  const reserveMutation = useMutation({
    mutationFn: () => reservationsApi.create(bookId),
    onSuccess: (created) => {
      setBorrowFeedback({
        type: "success",
        text: `Added to the reservation queue at position #${created.queue_position ?? 1}.`,
      });
      queryClient.invalidateQueries({ queryKey: ["my-book-reservations", bookId] });
      queryClient.invalidateQueries({ queryKey: ["my-reservations"] });
      queryClient.invalidateQueries({ queryKey: ["book", bookId] });
    },
    onError: (err) => {
      setBorrowFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "Could not join reservation queue.",
      });
    },
  });

  const requestLoanMutation = useMutation({
    mutationFn: () => circulationApi.requestLoan(bookId),
    onSuccess: () => {
      setBorrowFeedback({
        type: "success",
        text: "Loan request submitted! A librarian will issue a physical copy when you pick it up.",
      });
      queryClient.invalidateQueries({ queryKey: ["my-loans"] });
      queryClient.invalidateQueries({ queryKey: ["borrowing-status"] });
    },
    onError: (err) => {
      setBorrowFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "Could not request this book.",
      });
    },
  });

  const { data: book, isLoading, isError } = useQuery({
    queryKey: ["book", bookId],
    queryFn: () => catalogApi.getBook(bookId),
    enabled: Number.isFinite(bookId) && bookId > 0,
  });

  const { data: copies = [] } = useQuery({
    queryKey: ["book-copies", bookId],
    queryFn: () => catalogApi.listBookCopies(bookId),
    enabled: isStaff && Number.isFinite(bookId) && bookId > 0,
  });

  const invalidateBook = () => {
    queryClient.invalidateQueries({ queryKey: ["book", bookId] });
    queryClient.invalidateQueries({ queryKey: ["book-copies", bookId] });
    queryClient.invalidateQueries({ queryKey: ["books"] });
  };

  const addCopyMutation = useMutation({
    mutationFn: () =>
      catalogApi.createCopy({
        book: bookId,
        barcode: barcode.trim() || undefined,
        condition,
        status: copyStatus,
        notes: notes.trim(),
      }),
    onSuccess: (created) => {
      setBarcode("");
      setCondition("good");
      setCopyStatus("available");
      setNotes("");
      setFeedback({ type: "success", text: `Added copy ${created.barcode}.` });
      invalidateBook();
    },
    onError: (err) => {
      setFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "Could not add copy.",
      });
    },
  });

  const updateCopyMutation = useMutation({
    mutationFn: ({ copyId, payload }: { copyId: number; payload: { status?: CopyStatus; condition?: CopyCondition } }) =>
      catalogApi.updateCopy(copyId, payload),
    onSuccess: () => {
      setFeedback({ type: "success", text: "Copy updated." });
      invalidateBook();
    },
    onError: (err) => {
      setFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "Could not update copy.",
      });
    },
  });

  const deleteCopyMutation = useMutation({
    mutationFn: (copyId: number) => catalogApi.deleteCopy(copyId),
    onSuccess: () => {
      setFeedback({ type: "success", text: "Copy deleted." });
      invalidateBook();
    },
    onError: (err) => {
      setFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "Could not delete copy.",
      });
    },
  });

  const handleAddCopy = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);
    addCopyMutation.mutate();
  };

  if (isLoading) {
    return <div className="card">Loading book details…</div>;
  }

  if (isError || !book) {
    return (
      <div>
        <Link to="/catalog" className="breadcrumb">← Back to Catalog</Link>
        <div className="alert alert-error" role="alert">Book not found.</div>
      </div>
    );
  }

  const tone = book.category.id % 6;
  const authorList = book.authors.map((a) => a.name).join(", ") || "Unknown author";

  return (
    <div>
      <Link to="/catalog" className="breadcrumb">← Back to Catalog</Link>

      <div className="card detail-hero">
        <div className={`detail-cover cover-tone-${tone}`}>
          <span className="book-cover-category">{book.category.name}</span>
          <span className="detail-cover-title">{book.title}</span>
          <span className="book-cover-category">{book.publication_year ?? ""}</span>
        </div>

        <div>
          <div className="page-header">
            <div>
              <h1>{book.title}</h1>
              <p className="page-subtitle">By {authorList}</p>
            </div>
            <StatusBadge value={book.is_available ? "available" : "borrowed"} />
          </div>

          <dl className="detail-list">
            <div className="detail-row">
              <dt className="detail-key">Category</dt>
              <dd className="detail-value">{book.category.name}</dd>
            </div>
            <div className="detail-row">
              <dt className="detail-key">ISBN</dt>
              <dd className="detail-value mono">{book.isbn ?? "Not assigned"}</dd>
            </div>
            <div className="detail-row">
              <dt className="detail-key">Publisher</dt>
              <dd className="detail-value">{book.publisher || "—"}</dd>
            </div>
            <div className="detail-row">
              <dt className="detail-key">Publication year</dt>
              <dd className="detail-value">{book.publication_year ?? "—"}</dd>
            </div>
          </dl>

          {book.description && <p className="description-text">{book.description}</p>}
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">Total Copies</div>
          <div className="stat-value">{book.total_copies}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Available</div>
          <div className="stat-value">{book.available_copies}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">On Hold</div>
          <div className="stat-value">{book.on_hold_copies}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Borrowed</div>
          <div className="stat-value">{book.borrowed_copies}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Waitlist</div>
          <div className="stat-value">{book.waiting_count}</div>
        </div>
      </div>

      {!isStaff && (
        <div className="card section-gap">
          <div className="section-header">
            <div>
              <h2>{book.is_available || activeMemberReservation?.status === "ready" ? "Borrow This Book" : "Reserve This Book"}</h2>
              <p className="page-subtitle">
                {activeMemberReservation?.status === "ready"
                  ? "A copy is currently on hold for you! Submit a pickup request before your hold expires."
                  : activeMemberReservation?.status === "waiting"
                    ? `You are #${activeMemberReservation.queue_position ?? 1} in the reservation queue.`
                    : book.is_available
                      ? "Request a copy and pick it up at the desk once issued by a librarian."
                      : "All copies are currently unavailable. Join the FIFO waitlist to hold the next returned copy for 48 hours."}
              </p>
            </div>
            {book.is_available || activeMemberReservation?.status === "ready" ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={requestLoanMutation.isPending}
                onClick={() => {
                  setBorrowFeedback(null);
                  requestLoanMutation.mutate();
                }}
              >
                {requestLoanMutation.isPending ? "Requesting…" : "Request to Borrow"}
              </button>
            ) : activeMemberReservation?.status === "waiting" ? (
              <Link to="/my-reservations" className="btn btn-secondary">
                View My Reservations
              </Link>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={reserveMutation.isPending}
                onClick={() => {
                  setBorrowFeedback(null);
                  reserveMutation.mutate();
                }}
              >
                {reserveMutation.isPending ? "Joining…" : "Join Reservation Queue"}
              </button>
            )}
          </div>
          {borrowFeedback && (
            <div className={`alert alert-${borrowFeedback.type}`} role="alert">
              {borrowFeedback.text}
            </div>
          )}
        </div>
      )}

      {isStaff && (
        <div className="card section-gap">
          <div className="section-header">
            <h2>Physical Copies</h2>
          </div>

          {feedback && (
            <div className={`alert alert-${feedback.type}`} role="alert">
              {feedback.text}
            </div>
          )}

          <form className="filter-bar" onSubmit={handleAddCopy}>
            <div className="field">
              <label htmlFor="copy-barcode">Barcode (optional)</label>
              <input
                id="copy-barcode"
                className="input"
                placeholder="Auto-generated if blank"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="copy-condition">Condition</label>
              <select
                id="copy-condition"
                className="select"
                value={condition}
                onChange={(e) => setCondition(e.target.value as CopyCondition)}
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="copy-status">Initial status</label>
              <select
                id="copy-status"
                className="select"
                value={copyStatus}
                onChange={(e) => setCopyStatus(e.target.value as CopyStatus)}
              >
                {EDITABLE_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="copy-notes">Notes</label>
              <input
                id="copy-notes"
                className="input"
                placeholder="Shelf or condition note"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={addCopyMutation.isPending}>
              Add Copy
            </button>
          </form>

          {copies.length === 0 ? (
            <div className="empty-state">No physical copies registered for this book yet.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Barcode</th>
                    <th>Condition</th>
                    <th>Status</th>
                    <th>Source</th>
                    <th>Notes</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {copies.map((copy) => {
                    const workflowLocked = copy.status === "borrowed" || copy.status === "on_hold";
                    return (
                      <tr key={copy.id}>
                        <td className="mono">{copy.barcode}</td>
                        <td>
                          <select
                            aria-label={`Condition for ${copy.barcode}`}
                            className="select"
                            value={copy.condition}
                            onChange={(e) =>
                              updateCopyMutation.mutate({
                                copyId: copy.id,
                                payload: { condition: e.target.value as CopyCondition },
                              })
                            }
                          >
                            {CONDITIONS.map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </td>
                        <td>
                          {workflowLocked ? (
                            <StatusBadge value={copy.status} />
                          ) : (
                            <select
                              aria-label={`Status for ${copy.barcode}`}
                              className="select"
                              value={copy.status}
                              onChange={(e) =>
                                updateCopyMutation.mutate({
                                  copyId: copy.id,
                                  payload: { status: e.target.value as CopyStatus },
                                })
                              }
                            >
                              {EDITABLE_STATUSES.map((s) => (
                                <option key={s} value={s}>{s}</option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td><StatusBadge value={copy.acquisition_source} /></td>
                        <td>{copy.notes || "—"}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={workflowLocked || deleteCopyMutation.isPending}
                            onClick={() => deleteCopyMutation.mutate(copy.id)}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
