import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { catalogApi } from "../../api/catalog";
import { circulationApi } from "../../api/circulation";
import { ApiError } from "../../api/client";
import type { CopyCondition, Loan } from "../../api/types";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";

const CONDITIONS: CopyCondition[] = ["new", "good", "fair", "poor", "damaged"];

function IssueLoanPanel({
  loan,
  onDone,
  onCancel,
}: {
  loan: Loan;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const [selectedCopyId, setSelectedCopyId] = useState("");
  const [barcode, setBarcode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { data: copies = [], isLoading } = useQuery({
    queryKey: ["book-copies", loan.book],
    queryFn: () => catalogApi.listBookCopies(loan.book),
  });

  const issuableCopies = copies.filter((c) => c.status === "available" || c.status === "on_hold");

  const issueMutation = useMutation({
    mutationFn: () =>
      circulationApi.issueLoan(
        loan.id,
        selectedCopyId ? { copy_id: Number(selectedCopyId) } : { barcode: barcode.trim() },
      ),
    onSuccess: (updated) => {
      onDone(`Issued copy ${updated.copy_barcode} to ${updated.member_name} (due ${updated.due_date}).`);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Could not issue copy."),
  });

  return (
    <div className="card section-gap">
      <h3>Issue Copy — {loan.book_title}</h3>
      <p className="page-subtitle">Member: {loan.member_name} ({loan.member_email})</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {isLoading ? (
        <p>Loading available copies…</p>
      ) : (
        <div className="filter-bar">
          <div className="field">
            <label htmlFor="issue-copy-select">Select Copy</label>
            <select
              id="issue-copy-select"
              className="select"
              value={selectedCopyId}
              onChange={(e) => {
                setSelectedCopyId(e.target.value);
                if (e.target.value) setBarcode("");
              }}
            >
              <option value="">Choose a copy…</option>
              {issuableCopies.map((copy) => (
                <option key={copy.id} value={copy.id}>
                  {copy.barcode} ({copy.status}, {copy.condition})
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="issue-barcode-input">Or enter barcode</label>
            <input
              id="issue-barcode-input"
              className="input"
              placeholder="Scan or type barcode"
              value={barcode}
              onChange={(e) => {
                setBarcode(e.target.value);
                if (e.target.value) setSelectedCopyId("");
              }}
            />
          </div>
          <div className="table-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={issueMutation.isPending || (!selectedCopyId && !barcode.trim())}
              onClick={() => issueMutation.mutate()}
            >
              Confirm Issue
            </button>
            <button type="button" className="btn btn-secondary" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ReturnLoanPanel({
  loan,
  onDone,
  onCancel,
}: {
  loan: Loan;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const [condition, setCondition] = useState<CopyCondition>("good");
  const [markLost, setMarkLost] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const returnMutation = useMutation({
    mutationFn: () =>
      circulationApi.returnLoan(loan.id, { condition, mark_lost: markLost, notes: notes.trim() }),
    onSuccess: ({ loan: updated, fine }) => {
      const fineNote = fine ? ` Overdue fine recorded: $${fine.amount} (${fine.days_overdue} days late).` : " Returned with no fine.";
      onDone(`Processed return for ${updated.copy_barcode}.${fineNote}`);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Could not process return."),
  });

  return (
    <div className="card section-gap">
      <h3>Process Return — {loan.book_title} ({loan.copy_barcode})</h3>
      <p className="page-subtitle">
        Member: {loan.member_name} · Due: {loan.due_date}
        {loan.is_overdue ? ` · ${loan.days_overdue} day(s) overdue` : ""}
      </p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="filter-bar">
        <div className="field">
          <label htmlFor="return-condition">Condition on return</label>
          <select
            id="return-condition"
            className="select"
            value={condition}
            onChange={(e) => setCondition(e.target.value as CopyCondition)}
          >
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="return-notes">Notes</label>
          <input
            id="return-notes"
            className="input"
            placeholder="Optional inspection notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="return-lost">
            <input
              id="return-lost"
              type="checkbox"
              checked={markLost}
              onChange={(e) => setMarkLost(e.target.checked)}
            />{" "}
            Mark copy as lost
          </label>
        </div>
        <div className="table-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={returnMutation.isPending}
            onClick={() => returnMutation.mutate()}
          >
            Confirm Return
          </button>
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

export function CirculationPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"requested" | "active" | "overdue" | "returned" | "all">("requested");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [issuingLoan, setIssuingLoan] = useState<Loan | null>(null);
  const [returningLoan, setReturningLoan] = useState<Loan | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const queryParams =
    tab === "overdue"
      ? { overdue: "true", search, page, page_size: 12 }
      : tab === "all"
        ? { search, page, page_size: 12 }
        : { status: tab, search, page, page_size: 12 };

  const { data, isLoading, isError } = useQuery({
    queryKey: ["circulation-loans", tab, search, page],
    queryFn: () => circulationApi.listLoans(queryParams),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ["circulation-loans"] });
    queryClient.invalidateQueries({ queryKey: ["books"] });
    queryClient.invalidateQueries({ queryKey: ["book-copies"] });
    queryClient.invalidateQueries({ queryKey: ["fines"] });
  };

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) => circulationApi.rejectLoan(id, reason),
    onSuccess: () => {
      setFeedback({ type: "success", text: "Loan request rejected." });
      refreshAll();
    },
    onError: (err) => setFeedback({ type: "error", text: err instanceof ApiError ? err.message : "Could not reject." }),
  });

  const renewMutation = useMutation({
    mutationFn: (id: number) => circulationApi.renewLoan(id),
    onSuccess: (updated) => {
      setFeedback({ type: "success", text: `Renewed loan — new due date ${updated.due_date}.` });
      refreshAll();
    },
    onError: (err) => setFeedback({ type: "error", text: err instanceof ApiError ? err.message : "Could not renew." }),
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Circulation Desk</h1>
          <p className="page-subtitle">Issue specific copies for pending requests, manage renewals, and process returns.</p>
        </div>
        <Link to="/librarian/fines" className="btn btn-secondary">Manage Fines</Link>
      </div>

      {feedback && (
        <div className={`alert alert-${feedback.type}`} role="alert">
          {feedback.text}
        </div>
      )}

      {issuingLoan && (
        <IssueLoanPanel
          loan={issuingLoan}
          onCancel={() => setIssuingLoan(null)}
          onDone={(msg) => {
            setIssuingLoan(null);
            setFeedback({ type: "success", text: msg });
            refreshAll();
          }}
        />
      )}

      {returningLoan && (
        <ReturnLoanPanel
          loan={returningLoan}
          onCancel={() => setReturningLoan(null)}
          onDone={(msg) => {
            setReturningLoan(null);
            setFeedback({ type: "success", text: msg });
            refreshAll();
          }}
        />
      )}

      <div className="tabs" role="tablist">
        {[
          { label: "Pending Requests", value: "requested" as const },
          { label: "Active Loans", value: "active" as const },
          { label: "Overdue", value: "overdue" as const },
          { label: "Returned", value: "returned" as const },
          { label: "All", value: "all" as const },
        ].map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={tab === item.value}
            className={`tab-btn${tab === item.value ? " active" : ""}`}
            onClick={() => {
              setTab(item.value);
              setPage(1);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="card">
        <div className="section-header">
          <div className="field">
            <label htmlFor="circ-search">Search loans</label>
            <input
              id="circ-search"
              type="search"
              className="input"
              placeholder="Book title, ISBN, barcode, or member…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>

        {isLoading && <p>Loading loans…</p>}
        {isError && <div className="alert alert-error" role="alert">Could not load circulation records.</div>}

        {data && data.results.length === 0 && (
          <div className="empty-state">No loans in this view.</div>
        )}

        {data && data.results.length > 0 && (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Book</th>
                    <th>Member</th>
                    <th>Copy</th>
                    <th>Status</th>
                    <th>Due Date</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.results.map((loan) => (
                    <tr key={loan.id}>
                      <td><Link to={`/catalog/${loan.book}`}>{loan.book_title}</Link></td>
                      <td>
                        <div>{loan.member_name}</div>
                        <div className="book-meta">{loan.member_email}</div>
                      </td>
                      <td className="mono">{loan.copy_barcode ?? "—"}</td>
                      <td>
                        <StatusBadge value={loan.status} />
                        {loan.is_overdue && (
                          <div><span className="badge badge-status-damaged">{loan.days_overdue}d overdue</span></div>
                        )}
                      </td>
                      <td className="mono">{loan.due_date ?? "—"}</td>
                      <td className="table-actions">
                        {loan.status === "requested" && (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                setReturningLoan(null);
                                setIssuingLoan(loan);
                              }}
                            >
                              Issue Copy
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => rejectMutation.mutate({ id: loan.id, reason: "Request declined by librarian." })}
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {loan.status === "active" && (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                setIssuingLoan(null);
                                setReturningLoan(loan);
                              }}
                            >
                              Return
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={loan.is_overdue}
                              onClick={() => renewMutation.mutate(loan.id)}
                            >
                              Renew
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
          </>
        )}
      </div>
    </div>
  );
}
