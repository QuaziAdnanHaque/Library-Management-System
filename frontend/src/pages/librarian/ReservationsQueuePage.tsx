import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import { dashboardApi } from "../../api/dashboard";
import { reservationsApi } from "../../api/reservations";
import type { Reservation } from "../../api/types";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { EmptyState, ErrorState, LoadingState, StatusNotice } from "../../components/PageState";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";
import { formatHoldDeadline } from "../../utils/dates";

export function ReservationsQueuePage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = searchParams.get("status") ?? "ready";
  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);

  const [cancelling, setCancelling] = useState<Reservation | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const ordering =
    statusFilter === "ready"
      ? "hold_expires_at"
      : statusFilter === "waiting"
        ? "created_at"
        : "-created_at";

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["staff-reservations", statusFilter, page],
    queryFn: () => reservationsApi.list({ status: statusFilter, ordering, page, page_size: 12 }),
  });

  const { data: dashboard } = useQuery({
    queryKey: ["librarian-dashboard"],
    queryFn: () => dashboardApi.librarian(),
  });

  const setStatusFilter = (nextStatus: string) => {
    const next = new URLSearchParams(searchParams);
    next.set("status", nextStatus);
    next.delete("page");
    setSearchParams(next);
  };

  const setPage = (nextPage: number) => {
    const next = new URLSearchParams(searchParams);
    if (nextPage > 1) next.set("page", String(nextPage));
    else next.delete("page");
    setSearchParams(next);
  };

  const cancelMutation = useMutation({
    mutationFn: (id: number) => reservationsApi.cancel(id),
    onSuccess: (updated) => {
      setCancelling(null);
      setCancelError(null);
      setFeedback({ type: "success", text: `Cancelled reservation for "${updated.book_title}" (${updated.member_name}).` });
      queryClient.invalidateQueries({ queryKey: ["staff-reservations"] });
      queryClient.invalidateQueries({ queryKey: ["librarian-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["books"] });
    },
    onError: (err) => setCancelError(err instanceof ApiError ? err.message : "Could not cancel reservation."),
  });

  const tabs: { label: string; value: string; count?: number }[] = [
    { label: "Ready holds", value: "ready", count: dashboard?.counts.ready_holds },
    { label: "Waiting", value: "waiting", count: dashboard?.counts.waiting_reservations },
    { label: "Fulfilled", value: "fulfilled" },
    { label: "Expired", value: "expired" },
    { label: "All", value: "" },
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Holds queue</h1>
          <p className="page-subtitle">
            Ready holds are sorted by soonest expiry. Expired holds automatically pass to the next waiting member.
          </p>
        </div>
      </div>

      {feedback && (
        <StatusNotice type={feedback.type} text={feedback.text} onDismiss={() => setFeedback(null)} />
      )}

      <div className="tabs" role="tablist" aria-label="Filter holds">
        {tabs.map((tab) => (
          <button
            key={tab.label}
            type="button"
            role="tab"
            aria-selected={statusFilter === tab.value}
            className={`tab-btn${statusFilter === tab.value ? " active" : ""}`}
            onClick={() => setStatusFilter(tab.value)}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && <span className="tab-count">{tab.count}</span>}
          </button>
        ))}
      </div>

      {isLoading && <LoadingState message="Loading holds queue…" />}
      {isError && <ErrorState message="Could not load reservations." onRetry={() => refetch()} />}

      {!isLoading && !isError && data && data.results.length === 0 && (
        <div className="card">
          <EmptyState
            title="No reservations in this status"
            description="Switch tabs to inspect other holds or browse the catalog."
            action={<Link to="/librarian/circulation" className="btn btn-secondary">Go to circulation</Link>}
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
                  <th>Member</th>
                  <th>Status</th>
                  <th>Queue</th>
                  <th>Held copy</th>
                  <th>Deadline</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((res) => (
                  <tr key={res.id}>
                    <td data-label="Book"><Link to={`/catalog/${res.book}`}>{res.book_title}</Link></td>
                    <td data-label="Member">
                      <div>
                        <div>{res.member_name}</div>
                        <div className="book-meta">{res.member_email}</div>
                      </div>
                    </td>
                    <td data-label="Status"><StatusBadge value={res.status} /></td>
                    <td data-label="Queue">{res.queue_position ? `#${res.queue_position}` : "—"}</td>
                    <td data-label="Held copy" className="mono">{res.copy_barcode ?? "—"}</td>
                    <td data-label="Deadline">
                      {res.status === "ready" ? formatHoldDeadline(res.hold_expires_at) : "—"}
                    </td>
                    <td className="td-actions">
                      {(res.status === "waiting" || res.status === "ready") && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => {
                            setCancelError(null);
                            setCancelling(res);
                          }}
                        >
                          Cancel hold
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

      <ConfirmDialog
        open={cancelling !== null}
        title={cancelling ? `Cancel hold for "${cancelling.book_title}"?` : "Cancel hold?"}
        description={
          cancelling
            ? cancelling.status === "ready"
              ? `This releases ${cancelling.member_name}'s held copy (${cancelling.copy_barcode ?? "on hold"}) to the next waiting member or back to available.`
              : `This removes ${cancelling.member_name} from the waitlist for "${cancelling.book_title}".`
            : ""
        }
        confirmLabel="Cancel hold"
        cancelLabel="Keep hold"
        tone="danger"
        isSubmitting={cancelMutation.isPending}
        error={cancelError}
        onCancel={() => {
          setCancelling(null);
          setCancelError(null);
        }}
        onConfirm={() => {
          if (cancelling) cancelMutation.mutate(cancelling.id);
        }}
      />
    </div>
  );
}
