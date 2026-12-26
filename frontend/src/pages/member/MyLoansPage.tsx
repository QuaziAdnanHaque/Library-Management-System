import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { authApi } from "../../api/auth";
import { circulationApi } from "../../api/circulation";
import { ApiError } from "../../api/client";
import type { Loan } from "../../api/types";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { EmptyState, ErrorState, LoadingState, StatusNotice } from "../../components/PageState";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";
import { formatDueDate, formatShortDate } from "../../utils/dates";

export function MyLoansPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = searchParams.get("status") ?? "";
  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);

  const [cancellingLoan, setCancellingLoan] = useState<Loan | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [earlyReturnLoan, setEarlyReturnLoan] = useState<Loan | null>(null);
  const [earlyReturnError, setEarlyReturnError] = useState<string | null>(null);
  const [cancelEarlyLoan, setCancelEarlyLoan] = useState<Loan | null>(null);
  const [cancelEarlyError, setCancelEarlyError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const { data: settings } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => authApi.publicSettings(),
  });

  const { data: borrowingStatus } = useQuery({
    queryKey: ["borrowing-status"],
    queryFn: () => circulationApi.myBorrowingStatus(),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["my-loans", { statusFilter, page }],
    queryFn: () => circulationApi.listLoans({ status: statusFilter, ordering: "due_date", page, page_size: 12 }),
  });

  const setStatusFilter = (nextStatus: string) => {
    const next = new URLSearchParams(searchParams);
    if (nextStatus) next.set("status", nextStatus);
    else next.delete("status");
    next.delete("page");
    setSearchParams(next);
  };

  const setPage = (nextPage: number) => {
    const next = new URLSearchParams(searchParams);
    if (nextPage > 1) next.set("page", String(nextPage));
    else next.delete("page");
    setSearchParams(next);
  };

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["my-loans"] });
    queryClient.invalidateQueries({ queryKey: ["borrowing-status"] });
    queryClient.invalidateQueries({ queryKey: ["member-dashboard"] });
  };

  const renewMutation = useMutation({
    mutationFn: (loanId: number) => circulationApi.renewLoan(loanId),
    onSuccess: (loan) => {
      setFeedback({ type: "success", text: `Renewed "${loan.book_title}" — ${formatDueDate(loan.due_date)}.` });
      invalidate();
    },
    onError: (err) => setFeedback({ type: "error", text: err instanceof ApiError ? err.message : "Could not renew loan." }),
  });

  const cancelMutation = useMutation({
    mutationFn: (loanId: number) => circulationApi.cancelLoan(loanId),
    onSuccess: (loan) => {
      setCancellingLoan(null);
      setCancelError(null);
      setFeedback({ type: "success", text: `Cancelled request for "${loan.book_title}".` });
      invalidate();
    },
    onError: (err) => setCancelError(err instanceof ApiError ? err.message : "Could not cancel request."),
  });

  const requestEarlyReturnMutation = useMutation({
    mutationFn: ({ loanId, note }: { loanId: number; note: string }) =>
      circulationApi.requestEarlyReturn(loanId, note),
    onSuccess: (loan) => {
      setEarlyReturnLoan(null);
      setEarlyReturnError(null);
      setFeedback({
        type: "success",
        text: `Early return requested for "${loan.book_title}". Please bring the copy to the front desk for inspection.`,
      });
      invalidate();
    },
    onError: (err) => setEarlyReturnError(err instanceof ApiError ? err.message : "Could not request early return."),
  });

  const cancelEarlyReturnMutation = useMutation({
    mutationFn: (loanId: number) => circulationApi.cancelEarlyReturn(loanId),
    onSuccess: (loan) => {
      setCancelEarlyLoan(null);
      setCancelEarlyError(null);
      setFeedback({ type: "success", text: `Cancelled early return request for "${loan.book_title}".` });
      invalidate();
    },
    onError: (err) => setCancelEarlyError(err instanceof ApiError ? err.message : "Could not cancel early return request."),
  });

  const getRenewBlockReason = (loan: Loan): string | null => {
    if (loan.is_overdue) return "Overdue loans cannot be renewed.";
    if (settings && loan.renewal_count >= settings.max_renewals) {
      return `Renewal limit reached (${loan.renewal_count} of ${settings.max_renewals} used).`;
    }
    if (borrowingStatus?.is_blocked_overdue) return "Return overdue books first.";
    if (borrowingStatus?.is_blocked_fines) return "Unpaid fines exceed the limit.";
    return null;
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>My loans</h1>
          <p className="page-subtitle">Track pickup requests, due dates, and renewals.</p>
        </div>
        <Link to="/catalog" className="btn btn-primary">Browse catalog</Link>
      </div>

      {borrowingStatus && (
        <>
          <div className="summary-line" role="status">
            <span className="summary-item">
              <strong>{borrowingStatus.active_loans_count} / {borrowingStatus.max_active_loans}</strong> active loans
            </span>
            <span className="summary-dot" aria-hidden="true">·</span>
            <span className="summary-item">
              <strong>{borrowingStatus.requested_loans_count}</strong> pending
            </span>
            <span className="summary-dot" aria-hidden="true">·</span>
            <span className={`summary-item${borrowingStatus.overdue_loans_count > 0 ? " summary-item-danger" : ""}`}>
              <strong>{borrowingStatus.overdue_loans_count}</strong> overdue
            </span>
            <span className="summary-dot" aria-hidden="true">·</span>
            <span className={`summary-item${borrowingStatus.is_blocked_fines ? " summary-item-danger" : ""}`}>
              Unpaid fines: <strong>${borrowingStatus.unpaid_fines_total}</strong>
            </span>
          </div>

          {borrowingStatus.is_blocked_overdue && (
            <div className="alert alert-error" role="alert">
              Borrowing is blocked until your overdue book(s) are returned.
            </div>
          )}
          {borrowingStatus.is_blocked_fines && (
            <div className="alert alert-error" role="alert">
              Borrowing is blocked because unpaid fines (${borrowingStatus.unpaid_fines_total}) exceed the ${borrowingStatus.fine_block_limit} limit.
            </div>
          )}
        </>
      )}

      {feedback && (
        <StatusNotice type={feedback.type} text={feedback.text} onDismiss={() => setFeedback(null)} />
      )}

      <div className="tabs" role="tablist" aria-label="Filter loans">
        {[
          { label: "All", value: "" },
          { label: "Pending issue", value: "requested" },
          { label: "Active", value: "active" },
          { label: "Returned", value: "returned" },
        ].map((tab) => (
          <button
            key={tab.label}
            type="button"
            role="tab"
            aria-selected={statusFilter === tab.value}
            className={`tab-btn${statusFilter === tab.value ? " active" : ""}`}
            onClick={() => setStatusFilter(tab.value)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading && <LoadingState message="Loading your loans…" />}
      {isError && <ErrorState message="Could not load your loans." onRetry={() => refetch()} />}

      {!isLoading && !isError && data && data.results.length === 0 && (
        <div className="card">
          <EmptyState
            title="No loans found"
            description="Browse the catalog to request a book for pickup."
            action={<Link to="/catalog" className="btn btn-primary">Browse catalog</Link>}
          />
        </div>
      )}

      {!isLoading && !isError && data && data.results.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table responsive-table">
              <thead>
                <tr>
                  <th>Book</th>
                  <th>Copy</th>
                  <th>Status</th>
                  <th>Due date</th>
                  <th>Renewals</th>
                  <th>Fine</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((loan) => {
                  const renewBlockReason = loan.status === "active" ? getRenewBlockReason(loan) : null;
                  return (
                    <tr key={loan.id}>
                      <td data-label="Book">
                        <div>
                          <Link to={`/catalog/${loan.book}`}>{loan.book_title}</Link>
                          {loan.rejection_reason && (
                            <div className="field-error">Reason: {loan.rejection_reason}</div>
                          )}
                        </div>
                      </td>
                      <td data-label="Copy" className="mono">{loan.copy_barcode ?? "—"}</td>
                      <td data-label="Status">
                        <div>
                          <StatusBadge value={loan.is_overdue ? "overdue" : loan.status} />
                          {loan.status === "active" && loan.early_return_requested_at && (
                            <div>
                              <span className="field-hint">
                                Early return requested ({formatShortDate(loan.early_return_requested_at)})
                              </span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td data-label="Due date">
                        <span className={loan.is_overdue ? "overdue-line" : undefined}>
                          {loan.due_date
                            ? formatDueDate(loan.due_date)
                            : loan.status === "requested"
                              ? `Requested ${formatShortDate(loan.requested_at)}`
                              : "—"}
                        </span>
                      </td>
                      <td data-label="Renewals">
                        {settings ? `${loan.renewal_count} / ${settings.max_renewals}` : loan.renewal_count}
                      </td>
                      <td data-label="Fine">
                        {loan.fine ? (
                          <span>
                            ${loan.fine.amount} <StatusBadge value={loan.fine.status} />
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="td-actions">
                        <div className="table-actions">
                          {loan.status === "requested" && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setCancelError(null);
                                setCancellingLoan(loan);
                              }}
                            >
                              Cancel
                            </button>
                          )}
                          {loan.status === "active" && (
                            <>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={renewMutation.isPending || Boolean(renewBlockReason)}
                                onClick={() => renewMutation.mutate(loan.id)}
                              >
                                Renew
                              </button>
                              {!loan.is_overdue && !loan.early_return_requested_at && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => {
                                    setEarlyReturnError(null);
                                    setEarlyReturnLoan(loan);
                                  }}
                                >
                                  Return early
                                </button>
                              )}
                              {!loan.is_overdue && loan.early_return_requested_at && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => {
                                    setCancelEarlyError(null);
                                    setCancelEarlyLoan(loan);
                                  }}
                                >
                                  Cancel early return
                                </button>
                              )}
                              {renewBlockReason && (
                                <span className="action-note">{renewBlockReason}</span>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={12} totalCount={data.count} onPageChange={setPage} />
        </div>
      )}

      <ConfirmDialog
        open={cancellingLoan !== null}
        title={cancellingLoan ? `Cancel request for "${cancellingLoan.book_title}"?` : "Cancel request?"}
        description="This removes your pickup request. You can request the book again later while copies are available."
        confirmLabel="Cancel request"
        cancelLabel="Keep request"
        tone="danger"
        isSubmitting={cancelMutation.isPending}
        error={cancelError}
        onCancel={() => {
          setCancellingLoan(null);
          setCancelError(null);
        }}
        onConfirm={() => {
          if (cancellingLoan) cancelMutation.mutate(cancellingLoan.id);
        }}
      />

      <ConfirmDialog
        open={earlyReturnLoan !== null}
        title={earlyReturnLoan ? `Request early return for "${earlyReturnLoan.book_title}"?` : "Request early return?"}
        description="This lets the front desk know you plan to return the book early. Your loan stays active until a librarian inspects the copy and completes the return."
        confirmLabel="Request early return"
        tone="primary"
        noteLabel="Drop-off note (optional)"
        notePlaceholder="e.g. Bringing it to the desk tomorrow morning"
        isSubmitting={requestEarlyReturnMutation.isPending}
        error={earlyReturnError}
        onCancel={() => {
          setEarlyReturnLoan(null);
          setEarlyReturnError(null);
        }}
        onConfirm={(note) => {
          if (earlyReturnLoan) requestEarlyReturnMutation.mutate({ loanId: earlyReturnLoan.id, note });
        }}
      />

      <ConfirmDialog
        open={cancelEarlyLoan !== null}
        title={cancelEarlyLoan ? `Cancel early return for "${cancelEarlyLoan.book_title}"?` : "Cancel early return?"}
        description="You can keep the book until its original due date."
        confirmLabel="Cancel early return"
        cancelLabel="Keep request"
        tone="danger"
        isSubmitting={cancelEarlyReturnMutation.isPending}
        error={cancelEarlyError}
        onCancel={() => {
          setCancelEarlyLoan(null);
          setCancelEarlyError(null);
        }}
        onConfirm={() => {
          if (cancelEarlyLoan) cancelEarlyReturnMutation.mutate(cancelEarlyLoan.id);
        }}
      />
    </div>
  );
}
