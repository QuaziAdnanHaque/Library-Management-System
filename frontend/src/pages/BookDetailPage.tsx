import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { catalogApi } from "../api/catalog";
import { circulationApi } from "../api/circulation";
import { ApiError } from "../api/client";
import { reservationsApi } from "../api/reservations";
import type { BookCopy, CopyCondition, CopyStatus } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState, ErrorState, LoadingState, StatusNotice } from "../components/PageState";
import { StatusBadge } from "../components/StatusBadge";
import { formatDueDate, formatHoldDeadline } from "../utils/dates";

const CONDITIONS: CopyCondition[] = ["new", "good", "fair", "poor", "damaged"];
const EDITABLE_STATUSES: CopyStatus[] = ["available", "lost", "damaged"];

export function BookDetailPage() {
  const { id } = useParams<{ id: string }>();
  const bookId = Number(id);
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isStaff = user?.role === "librarian" || user?.role === "admin";
  const isMember = user?.role === "member";

  const [barcode, setBarcode] = useState("");
  const [condition, setCondition] = useState<CopyCondition>("good");
  const [copyStatus, setCopyStatus] = useState<CopyStatus>("available");
  const [notes, setNotes] = useState("");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [borrowFeedback, setBorrowFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [deletingCopy, setDeletingCopy] = useState<BookCopy | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const { data: book, isLoading, isError, refetch } = useQuery({
    queryKey: ["book", bookId],
    queryFn: () => catalogApi.getBook(bookId),
    enabled: Number.isFinite(bookId) && bookId > 0,
  });

  const { data: myBookReservations } = useQuery({
    queryKey: ["my-book-reservations", bookId],
    queryFn: () => reservationsApi.list({ book: bookId, page_size: 20 }),
    enabled: isMember && Number.isFinite(bookId) && bookId > 0,
  });

  const { data: myBookLoans } = useQuery({
    queryKey: ["my-book-loans", bookId],
    queryFn: () => circulationApi.listLoans({ book: bookId, page_size: 10 }),
    enabled: isMember && Number.isFinite(bookId) && bookId > 0,
  });

  const { data: borrowingStatus } = useQuery({
    queryKey: ["borrowing-status"],
    queryFn: () => circulationApi.myBorrowingStatus(),
    enabled: isMember,
  });

  const { data: copies = [] } = useQuery({
    queryKey: ["book-copies", bookId],
    queryFn: () => catalogApi.listBookCopies(bookId),
    enabled: isStaff && Number.isFinite(bookId) && bookId > 0,
  });

  const activeMemberReservation = (myBookReservations?.results ?? []).find(
    (r) => r.status === "ready" || r.status === "waiting",
  );
  const activeMemberLoan = (myBookLoans?.results ?? []).find(
    (l) => l.status === "active" || l.status === "requested",
  );

  const invalidateBook = () => {
    queryClient.invalidateQueries({ queryKey: ["book", bookId] });
    queryClient.invalidateQueries({ queryKey: ["book-copies", bookId] });
    queryClient.invalidateQueries({ queryKey: ["books"] });
  };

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
        text: "Loan request submitted. Pick it up at the desk once a librarian issues a copy.",
      });
      queryClient.invalidateQueries({ queryKey: ["my-book-loans", bookId] });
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
      const removedBarcode = deletingCopy?.barcode ?? "copy";
      setDeletingCopy(null);
      setDeleteError(null);
      setFeedback({ type: "success", text: `Deleted copy ${removedBarcode}.` });
      invalidateBook();
    },
    onError: (err) => {
      setDeleteError(err instanceof ApiError ? err.message : "Could not delete copy.");
    },
  });

  const handleAddCopy = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);
    addCopyMutation.mutate();
  };

  if (isLoading) {
    return <LoadingState message="Loading book details…" />;
  }

  if (isError || !book) {
    return (
      <div>
        <Link to="/catalog" className="breadcrumb">← Back to catalog</Link>
        <ErrorState message="Book not found or could not be loaded." onRetry={() => refetch()} />
      </div>
    );
  }

  const tone = book.category.id % 6;
  const authorList = book.authors.map((a) => a.name).join(", ") || "Unknown author";

  const renderPrimaryMemberAction = () => {
    if (activeMemberLoan?.status === "active") {
      return (
        <div className="detail-primary-action" role="status">
          <strong>You currently have this book borrowed.</strong>
          <span className={activeMemberLoan.is_overdue ? "overdue-line" : "field-hint"}>
            {formatDueDate(activeMemberLoan.due_date)}
          </span>
          <Link to="/my-loans" className="btn btn-secondary btn-sm">
            View in My loans
          </Link>
        </div>
      );
    }

    if (activeMemberLoan?.status === "requested") {
      return (
        <div className="detail-primary-action" role="status">
          <strong>You already have a pending pickup request for this book.</strong>
          <span className="field-hint">Wait for a librarian to issue a copy at the desk.</span>
          <Link to="/my-loans" className="btn btn-secondary btn-sm">
            View in My loans
          </Link>
        </div>
      );
    }

    if (activeMemberReservation?.status === "waiting") {
      return (
        <div className="detail-primary-action" role="status">
          <strong>You are #{activeMemberReservation.queue_position ?? 1} in the reservation queue.</strong>
          <span className="field-hint">We will hold the next returned copy for 48 hours once it is your turn.</span>
          <Link to="/my-reservations" className="btn btn-secondary btn-sm">
            View reservations
          </Link>
        </div>
      );
    }

    if (borrowingStatus?.is_blocked_overdue) {
      return (
        <div className="detail-primary-action detail-primary-action-blocked" role="alert">
          <strong>Borrowing and reservations are blocked.</strong>
          <span>Return your overdue {borrowingStatus.overdue_loans_count === 1 ? "book" : "books"} first.</span>
          <Link to="/my-loans" className="btn btn-secondary btn-sm">
            Go to My loans
          </Link>
        </div>
      );
    }

    if (borrowingStatus?.is_blocked_fines) {
      return (
        <div className="detail-primary-action detail-primary-action-blocked" role="alert">
          <strong>Borrowing and reservations are blocked.</strong>
          <span>
            Unpaid fines (${borrowingStatus.unpaid_fines_total}) exceed the ${borrowingStatus.fine_block_limit} limit.
          </span>
          <Link to="/my-fines" className="btn btn-secondary btn-sm">
            Go to My fines
          </Link>
        </div>
      );
    }

    const canBorrowNow = book.is_available || activeMemberReservation?.status === "ready";

    if (canBorrowNow && borrowingStatus?.is_limit_reached) {
      return (
        <div className="detail-primary-action detail-primary-action-blocked" role="alert">
          <strong>Loan limit reached ({borrowingStatus.active_loans_count + borrowingStatus.requested_loans_count} of {borrowingStatus.max_active_loans}).</strong>
          <span>Return a book or cancel a pending request before borrowing another.</span>
          <Link to="/my-loans" className="btn btn-secondary btn-sm">
            Go to My loans
          </Link>
        </div>
      );
    }

    if (canBorrowNow) {
      return (
        <div className="detail-primary-action">
          {activeMemberReservation?.status === "ready" && (
            <span className="field-hint">
              A copy is held for you until {formatHoldDeadline(activeMemberReservation.hold_expires_at)}.
            </span>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={requestLoanMutation.isPending}
            onClick={() => {
              setBorrowFeedback(null);
              requestLoanMutation.mutate();
            }}
          >
            {requestLoanMutation.isPending ? "Requesting…" : "Request to borrow"}
          </button>
        </div>
      );
    }

    return (
      <div className="detail-primary-action">
        <span className="field-hint">
          No copies are free right now ({book.waiting_count} waiting). Join the queue to hold the next returned copy.
        </span>
        <button
          type="button"
          className="btn btn-primary"
          disabled={reserveMutation.isPending}
          onClick={() => {
            setBorrowFeedback(null);
            reserveMutation.mutate();
          }}
        >
          {reserveMutation.isPending ? "Joining…" : "Join reservation queue"}
        </button>
      </div>
    );
  };

  return (
    <div>
      <Link to="/catalog" className="breadcrumb">← Back to catalog</Link>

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
            <StatusBadge value={book.is_available ? "available" : "unavailable"} />
          </div>

          <div className="book-meta">
            {book.available_copies} of {book.total_copies} available · {book.on_hold_copies} on hold · {book.borrowed_copies} borrowed · {book.waiting_count} waiting
          </div>

          {!user && (
            <div className="detail-primary-action">
              <span className="field-hint">
                {book.is_available
                  ? "Sign in to request to borrow this book."
                  : `No copies are free right now (${book.waiting_count} waiting). Sign in to join the reservation queue.`}
              </span>
              <Link to="/login" className="btn btn-primary">
                {book.is_available ? "Sign in to borrow" : "Sign in to reserve"}
              </Link>
            </div>
          )}
          {isMember && renderPrimaryMemberAction()}
          {borrowFeedback && (
            <StatusNotice type={borrowFeedback.type} text={borrowFeedback.text} onDismiss={() => setBorrowFeedback(null)} />
          )}

          <dl className="detail-list section-gap">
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

      {isStaff && (
        <div className="card section-gap">
          <div className="section-header">
            <h2>Physical Copies</h2>
          </div>

          {feedback && (
            <StatusNotice type={feedback.type} text={feedback.text} onDismiss={() => setFeedback(null)} />
          )}

          <form className="filter-bar" onSubmit={handleAddCopy}>
            <div className="field">
              <label htmlFor="copy-barcode">Barcode (optional)</label>
              <input
                id="copy-barcode"
                className="input mono"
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
                  <option key={c} value={c}>
                    {c.charAt(0).toUpperCase() + c.slice(1)}
                  </option>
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
                  <option key={s} value={s}>
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </option>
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
              {addCopyMutation.isPending ? "Adding…" : "Add copy"}
            </button>
          </form>

          {copies.length === 0 ? (
            <EmptyState
              title="No physical copies yet"
              description="Add a copy above so members can borrow this book."
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table responsive-table">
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
                        <td data-label="Barcode" className="mono">{copy.barcode}</td>
                        <td data-label="Condition">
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
                              <option key={c} value={c}>
                                {c.charAt(0).toUpperCase() + c.slice(1)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td data-label="Status">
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
                                <option key={s} value={s}>
                                  {s.charAt(0).toUpperCase() + s.slice(1)}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td data-label="Source"><StatusBadge value={copy.acquisition_source} /></td>
                        <td data-label="Notes">{copy.notes || "—"}</td>
                        <td className="td-actions">
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={workflowLocked || deleteCopyMutation.isPending}
                            title={workflowLocked ? `Cannot delete while ${copy.status.replace("_", " ")}` : undefined}
                            onClick={() => {
                              setDeleteError(null);
                              setDeletingCopy(copy);
                            }}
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

      <ConfirmDialog
        open={deletingCopy !== null}
        title={deletingCopy ? `Delete copy ${deletingCopy.barcode}?` : "Delete copy?"}
        description={
          deletingCopy
            ? `This permanently removes copy ${deletingCopy.barcode} from "${book.title}". Copies with circulation history cannot be deleted.`
            : ""
        }
        confirmLabel="Delete copy"
        tone="danger"
        isSubmitting={deleteCopyMutation.isPending}
        error={deleteError}
        onCancel={() => {
          setDeletingCopy(null);
          setDeleteError(null);
        }}
        onConfirm={() => {
          if (deletingCopy) deleteCopyMutation.mutate(deletingCopy.id);
        }}
      />
    </div>
  );
}
