import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { circulationApi } from "../../api/circulation";
import { ApiError } from "../../api/client";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";

export function MyLoansPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const { data: borrowingStatus } = useQuery({
    queryKey: ["borrowing-status"],
    queryFn: () => circulationApi.myBorrowingStatus(),
  });

  const { data, isLoading, isError } = useQuery({
    queryKey: ["my-loans", { statusFilter, page }],
    queryFn: () => circulationApi.listLoans({ status: statusFilter, page, page_size: 12 }),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["my-loans"] });
    queryClient.invalidateQueries({ queryKey: ["borrowing-status"] });
  };

  const renewMutation = useMutation({
    mutationFn: (loanId: number) => circulationApi.renewLoan(loanId),
    onSuccess: (loan) => {
      setFeedback({ type: "success", text: `Renewed "${loan.book_title}" — new due date: ${loan.due_date}.` });
      invalidate();
    },
    onError: (err) => setFeedback({ type: "error", text: err instanceof ApiError ? err.message : "Could not renew loan." }),
  });

  const cancelMutation = useMutation({
    mutationFn: (loanId: number) => circulationApi.cancelLoan(loanId),
    onSuccess: (loan) => {
      setFeedback({ type: "success", text: `Cancelled request for "${loan.book_title}".` });
      invalidate();
    },
    onError: (err) => setFeedback({ type: "error", text: err instanceof ApiError ? err.message : "Could not cancel request." }),
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>My Loans</h1>
          <p className="page-subtitle">Track pending pickup requests, active due dates, and renewals.</p>
        </div>
        <Link to="/catalog" className="btn btn-primary">Browse Catalog</Link>
      </div>

      {borrowingStatus && (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-label">Active Loans</div>
              <div className="stat-value">
                {borrowingStatus.active_loans_count} / {borrowingStatus.max_active_loans}
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Pending Requests</div>
              <div className="stat-value">{borrowingStatus.requested_loans_count}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Overdue</div>
              <div className="stat-value">{borrowingStatus.overdue_loans_count}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Unpaid Fines</div>
              <div className="stat-value">${borrowingStatus.unpaid_fines_total}</div>
            </div>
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
        <div className={`alert alert-${feedback.type}`} role="alert">
          {feedback.text}
        </div>
      )}

      <div className="tabs" role="tablist">
        {[
          { label: "All", value: "" },
          { label: "Requested", value: "requested" },
          { label: "Active", value: "active" },
          { label: "Returned", value: "returned" },
        ].map((tab) => (
          <button
            key={tab.label}
            type="button"
            role="tab"
            aria-selected={statusFilter === tab.value}
            className={`tab-btn${statusFilter === tab.value ? " active" : ""}`}
            onClick={() => {
              setStatusFilter(tab.value);
              setPage(1);
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading && <div className="card">Loading your loans…</div>}
      {isError && <div className="alert alert-error" role="alert">Could not load your loans.</div>}

      {data && data.results.length === 0 && (
        <div className="card empty-state">
          <h2>No loans found</h2>
          <p>Browse the catalog to request a book.</p>
        </div>
      )}

      {data && data.results.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Book</th>
                  <th>Copy</th>
                  <th>Status</th>
                  <th>Due Date</th>
                  <th>Renewals</th>
                  <th>Fine</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((loan) => (
                  <tr key={loan.id}>
                    <td>
                      <Link to={`/catalog/${loan.book}`}>{loan.book_title}</Link>
                      {loan.rejection_reason && (
                        <div className="field-error">Reason: {loan.rejection_reason}</div>
                      )}
                    </td>
                    <td className="mono">{loan.copy_barcode ?? "—"}</td>
                    <td>
                      <StatusBadge value={loan.status} />
                      {loan.is_overdue && (
                        <div>
                          <span className="badge badge-status-damaged">{loan.days_overdue}d overdue</span>
                        </div>
                      )}
                    </td>
                    <td className="mono">{loan.due_date ?? "—"}</td>
                    <td>{loan.renewal_count}</td>
                    <td>
                      {loan.fine ? (
                        <span>
                          ${loan.fine.amount} <StatusBadge value={loan.fine.status} />
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="table-actions">
                      {loan.status === "requested" && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={cancelMutation.isPending}
                          onClick={() => cancelMutation.mutate(loan.id)}
                        >
                          Cancel
                        </button>
                      )}
                      {loan.status === "active" && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={renewMutation.isPending || loan.is_overdue}
                          onClick={() => renewMutation.mutate(loan.id)}
                        >
                          Renew
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={12} totalCount={data.count} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}
