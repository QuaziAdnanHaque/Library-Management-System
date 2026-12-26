import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ApiError } from "../../api/client";
import { reservationsApi } from "../../api/reservations";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

export function ReservationsQueuePage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("ready");
  const [page, setPage] = useState(1);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["staff-reservations", statusFilter, page],
    queryFn: () => reservationsApi.list({ status: statusFilter, page, page_size: 12 }),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: number) => reservationsApi.cancel(id),
    onSuccess: (updated) => {
      setFeedback({ type: "success", text: `Cancelled reservation #${updated.id}.` });
      queryClient.invalidateQueries({ queryKey: ["staff-reservations"] });
      queryClient.invalidateQueries({ queryKey: ["books"] });
    },
    onError: (err) => setFeedback({ type: "error", text: err instanceof ApiError ? err.message : "Could not cancel." }),
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Reservations Queue</h1>
          <p className="page-subtitle">Monitor active 48-hour holds and FIFO waiting queues. Expired holds rotate automatically via the scheduler.</p>
        </div>
      </div>

      {feedback && (
        <div className={`alert alert-${feedback.type}`} role="alert">
          {feedback.text}
        </div>
      )}

      <div className="tabs" role="tablist">
        {[
          { label: "Ready Holds", value: "ready" },
          { label: "Waiting", value: "waiting" },
          { label: "Fulfilled", value: "fulfilled" },
          { label: "Expired", value: "expired" },
          { label: "All", value: "" },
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
        <div className="card empty-state">No reservations match this status.</div>
      )}

      {data && data.results.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Book</th>
                  <th>Member</th>
                  <th>Status</th>
                  <th>Queue #</th>
                  <th>Held Copy</th>
                  <th>Expires</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((res) => (
                  <tr key={res.id}>
                    <td><Link to={`/catalog/${res.book}`}>{res.book_title}</Link></td>
                    <td>
                      <div>{res.member_name}</div>
                      <div className="book-meta">{res.member_email}</div>
                    </td>
                    <td><StatusBadge value={res.status} /></td>
                    <td>{res.queue_position ? `#${res.queue_position}` : "—"}</td>
                    <td className="mono">{res.copy_barcode ?? "—"}</td>
                    <td className="mono">{res.status === "ready" ? formatDateTime(res.hold_expires_at) : "—"}</td>
                    <td>
                      {(res.status === "waiting" || res.status === "ready") && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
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
