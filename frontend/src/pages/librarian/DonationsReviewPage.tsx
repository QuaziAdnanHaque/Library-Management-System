import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { catalogApi } from "../../api/catalog";
import { ApiError } from "../../api/client";
import { donationsApi } from "../../api/donations";
import type { BookDonation, CopyCondition } from "../../api/types";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";

const CONDITIONS: CopyCondition[] = ["new", "good", "fair", "poor", "damaged"];

function ReceiveDonationPanel({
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
    queryKey: ["categories"],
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
    <div className="card section-gap">
      <h3>Receive Donation — {donation.title}</h3>
      <p className="page-subtitle">Donor: {donation.donor_name} · Authors: {donation.authors_text}</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="form-grid">
        <div className="form-row-2">
          <div className="field">
            <label htmlFor="rec-barcode">Copy barcode (optional)</label>
            <input id="rec-barcode" className="input" placeholder="Auto-generated if blank" value={barcode} onChange={(e) => setBarcode(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="rec-isbn">ISBN (optional)</label>
            <input id="rec-isbn" className="input" value={isbn} onChange={(e) => setIsbn(e.target.value)} />
          </div>
        </div>
        <div className="form-row-2">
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
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="rec-notes">Receipt notes</label>
          <input id="rec-notes" className="input" value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} />
        </div>
        <div className="table-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={receiveMutation.isPending}
            onClick={() => receiveMutation.mutate()}
          >
            Confirm Receipt & Add to Catalog
          </button>
          <button type="button" className="btn btn-secondary" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

export function DonationsReviewPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("pending");
  const [page, setPage] = useState(1);
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});
  const [receiving, setReceiving] = useState<BookDonation | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["staff-donations", statusFilter, page],
    queryFn: () => donationsApi.list({ status: statusFilter, page, page_size: 12 }),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ["staff-donations"] });
    queryClient.invalidateQueries({ queryKey: ["librarian-dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["books"] });
  };

  const reviewMutation = useMutation({
    mutationFn: ({ id, action, notes }: { id: number; action: "approve" | "reject"; notes: string }) =>
      action === "approve" ? donationsApi.approve(id, notes) : donationsApi.reject(id, notes),
    onSuccess: (updated) => {
      setFeedback({ type: "success", text: `Donation #${updated.id} marked as ${updated.status}.` });
      refreshAll();
    },
    onError: (err) => setFeedback({ type: "error", text: err instanceof ApiError ? err.message : "Could not update donation." }),
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Donations Review</h1>
          <p className="page-subtitle">
            Approve or reject incoming donations. Books and physical copies are created only when marked received.
          </p>
        </div>
      </div>

      {feedback && (
        <div className={`alert alert-${feedback.type}`} role="alert">
          {feedback.text}
        </div>
      )}

      {receiving && (
        <ReceiveDonationPanel
          donation={receiving}
          onCancel={() => setReceiving(null)}
          onDone={(msg) => {
            setReceiving(null);
            setFeedback({ type: "success", text: msg });
            refreshAll();
          }}
        />
      )}

      <div className="tabs" role="tablist">
        {[
          { label: "Pending", value: "pending" },
          { label: "Approved", value: "approved" },
          { label: "Received", value: "received" },
          { label: "Rejected", value: "rejected" },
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

      {isLoading && <div className="card">Loading donations…</div>}
      {isError && <div className="alert alert-error" role="alert">Could not load donations.</div>}

      {data && data.results.length === 0 && (
        <div className="card empty-state">No donations in this status.</div>
      )}

      {data && data.results.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Title / Authors</th>
                  <th>Donor</th>
                  <th>Condition</th>
                  <th>Status</th>
                  <th>Catalog Copy</th>
                  <th>Review Note</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((don) => (
                  <tr key={don.id}>
                    <td>
                      <div>
                        {don.resolved_book ? (
                          <Link to={`/catalog/${don.resolved_book}`}>{don.title}</Link>
                        ) : (
                          don.title
                        )}
                      </div>
                      <div className="book-meta">{don.authors_text}</div>
                      {don.isbn && <div className="book-meta mono">ISBN {don.isbn}</div>}
                    </td>
                    <td>
                      <div>{don.donor_name}</div>
                      <div className="book-meta">{don.donor_email}</div>
                    </td>
                    <td><StatusBadge value={don.condition} /></td>
                    <td><StatusBadge value={don.status} /></td>
                    <td className="mono">{don.created_copy_barcode ?? "—"}</td>
                    <td>
                      {don.status === "pending" ? (
                        <input
                          aria-label={`Review note for donation ${don.id}`}
                          className="input"
                          placeholder="Optional note…"
                          value={reviewNotes[don.id] ?? ""}
                          onChange={(e) => setReviewNotes((prev) => ({ ...prev, [don.id]: e.target.value }))}
                        />
                      ) : (
                        don.review_notes || "—"
                      )}
                    </td>
                    <td className="table-actions">
                      {don.status === "pending" && (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={reviewMutation.isPending}
                            onClick={() =>
                              reviewMutation.mutate({
                                id: don.id,
                                action: "approve",
                                notes: reviewNotes[don.id] ?? "",
                              })
                            }
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={reviewMutation.isPending}
                            onClick={() =>
                              reviewMutation.mutate({
                                id: don.id,
                                action: "reject",
                                notes: reviewNotes[don.id] ?? "",
                              })
                            }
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
                          Mark Received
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
