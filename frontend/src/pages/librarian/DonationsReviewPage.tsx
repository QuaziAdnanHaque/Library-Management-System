import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { catalogApi } from "../../api/catalog";
import { ApiError } from "../../api/client";
import { dashboardApi } from "../../api/dashboard";
import { donationsApi } from "../../api/donations";
import type { BookDonation, CopyCondition } from "../../api/types";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Drawer } from "../../components/Drawer";
import { EmptyState, ErrorState, LoadingState, StatusNotice } from "../../components/PageState";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";
import { formatShortDate } from "../../utils/dates";

const CONDITIONS: CopyCondition[] = ["new", "good", "fair", "poor", "damaged"];

function ReceiveDrawerContent({
  donation,
  onDone,
  onCancel,
}: {
  donation: BookDonation;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const [barcode, setBarcode] = useState("");
  const [isbn, setIsbn] = useState(donation.isbn ?? "");
  const [categoryId, setCategoryId] = useState(donation.category ? String(donation.category) : "");
  const [condition, setCondition] = useState<CopyCondition>(donation.condition);
  const [reviewNotes, setReviewNotes] = useState(donation.review_notes);
  const [error, setError] = useState<string | null>(null);

  const { data: categories = [] } = useQuery({
    queryKey: ["categories", ""],
    queryFn: () => catalogApi.listCategories(),
  });

  const receiveMutation = useMutation({
    mutationFn: () =>
      donationsApi.receive(donation.id, {
        barcode: barcode.trim() || undefined,
        isbn: isbn.trim() || null,
        category: categoryId ? Number(categoryId) : null,
        condition,
        review_notes: reviewNotes.trim(),
      }),
    onSuccess: (updated) => {
      onDone(`Received "${updated.title}" into catalog as copy ${updated.created_copy_barcode}.`);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Could not receive donation."),
  });

  return (
    <div className="form-grid">
      <div className="detail-list">
        <div className="detail-row">
          <span className="detail-key">Donor</span>
          <span className="detail-value">{donation.donor_name}</span>
        </div>
        <div className="detail-row">
          <span className="detail-key">Authors</span>
          <span className="detail-value">{donation.authors_text}</span>
        </div>
      </div>

      {error && <StatusNotice type="error" text={error} />}

      <div className="field">
        <label htmlFor="rec-barcode">Copy barcode (optional)</label>
        <input id="rec-barcode" className="input mono" placeholder="Auto-generated if blank" value={barcode} onChange={(e) => setBarcode(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="rec-isbn">ISBN (optional)</label>
        <input id="rec-isbn" className="input mono" value={isbn} onChange={(e) => setIsbn(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="rec-category">Category (required for new book)</label>
        <select id="rec-category" className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Select category…</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>{cat.name}</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="rec-condition">Verified condition</label>
        <select id="rec-condition" className="select" value={condition} onChange={(e) => setCondition(e.target.value as CopyCondition)}>
          {CONDITIONS.map((c) => (
            <option key={c} value={c}>
              {c.charAt(0).toUpperCase() + c.slice(1)}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="rec-notes">Receipt notes (optional)</label>
        <textarea id="rec-notes" className="textarea" rows={3} value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} />
      </div>
      <div className="dialog-actions">
        <button type="button" className="btn btn-secondary" onClick={onCancel}>Cancel</button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={receiveMutation.isPending}
          onClick={() => receiveMutation.mutate()}
        >
          {receiveMutation.isPending ? "Adding…" : "Confirm receipt"}
        </button>
      </div>
    </div>
  );
}

export function DonationsReviewPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = searchParams.get("status") ?? "pending";
  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);

  const [reviewAction, setReviewAction] = useState<{ donation: BookDonation; action: "approve" | "reject" } | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [receiving, setReceiving] = useState<BookDonation | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const ordering = statusFilter === "pending" || statusFilter === "approved" ? "created_at" : "-created_at";

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["staff-donations", statusFilter, page],
    queryFn: () => donationsApi.list({ status: statusFilter, ordering, page, page_size: 12 }),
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

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ["staff-donations"] });
    queryClient.invalidateQueries({ queryKey: ["librarian-dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["books"] });
  };

  const reviewMutation = useMutation({
    mutationFn: ({ id, action, notes }: { id: number; action: "approve" | "reject"; notes: string }) =>
      action === "approve" ? donationsApi.approve(id, notes) : donationsApi.reject(id, notes),
    onSuccess: (updated) => {
      setReviewAction(null);
      setReviewError(null);
      setFeedback({ type: "success", text: `Donation "${updated.title}" marked as ${updated.status}.` });
      refreshAll();
    },
    onError: (err) => setReviewError(err instanceof ApiError ? err.message : "Could not update donation."),
  });

  const tabs: { label: string; value: string; count?: number }[] = [
    { label: "Pending", value: "pending", count: dashboard?.counts.pending_donations },
    { label: "Approved", value: "approved", count: dashboard?.counts.approved_donations },
    { label: "Received", value: "received" },
    { label: "Rejected", value: "rejected" },
    { label: "All", value: "" },
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Donations</h1>
          <p className="page-subtitle">
            Oldest pending proposals appear first. Books and copies are added only when marked received.
          </p>
        </div>
      </div>

      {feedback && (
        <StatusNotice type={feedback.type} text={feedback.text} onDismiss={() => setFeedback(null)} />
      )}

      <div className="tabs" role="tablist" aria-label="Filter donations">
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

      {isLoading && <LoadingState message="Loading donations…" />}
      {isError && <ErrorState message="Could not load donations." onRetry={() => refetch()} />}

      {!isLoading && !isError && data && data.results.length === 0 && (
        <div className="card">
          <EmptyState
            title="No donations in this status"
            description="Switch tabs to review approved, received, or rejected donations."
          />
        </div>
      )}

      {!isLoading && !isError && data && data.results.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table responsive-table">
              <thead>
                <tr>
                  <th>Title / authors</th>
                  <th>Donor</th>
                  <th>Condition</th>
                  <th>Submitted</th>
                  <th>Status</th>
                  <th>Catalog copy</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((don) => (
                  <tr key={don.id} className={receiving?.id === don.id ? "row-selected" : undefined}>
                    <td data-label="Title">
                      <div>
                        {don.resolved_book ? (
                          <Link to={`/catalog/${don.resolved_book}`}>{don.title}</Link>
                        ) : (
                          don.title
                        )}
                        <div className="book-meta">{don.authors_text}</div>
                        {don.isbn && <div className="book-meta mono">ISBN {don.isbn}</div>}
                      </div>
                    </td>
                    <td data-label="Donor">
                      <div>
                        <div>{don.donor_name}</div>
                        <div className="book-meta">{don.donor_email}</div>
                      </div>
                    </td>
                    <td data-label="Condition"><StatusBadge value={don.condition} /></td>
                    <td data-label="Submitted">{formatShortDate(don.created_at)}</td>
                    <td data-label="Status"><StatusBadge value={don.status} /></td>
                    <td data-label="Catalog copy" className="mono">{don.created_copy_barcode ?? "—"}</td>
                    <td className="td-actions">
                      <div className="table-actions">
                        {don.status === "pending" && (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                setReviewError(null);
                                setReviewAction({ donation: don, action: "approve" });
                              }}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => {
                                setReviewError(null);
                                setReviewAction({ donation: don, action: "reject" });
                              }}
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {don.status === "approved" && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => setReceiving(don)}
                          >
                            Mark received
                          </button>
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

      <Drawer
        open={receiving !== null}
        title={receiving ? `Receive: ${receiving.title}` : "Receive donation"}
        subtitle="Verify details and add this copy into the catalog."
        onClose={() => setReceiving(null)}
      >
        {receiving && (
          <ReceiveDrawerContent
            donation={receiving}
            onCancel={() => setReceiving(null)}
            onDone={(msg) => {
              setReceiving(null);
              setFeedback({ type: "success", text: msg });
              refreshAll();
            }}
          />
        )}
      </Drawer>

      <ConfirmDialog
        open={reviewAction !== null}
        title={
          reviewAction
            ? reviewAction.action === "approve"
              ? `Approve donation "${reviewAction.donation.title}"?`
              : `Reject donation "${reviewAction.donation.title}"?`
            : ""
        }
        description={
          reviewAction?.action === "approve"
            ? "Approved donations wait for physical drop-off before a catalog copy is created."
            : "Rejected donations are closed and will not be added to the catalog."
        }
        confirmLabel={reviewAction?.action === "approve" ? "Approve donation" : "Reject donation"}
        tone={reviewAction?.action === "reject" ? "danger" : "primary"}
        noteLabel={reviewAction?.action === "approve" ? "Drop-off note (optional)" : "Reason for rejection (optional)"}
        notePlaceholder={
          reviewAction?.action === "approve"
            ? "e.g. Drop off at the front desk during opening hours."
            : "e.g. Duplicate copy or poor physical condition."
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
              id: reviewAction.donation.id,
              action: reviewAction.action,
              notes,
            });
          }
        }}
      />
    </div>
  );
}
