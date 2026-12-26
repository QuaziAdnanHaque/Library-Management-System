import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { circulationApi } from "../../api/circulation";
import { ApiError } from "../../api/client";
import { dashboardApi } from "../../api/dashboard";
import type { Fine } from "../../api/types";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { EmptyState, ErrorState, LoadingState, StatusNotice } from "../../components/PageState";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";

export function FinesPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = searchParams.get("status") ?? "unpaid";
  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);

  const [pendingAction, setPendingAction] = useState<{ fine: Fine; action: "pay" | "waive" } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const ordering = statusFilter === "unpaid" ? "-amount" : "-created_at";

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["fines", statusFilter, page],
    queryFn: () => circulationApi.listFines({ status: statusFilter, ordering, page, page_size: 12 }),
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

  const resolveMutation = useMutation({
    mutationFn: ({ id, action, notes }: { id: number; action: "pay" | "waive"; notes: string }) =>
      action === "pay" ? circulationApi.payFine(id, notes) : circulationApi.waiveFine(id, notes),
    onSuccess: (updated) => {
      setPendingAction(null);
      setActionError(null);
      setFeedback({ type: "success", text: `Fine #${updated.id} marked as ${updated.status}.` });
      queryClient.invalidateQueries({ queryKey: ["fines"] });
      queryClient.invalidateQueries({ queryKey: ["librarian-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["borrowing-status"] });
    },
    onError: (err) => setActionError(err instanceof ApiError ? err.message : "Could not update fine."),
  });

  const tabs: { label: string; value: string; count?: number }[] = [
    { label: "Unpaid", value: "unpaid", count: dashboard?.counts.unpaid_fines_count },
    { label: "Paid", value: "paid" },
    { label: "Waived", value: "waived" },
    { label: "All", value: "" },
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Fines</h1>
          <p className="page-subtitle">
            Unpaid fines are ordered by highest balance first. Payments are recorded in person at the desk.
          </p>
        </div>
      </div>

      {dashboard && statusFilter === "unpaid" && (
        <div className="summary-line" role="status">
          <span className="summary-item">
            Unpaid total: <strong>${dashboard.counts.unpaid_fines_total}</strong>
          </span>
          <span className="summary-dot" aria-hidden="true">·</span>
          <span className="summary-item">
            <strong>{dashboard.counts.unpaid_fines_count}</strong> open fine{dashboard.counts.unpaid_fines_count === 1 ? "" : "s"}
          </span>
        </div>
      )}

      {feedback && (
        <StatusNotice type={feedback.type} text={feedback.text} onDismiss={() => setFeedback(null)} />
      )}

      <div className="tabs" role="tablist" aria-label="Filter fines">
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

      {isLoading && <LoadingState message="Loading fines…" />}
      {isError && <ErrorState message="Could not load fines." onRetry={() => refetch()} />}

      {!isLoading && !isError && data && data.results.length === 0 && (
        <div className="card">
          <EmptyState
            title="No fines in this view"
            description="Overdue fines appear automatically when a late book is returned."
          />
        </div>
      )}

      {!isLoading && !isError && data && data.results.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table responsive-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Book</th>
                  <th>Days late</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Notes</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((fine) => (
                  <tr key={fine.id}>
                    <td data-label="Member">
                      <div>
                        <div>{fine.member_name}</div>
                        <div className="book-meta">{fine.member_email}</div>
                      </div>
                    </td>
                    <td data-label="Book">
                      <div>
                        <div>{fine.book_title}</div>
                        <div className="book-meta mono">{fine.copy_barcode ?? "—"}</div>
                      </div>
                    </td>
                    <td data-label="Days late">{fine.days_overdue}</td>
                    <td data-label="Amount" className="mono"><strong>${fine.amount}</strong></td>
                    <td data-label="Status"><StatusBadge value={fine.status} /></td>
                    <td data-label="Notes">{fine.notes || "—"}</td>
                    <td className="td-actions">
                      {fine.status === "unpaid" && (
                        <div className="table-actions">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              setActionError(null);
                              setPendingAction({ fine, action: "pay" });
                            }}
                          >
                            Mark paid
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setActionError(null);
                              setPendingAction({ fine, action: "waive" });
                            }}
                          >
                            Waive
                          </button>
                        </div>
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
        open={pendingAction !== null}
        title={
          pendingAction
            ? pendingAction.action === "pay"
              ? `Mark $${pendingAction.fine.amount} fine paid for ${pendingAction.fine.member_name}?`
              : `Waive $${pendingAction.fine.amount} fine for ${pendingAction.fine.member_name}?`
            : ""
        }
        description={
          pendingAction
            ? `Book: "${pendingAction.fine.book_title}" (${pendingAction.fine.days_overdue} days late). This action cannot be undone.`
            : ""
        }
        confirmLabel={pendingAction?.action === "pay" ? "Confirm payment" : "Waive fine"}
        tone={pendingAction?.action === "waive" ? "danger" : "primary"}
        noteLabel={pendingAction?.action === "pay" ? "Receipt note (optional)" : "Reason for waiving (optional)"}
        notePlaceholder={
          pendingAction?.action === "pay" ? "e.g. Cash received at front desk" : "e.g. First-time courtesy"
        }
        isSubmitting={resolveMutation.isPending}
        error={actionError}
        onCancel={() => {
          setPendingAction(null);
          setActionError(null);
        }}
        onConfirm={(notes) => {
          if (pendingAction) {
            resolveMutation.mutate({
              id: pendingAction.fine.id,
              action: pendingAction.action,
              notes,
            });
          }
        }}
      />
    </div>
  );
}
