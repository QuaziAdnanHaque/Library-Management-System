import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { circulationApi } from "../../api/circulation";
import { ApiError } from "../../api/client";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";

export function FinesPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("unpaid");
  const [page, setPage] = useState(1);
  const [noteInputs, setNoteInputs] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["fines", statusFilter, page],
    queryFn: () => circulationApi.listFines({ status: statusFilter, page, page_size: 12 }),
  });

  const resolveMutation = useMutation({
    mutationFn: ({ id, action, notes }: { id: number; action: "pay" | "waive"; notes: string }) =>
      action === "pay" ? circulationApi.payFine(id, notes) : circulationApi.waiveFine(id, notes),
    onSuccess: (updated) => {
      setFeedback({ type: "success", text: `Fine #${updated.id} marked as ${updated.status}.` });
      queryClient.invalidateQueries({ queryKey: ["fines"] });
      queryClient.invalidateQueries({ queryKey: ["borrowing-status"] });
    },
    onError: (err) => setFeedback({ type: "error", text: err instanceof ApiError ? err.message : "Could not update fine." }),
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Fines Management</h1>
          <p className="page-subtitle">Record in-person fine payments or waive overdue charges.</p>
        </div>
      </div>

      {feedback && (
        <div className={`alert alert-${feedback.type}`} role="alert">
          {feedback.text}
        </div>
      )}

      <div className="tabs" role="tablist">
        {[
          { label: "Unpaid", value: "unpaid" },
          { label: "Paid", value: "paid" },
          { label: "Waived", value: "waived" },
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

      {isLoading && <div className="card">Loading fines…</div>}
      {isError && <div className="alert alert-error" role="alert">Could not load fines.</div>}

      {data && data.results.length === 0 && (
        <div className="card empty-state">No fines found for this filter.</div>
      )}

      {data && data.results.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Book</th>
                  <th>Days Late</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Resolution Note</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((fine) => (
                  <tr key={fine.id}>
                    <td>
                      <div>{fine.member_name}</div>
                      <div className="book-meta">{fine.member_email}</div>
                    </td>
                    <td>
                      <div>{fine.book_title}</div>
                      <div className="book-meta mono">{fine.copy_barcode ?? "—"}</div>
                    </td>
                    <td>{fine.days_overdue}</td>
                    <td className="mono">${fine.amount}</td>
                    <td><StatusBadge value={fine.status} /></td>
                    <td>
                      {fine.status === "unpaid" ? (
                        <input
                          aria-label={`Note for fine ${fine.id}`}
                          className="input"
                          placeholder="Receipt or reason…"
                          value={noteInputs[fine.id] ?? ""}
                          onChange={(e) => setNoteInputs((prev) => ({ ...prev, [fine.id]: e.target.value }))}
                        />
                      ) : (
                        fine.notes || "—"
                      )}
                    </td>
                    <td className="table-actions">
                      {fine.status === "unpaid" && (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={resolveMutation.isPending}
                            onClick={() =>
                              resolveMutation.mutate({
                                id: fine.id,
                                action: "pay",
                                notes: noteInputs[fine.id] ?? "",
                              })
                            }
                          >
                            Mark Paid
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={resolveMutation.isPending}
                            onClick={() =>
                              resolveMutation.mutate({
                                id: fine.id,
                                action: "waive",
                                notes: noteInputs[fine.id] ?? "",
                              })
                            }
                          >
                            Waive
                          </button>
                        </>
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
