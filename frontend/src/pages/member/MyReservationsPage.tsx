import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { circulationApi } from "../../api/circulation";
import { ApiError } from "../../api/client";
import { reservationsApi } from "../../api/reservations";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

export function MyReservationsPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["my-reservations", statusFilter, page],
    queryFn: () => reservationsApi.list({ status: statusFilter, page, page_size: 12 }),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["my-reservations"] });
    queryClient.invalidateQueries({ queryKey: ["books"] });
    queryClient.invalidateQueries({ queryKey: ["my-loans"] });
  };

  const cancelMutation = useMutation({
    mutationFn: (id: number) => reservationsApi.cancel(id),
    onSuccess: (updated) => {
      setFeedback({ type: "success", text: `Cancelled reservation for "${updated.book_title}".` });
      invalidate();
    },
    onError: (err) => setFeedback({ type: "error", text: err instanceof ApiError ? err.message : "Could not cancel." }),
  });

  const borrowHeldMutation = useMutation({
    mutationFn: (bookId: number) => circulationApi.requestLoan(bookId),
    onSuccess: (loan) => {
      setFeedback({ type: "success", text: `Pickup loan request created for "${loan.book_title}".` });
      invalidate();
    },
    onError: (err) => setFeedback({ type: "error", text: err instanceof ApiError ? err.message : "Could not request pickup." }),
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>My Reservations</h1>
          <p className="page-subtitle">First-come, first-served waitlist. Ready copies are held for 48 hours.</p>
        </div>
        <Link to="/catalog" className="btn btn-primary">Browse Catalog</Link>
      </div>

      {feedback && (
        <div className={`alert alert-${feedback.type}`} role="alert">
          {feedback.text}
        </div>
      )}

      <div className="tabs" role="tablist">
        {[
          { label: "All", value: "" },
          { label: "Ready", value: "ready" },
          { label: "Waiting", value: "waiting" },
          { label: "Fulfilled", value: "fulfilled" },
          { label: "Expired", value: "expired" },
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

      {isLoading && <div className="card">Loading reservations…</div>}
      {isError && <div className="alert alert-error" role="alert">Could not load reservations.</div>}

      {data && data.results.length === 0 && (
        <div className="card empty-state">
          <h2>No reservations found</h2>
          <p>When a book has no available copies, you can join its reservation queue from the book page.</p>
        </div>
      )}

      {data && data.results.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Book</th>
                  <th>Status</th>
                  <th>Queue Position</th>
                  <th>Hold Expires</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((res) => (
                  <tr key={res.id}>
                    <td><Link to={`/catalog/${res.book}`}>{res.book_title}</Link></td>
                    <td><StatusBadge value={res.status} /></td>
                    <td>{res.queue_position ? `#${res.queue_position}` : "—"}</td>
                    <td className="mono">{res.status === "ready" ? formatDateTime(res.hold_expires_at) : "—"}</td>
                    <td className="table-actions">
                      {res.status === "ready" && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={borrowHeldMutation.isPending}
                          onClick={() => borrowHeldMutation.mutate(res.book)}
                        >
                          Request Pickup
                        </button>
                      )}
                      {(res.status === "waiting" || res.status === "ready") && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={cancelMutation.isPending}
                          onClick={() => cancelMutation.mutate(res.id)}
                        >
                          Cancel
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
