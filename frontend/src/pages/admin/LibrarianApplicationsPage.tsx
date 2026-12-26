import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { authApi } from "../../api/auth";
import { ApiError } from "../../api/client";
import type { LibrarianApplication, LibrarianApplicationStatus } from "../../api/types";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { EmptyState, ErrorState, LoadingState, StatusNotice } from "../../components/PageState";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";
import { formatShortDate } from "../../utils/dates";

type ReviewAction = {
  application: LibrarianApplication;
  action: "approve" | "reject";
};

export function LibrarianApplicationsPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = (searchParams.get("status") ?? "pending") as LibrarianApplicationStatus | "";
  const page = Number(searchParams.get("page") ?? "1") || 1;

  const [reviewAction, setReviewAction] = useState<ReviewAction | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["librarian-applications", statusFilter, page],
    queryFn: () =>
      authApi.listLibrarianApplications({
        status: statusFilter || undefined,
        page,
      }),
  });

  const { data: pendingCountData } = useQuery({
    queryKey: ["librarian-applications", "pending-count"],
    queryFn: () => authApi.listLibrarianApplications({ status: "pending", page: 1 }),
  });

  const setStatusFilter = (next: string) => {
    const params = new URLSearchParams();
    if (next) params.set("status", next);
    setSearchParams(params);
  };

  const setPage = (nextPage: number) => {
    const params = new URLSearchParams(searchParams);
    params.set("page", String(nextPage));
    setSearchParams(params);
  };

  const reviewMutation = useMutation({
    mutationFn: ({ id, action, notes }: { id: number; action: "approve" | "reject"; notes: string }) =>
      action === "approve"
        ? authApi.approveLibrarianApplication(id, notes)
        : authApi.rejectLibrarianApplication(id, notes),
    onSuccess: (updated) => {
      setReviewAction(null);
      setReviewError(null);
      setFeedback({
        type: "success",
        text:
          updated.status === "approved"
            ? `Approved ${updated.full_name} (${updated.email}). They can now sign in as a librarian.`
            : `Rejected application for ${updated.full_name} (${updated.email}).`,
      });
      queryClient.invalidateQueries({ queryKey: ["librarian-applications"] });
    },
    onError: (err) => {
      setReviewError(err instanceof ApiError ? err.message : "Could not update application.");
    },
  });

  const tabs: { label: string; value: LibrarianApplicationStatus | ""; count?: number }[] = [
    { label: "Pending", value: "pending", count: pendingCountData?.count },
    { label: "Approved", value: "approved" },
    { label: "Rejected", value: "rejected" },
    { label: "All", value: "" },
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Librarian requests</h1>
          <p className="page-subtitle">
            Review self-signup applications. Approving creates an active librarian account immediately.
          </p>
        </div>
      </div>

      {feedback && (
        <StatusNotice type={feedback.type} text={feedback.text} onDismiss={() => setFeedback(null)} />
      )}

      <div className="tabs" role="tablist" aria-label="Filter librarian requests">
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

      {isLoading && <LoadingState message="Loading librarian requests…" />}
      {isError && <ErrorState message="Could not load librarian requests." onRetry={() => refetch()} />}

      {!isLoading && !isError && data && data.results.length === 0 && (
        <div className="card">
          <EmptyState
            title="No applications in this status"
            description="Switch tabs to review approved or rejected librarian applications."
          />
        </div>
      )}

      {!isLoading && !isError && data && data.results.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table responsive-table">
              <thead>
                <tr>
                  <th>Applicant</th>
                  <th>Phone</th>
                  <th>Reason / note</th>
                  <th>Submitted</th>
                  <th>Status</th>
                  <th>Review note</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((app) => (
                  <tr key={app.id}>
                    <td data-label="Applicant">
                      <div>
                        <div>{app.full_name}</div>
                        <div className="book-meta">{app.email}</div>
                      </div>
                    </td>
                    <td data-label="Phone">{app.phone || "—"}</td>
                    <td data-label="Reason / note">{app.reason || "—"}</td>
                    <td data-label="Submitted">{formatShortDate(app.created_at)}</td>
                    <td data-label="Status"><StatusBadge value={app.status} /></td>
                    <td data-label="Review note">{app.review_notes || "—"}</td>
                    <td className="td-actions">
                      <div className="table-actions">
                        {app.status === "pending" && (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                setReviewError(null);
                                setReviewAction({ application: app, action: "approve" });
                              }}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => {
                                setReviewError(null);
                                setReviewAction({ application: app, action: "reject" });
                              }}
                            >
                              Reject
                            </button>
                          </>
                        )}
                      </div>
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
        open={reviewAction !== null}
        title={
          reviewAction
            ? reviewAction.action === "approve"
              ? `Approve librarian request for "${reviewAction.application.full_name}"?`
              : `Reject librarian request for "${reviewAction.application.full_name}"?`
            : ""
        }
        description={
          reviewAction?.action === "approve"
            ? `Creates an active librarian account for ${reviewAction.application.email} with the password they chose.`
            : `No user account will be created for ${reviewAction?.application.email}. They may re-apply later.`
        }
        confirmLabel={reviewAction?.action === "approve" ? "Approve librarian" : "Reject request"}
        tone={reviewAction?.action === "reject" ? "danger" : "primary"}
        noteLabel={reviewAction?.action === "approve" ? "Review note (optional)" : "Reason for rejection (optional)"}
        notePlaceholder={
          reviewAction?.action === "approve"
            ? "e.g. Verified branch assignment."
            : "e.g. Unable to verify staff affiliation."
        }
        isSubmitting={reviewMutation.isPending}
        error={reviewError}
        onCancel={() => {
          setReviewAction(null);
          setReviewError(null);
        }}
        onConfirm={(notes) => {
          if (reviewAction) {
            reviewMutation.mutate({
              id: reviewAction.application.id,
              action: reviewAction.action,
              notes,
            });
          }
        }}
      />
    </div>
  );
}
