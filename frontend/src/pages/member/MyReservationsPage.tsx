import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { circulationApi } from "../../api/circulation";
import { ApiError } from "../../api/client";
import { reservationsApi } from "../../api/reservations";
import type { Reservation } from "../../api/types";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { EmptyState, ErrorState, LoadingState, StatusNotice } from "../../components/PageState";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";
import { formatHoldDeadline } from "../../utils/dates";

export function MyReservationsPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = searchParams.get("status") ?? "";
  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);

  const [cancellingRes, setCancellingRes] = useState<Reservation | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const { data: borrowingStatus } = useQuery({
    queryKey: ["borrowing-status"],
    queryFn: () => circulationApi.myBorrowingStatus(),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["my-reservations", statusFilter, page],
    queryFn: () => reservationsApi.list({ status: statusFilter, page, page_size: 12 }),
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
    queryClient.invalidateQueries({ queryKey: ["my-reservations"] });
    queryClient.invalidateQueries({ queryKey: ["books"] });
    queryClient.invalidateQueries({ queryKey: ["my-loans"] });
    queryClient.invalidateQueries({ queryKey: ["member-dashboard"] });
  };

  const cancelMutation = useMutation({
    mutationFn: (id: number) => reservationsApi.cancel(id),
    onSuccess: (updated) => {
      setCancellingRes(null);
      setCancelError(null);
      setFeedback({ type: "success", text: `Cancelled reservation for "${updated.book_title}".` });
      invalidate();
    },
    onError: (err) => setCancelError(err instanceof ApiError ? err.message : "Could not cancel reservation."),
  });

  const borrowHeldMutation = useMutation({
    mutationFn: (bookId: number) => circulationApi.requestLoan(bookId),
    onSuccess: (loan) => {
      setFeedback({ type: "success", text: `Pickup loan request created for "${loan.book_title}".` });
      invalidate();
    },
    onError: (err) => setFeedback({ type: "error", text: err instanceof ApiError ? err.message : "Could not request pickup." }),
  });

  const getPickupBlockReason = (): string | null => {
    if (borrowingStatus?.is_blocked_overdue) return "Return overdue books before picking up.";
    if (borrowingStatus?.is_blocked_fines) return "Unpaid fines exceed the borrowing limit.";
    if (borrowingStatus?.is_limit_reached) return "Loan limit reached.";
    return null;
  };

  const readyCount = (data?.results ?? []).filter((r) => r.status === "ready").length;
  const waitingCount = (data?.results ?? []).filter((r) => r.status === "waiting").length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Reservations</h1>
          <p className="page-subtitle">First-come, first-served waitlist. Ready copies are held for 48 hours.</p>
        </div>
        <Link to="/catalog" className="btn btn-primary">Browse catalog</Link>
      </div>

      {data && (
        <div className="summary-line" role="status">
          <span className="summary-item"><strong>{data.count}</strong> {statusFilter || "total"} reservation{data.count === 1 ? "" : "s"}</span>
          {!statusFilter && (
            <>
              <span className="summary-dot" aria-hidden="true">·</span>
              <span className="summary-item"><strong>{readyCount}</strong> ready on this page</span>
              <span className="summary-dot" aria-hidden="true">·</span>
              <span className="summary-item"><strong>{waitingCount}</strong> waiting on this page</span>
            </>
          )}
        </div>
      )}

      {feedback && (
        <StatusNotice type={feedback.type} text={feedback.text} onDismiss={() => setFeedback(null)} />
      )}

      <div className="tabs" role="tablist" aria-label="Filter reservations">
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
            onClick={() => setStatusFilter(tab.value)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading && <LoadingState message="Loading reservations…" />}
      {isError && <ErrorState message="Could not load reservations." onRetry={() => refetch()} />}

      {!isLoading && !isError && data && data.results.length === 0 && (
        <div className="card">
          <EmptyState
            title="No reservations found"
            description="When a book has no free copies, you can join its waitlist from the book page."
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
                  <th>Status</th>
                  <th>Queue position</th>
                  <th>Hold deadline</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((res) => {
                  const pickupBlock = res.status === "ready" ? getPickupBlockReason() : null;
                  return (
                    <tr key={res.id}>
                      <td data-label="Book"><Link to={`/catalog/${res.book}`}>{res.book_title}</Link></td>
                      <td data-label="Status"><StatusBadge value={res.status} /></td>
                      <td data-label="Queue position">{res.queue_position ? `#${res.queue_position}` : "—"}</td>
                      <td data-label="Hold deadline">
                        {res.status === "ready" ? formatHoldDeadline(res.hold_expires_at) : "—"}
                      </td>
                      <td className="td-actions">
                        <div className="table-actions">
                          {res.status === "ready" && (
                            <>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={borrowHeldMutation.isPending || Boolean(pickupBlock)}
                                onClick={() => borrowHeldMutation.mutate(res.book)}
                              >
                                Request pickup
                              </button>
                              {pickupBlock && <span className="action-note">{pickupBlock}</span>}
                            </>
                          )}
                          {(res.status === "waiting" || res.status === "ready") && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setCancelError(null);
                                setCancellingRes(res);
                              }}
                            >
                              Cancel
                            </button>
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
        open={cancellingRes !== null}
        title={cancellingRes ? `Cancel reservation for "${cancellingRes.book_title}"?` : "Cancel reservation?"}
        description={
          cancellingRes?.status === "ready"
            ? "Your held copy will be passed immediately to the next person in the queue."
            : "You will lose your place in the waitlist for this book."
        }
        confirmLabel="Cancel reservation"
        cancelLabel="Keep reservation"
        tone="danger"
        isSubmitting={cancelMutation.isPending}
        error={cancelError}
        onCancel={() => {
          setCancellingRes(null);
          setCancelError(null);
        }}
        onConfirm={() => {
          if (cancellingRes) cancelMutation.mutate(cancellingRes.id);
        }}
      />
    </div>
  );
}
