import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { catalogApi } from "../../api/catalog";
import { circulationApi } from "../../api/circulation";
import { ApiError } from "../../api/client";
import { dashboardApi } from "../../api/dashboard";
import type { CopyCondition, Fine, Loan } from "../../api/types";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Drawer } from "../../components/Drawer";
import { EmptyState, ErrorState, LoadingState, StatusNotice } from "../../components/PageState";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";
import { formatDueDate, formatShortDate } from "../../utils/dates";

type CirculationTab = "requested" | "active" | "overdue" | "early_returns" | "returned" | "all";
const VALID_TABS = new Set<CirculationTab>(["requested", "active", "overdue", "early_returns", "returned", "all"]);
const CONDITIONS: CopyCondition[] = ["new", "good", "fair", "poor", "damaged"];

interface Receipt {
  title: string;
  hasFine?: boolean;
  items: { label: string; value: string }[];
}

function IssueDrawerContent({
  loan,
  onSuccess,
  onClose,
}: {
  loan: Loan;
  onSuccess: (receipt: Receipt) => void;
  onClose: () => void;
}) {
  const [selectedCopyId, setSelectedCopyId] = useState("");
  const [barcode, setBarcode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { data: copies = [], isLoading, isError, refetch } = useQuery({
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
      onSuccess({
        title: `Issued ${updated.book_title}`,
        items: [
          { label: "Copy barcode", value: updated.copy_barcode ?? "—" },
          { label: "Member", value: updated.member_name },
          { label: "Due date", value: formatDueDate(updated.due_date) },
        ],
      });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Could not issue copy."),
  });

  return (
    <div className="form-grid">
      <div className="detail-list">
        <div className="detail-row">
          <span className="detail-key">Member</span>
          <span className="detail-value">{loan.member_name}</span>
        </div>
        <div className="detail-row">
          <span className="detail-key">Email</span>
          <span className="detail-value">{loan.member_email}</span>
        </div>
        <div className="detail-row">
          <span className="detail-key">Requested</span>
          <span className="detail-value">{formatShortDate(loan.requested_at)}</span>
        </div>
      </div>

      {error && <StatusNotice type="error" text={error} />}

      {isLoading && <LoadingState message="Loading copies…" />}
      {isError && <ErrorState message="Could not load copies for this book." onRetry={() => refetch()} />}

      {!isLoading && !isError && (
        <>
          <div className="field">
            <label htmlFor="issue-copy-select">Select copy</label>
            <select
              id="issue-copy-select"
              className="select"
              value={selectedCopyId}
              onChange={(e) => {
                setSelectedCopyId(e.target.value);
                if (e.target.value) setBarcode("");
              }}
            >
              <option value="">Choose an available or held copy…</option>
              {issuableCopies.map((copy) => (
                <option key={copy.id} value={copy.id}>
                  {copy.barcode} ({copy.status === "on_hold" ? "on hold" : copy.status}, {copy.condition})
                </option>
              ))}
            </select>
            {issuableCopies.length === 0 && (
              <span className="field-error">No available or held copies found for this title.</span>
            )}
          </div>

          <div className="field">
            <label htmlFor="issue-barcode-input">Or scan / type barcode</label>
            <input
              id="issue-barcode-input"
              className="input mono"
              placeholder="e.g. DEMO-EJ-01"
              value={barcode}
              onChange={(e) => {
                setBarcode(e.target.value);
                if (e.target.value) setSelectedCopyId("");
              }}
            />
          </div>

          <div className="dialog-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={issueMutation.isPending || (!selectedCopyId && !barcode.trim())}
              onClick={() => issueMutation.mutate()}
            >
              {issueMutation.isPending ? "Issuing…" : "Confirm issue"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function ReturnDrawerContent({
  loan,
  onSuccess,
  onClose,
}: {
  loan: Loan;
  onSuccess: (receipt: Receipt) => void;
  onClose: () => void;
}) {
  const [condition, setCondition] = useState<CopyCondition>("good");
  const [markLost, setMarkLost] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const returnMutation = useMutation({
    mutationFn: () =>
      circulationApi.returnLoan(loan.id, { condition, mark_lost: markLost, notes: notes.trim() }),
    onSuccess: ({ loan: updated, fine }: { loan: Loan; fine: Fine | null }) => {
      const items = [
        { label: "Copy barcode", value: updated.copy_barcode ?? "—" },
        { label: "Member", value: updated.member_name },
        { label: "Condition", value: markLost ? "Marked lost" : condition },
      ];
      if (fine) {
        items.push({
          label: "Fine recorded",
          value: `$${fine.amount} (${fine.days_overdue} ${fine.days_overdue === 1 ? "day" : "days"} late, unpaid)`,
        });
      } else {
        items.push({ label: "Fine", value: "None (returned on time)" });
      }
      onSuccess({
        title: `Returned ${updated.book_title}`,
        hasFine: Boolean(fine),
        items,
      });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Could not process return."),
  });

  return (
    <div className="form-grid">
      <div className="detail-list">
        <div className="detail-row">
          <span className="detail-key">Copy barcode</span>
          <span className="detail-value mono">{loan.copy_barcode ?? "—"}</span>
        </div>
        <div className="detail-row">
          <span className="detail-key">Member</span>
          <span className="detail-value">{loan.member_name}</span>
        </div>
        <div className="detail-row">
          <span className="detail-key">Due</span>
          <span className={`detail-value${loan.is_overdue ? " text-danger" : ""}`}>
            {formatDueDate(loan.due_date)}
          </span>
        </div>
      </div>

      {error && <StatusNotice type="error" text={error} />}

      <div className="field">
        <label htmlFor="return-condition">Condition on return</label>
        <select
          id="return-condition"
          className="select"
          value={condition}
          disabled={markLost}
          onChange={(e) => setCondition(e.target.value as CopyCondition)}
        >
          {CONDITIONS.map((c) => (
            <option key={c} value={c}>
              {c.charAt(0).toUpperCase() + c.slice(1)}
            </option>
          ))}
        </select>
        {condition === "damaged" && !markLost && (
          <span className="field-hint">Damaged copies will be held out of circulation instead of assigned to waiting members.</span>
        )}
      </div>

      <label className="checkbox-row" htmlFor="return-lost">
        <input
          id="return-lost"
          type="checkbox"
          checked={markLost}
          onChange={(e) => setMarkLost(e.target.checked)}
        />
        <span>Mark copy as lost</span>
      </label>

      <div className="field">
        <label htmlFor="return-notes">Inspection notes (optional)</label>
        <textarea
          id="return-notes"
          className="textarea"
          rows={3}
          placeholder="Describe damage, missing dust jacket, etc."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      <div className="dialog-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={returnMutation.isPending}
          onClick={() => returnMutation.mutate()}
        >
          {returnMutation.isPending ? "Saving…" : "Confirm return"}
        </button>
      </div>
    </div>
  );
}

export function CirculationPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const rawTab = searchParams.get("tab") as CirculationTab | null;
  const tab: CirculationTab = rawTab && VALID_TABS.has(rawTab) ? rawTab : "requested";
  const urlSearch = searchParams.get("search") ?? "";
  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);

  const [searchInput, setSearchInput] = useState(urlSearch);
  const [issuingLoan, setIssuingLoan] = useState<Loan | null>(null);
  const [returningLoan, setReturningLoan] = useState<Loan | null>(null);
  const [rejectingLoan, setRejectingLoan] = useState<Loan | null>(null);
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    searchInputRef.current?.focus();
  }, []);

  useEffect(() => {
    setSearchInput(urlSearch);
  }, [urlSearch]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === urlSearch) return;
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      if (trimmed) next.set("search", trimmed);
      else next.delete("search");
      next.delete("page");
      setSearchParams(next, { replace: true });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, urlSearch, searchParams, setSearchParams]);

  const setTab = (nextTab: CirculationTab) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", nextTab);
    next.delete("page");
    setSearchParams(next);
  };

  const setPage = (nextPage: number) => {
    const next = new URLSearchParams(searchParams);
    if (nextPage > 1) next.set("page", String(nextPage));
    else next.delete("page");
    setSearchParams(next);
  };

  const queryParams =
    tab === "overdue"
      ? { overdue: "true", search: urlSearch, ordering: "due_date", page, page_size: 12 }
      : tab === "early_returns"
        ? { early_return_requested: "true", search: urlSearch, ordering: "early_return_requested_at", page, page_size: 12 }
        : tab === "requested"
          ? { status: "requested", search: urlSearch, ordering: "requested_at", page, page_size: 12 }
          : tab === "active"
            ? { status: "active", search: urlSearch, ordering: "due_date", page, page_size: 12 }
            : tab === "returned"
              ? { status: "returned", search: urlSearch, ordering: "-returned_at", page, page_size: 12 }
              : { search: urlSearch, page, page_size: 12 };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["circulation-loans", tab, urlSearch, page],
    queryFn: () => circulationApi.listLoans(queryParams),
  });

  const { data: dashboard } = useQuery({
    queryKey: ["librarian-dashboard"],
    queryFn: () => dashboardApi.librarian(),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ["circulation-loans"] });
    queryClient.invalidateQueries({ queryKey: ["librarian-dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["books"] });
    queryClient.invalidateQueries({ queryKey: ["book-copies"] });
    queryClient.invalidateQueries({ queryKey: ["fines"] });
  };

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) => circulationApi.rejectLoan(id, reason),
    onSuccess: (updated) => {
      setRejectingLoan(null);
      setRejectError(null);
      setNotice({ type: "success", text: `Rejected loan request for "${updated.book_title}".` });
      refreshAll();
    },
    onError: (err) => setRejectError(err instanceof ApiError ? err.message : "Could not reject request."),
  });

  const renewMutation = useMutation({
    mutationFn: (id: number) => circulationApi.renewLoan(id),
    onSuccess: (updated) => {
      setReceipt({
        title: `Renewed ${updated.book_title}`,
        items: [
          { label: "Copy barcode", value: updated.copy_barcode ?? "—" },
          { label: "Member", value: updated.member_name },
          { label: "New due date", value: formatDueDate(updated.due_date) },
        ],
      });
      refreshAll();
    },
    onError: (err) => setNotice({ type: "error", text: err instanceof ApiError ? err.message : "Could not renew loan." }),
  });

  const tabs: { value: CirculationTab; label: string; count?: number }[] = [
    { value: "requested", label: "Pending requests", count: dashboard?.counts.pending_loan_requests },
    { value: "active", label: "Active loans", count: dashboard?.counts.active_loans },
    { value: "overdue", label: "Overdue", count: dashboard?.counts.overdue_loans },
    { value: "early_returns", label: "Early returns", count: dashboard?.counts.early_return_requests },
    { value: "returned", label: "Returned" },
    { value: "all", label: "All" },
  ];

  const activeLoanId = issuingLoan?.id ?? returningLoan?.id ?? null;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Circulation</h1>
          <p className="page-subtitle">Scan a barcode or search by title, ISBN, or member to issue and return copies.</p>
        </div>
      </div>

      {receipt && (
        <div
          className={`alert receipt-card${receipt.hasFine ? " receipt-card-fine" : ""}`}
          role="status"
          aria-live="polite"
        >
          <div className="notice-row">
            <strong>{receipt.title}</strong>
            <button type="button" className="notice-dismiss" aria-label="Dismiss receipt" onClick={() => setReceipt(null)}>
              ×
            </button>
          </div>
          <div className="receipt-details">
            {receipt.items.map((item) => (
              <span key={item.label}>
                <span className="detail-key">{item.label}: </span>
                <strong>{item.value}</strong>
              </span>
            ))}
          </div>
        </div>
      )}

      {notice && (
        <StatusNotice type={notice.type} text={notice.text} onDismiss={() => setNotice(null)} />
      )}

      <div className="tabs" role="tablist" aria-label="Loan status">
        {tabs.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={tab === item.value}
            className={`tab-btn${tab === item.value ? " active" : ""}`}
            onClick={() => setTab(item.value)}
          >
            <span>{item.label}</span>
            {item.count !== undefined && <span className="tab-count">{item.count}</span>}
          </button>
        ))}
      </div>

      <div className="card">
        <div className="search-toolbar">
          <div className="field">
            <label htmlFor="circ-search">Scan barcode or search loans</label>
            <input
              ref={searchInputRef}
              id="circ-search"
              type="search"
              className="input"
              placeholder="Barcode, book title, ISBN, or member name/email"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          {urlSearch && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSearchInput("");
                const next = new URLSearchParams(searchParams);
                next.delete("search");
                next.delete("page");
                setSearchParams(next);
                searchInputRef.current?.focus();
              }}
            >
              Clear search
            </button>
          )}
        </div>

        {isLoading && <LoadingState message="Loading loans…" />}
        {isError && <ErrorState message="Could not load circulation records." onRetry={() => refetch()} />}

        {!isLoading && !isError && data && data.results.length === 0 && (
          <EmptyState
            title={urlSearch ? "No matching loans" : "Nothing in this queue"}
            description={
              urlSearch
                ? "Try a different barcode, title, or member email, or clear the search."
                : tab === "requested"
                  ? "All pending pickup requests have been handled."
                  : tab === "overdue"
                    ? "No overdue copies right now."
                    : "Switch tabs to view other loans."
            }
            action={
              urlSearch ? (
                <button type="button" className="btn btn-secondary" onClick={() => setSearchInput("")}>
                  Clear search
                </button>
              ) : undefined
            }
          />
        )}

        {!isLoading && !isError && data && data.results.length > 0 && (
          <>
            <div className="table-wrap">
              <table className="data-table responsive-table">
                <thead>
                  <tr>
                    <th>Book</th>
                    <th>Member</th>
                    <th>Copy</th>
                    <th>Status</th>
                    <th>Due date</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.results.map((loan) => (
                    <tr key={loan.id} className={activeLoanId === loan.id ? "row-selected" : undefined}>
                      <td data-label="Book">
                        <Link to={`/catalog/${loan.book}`}>{loan.book_title}</Link>
                      </td>
                      <td data-label="Member">
                        <div>
                          <div>{loan.member_name}</div>
                          <div className="book-meta">{loan.member_email}</div>
                        </div>
                      </td>
                      <td data-label="Copy" className="mono">
                        {loan.copy_barcode ?? "—"}
                      </td>
                      <td data-label="Status">
                        <div>
                          <StatusBadge value={loan.is_overdue ? "overdue" : loan.status} />
                          {loan.status === "active" && loan.early_return_requested_at && (
                            <div className="field-hint">
                              Early return requested{loan.early_return_note ? `: ${loan.early_return_note}` : ""}
                            </div>
                          )}
                        </div>
                      </td>
                      <td data-label="Due date">
                        <span className={loan.is_overdue ? "overdue-line" : undefined}>
                          {loan.due_date ? formatDueDate(loan.due_date) : `Requested ${formatShortDate(loan.requested_at)}`}
                        </span>
                      </td>
                      <td className="td-actions">
                        <div className="table-actions">
                          {loan.status === "requested" && (
                            <>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                  setReturningLoan(null);
                                  setNotice(null);
                                  setIssuingLoan(loan);
                                }}
                              >
                                Issue copy
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => {
                                  setRejectError(null);
                                  setRejectingLoan(loan);
                                }}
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
                                  setNotice(null);
                                  setReturningLoan(loan);
                                }}
                              >
                                Return
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={loan.is_overdue || renewMutation.isPending}
                                title={loan.is_overdue ? "Overdue loans cannot be renewed" : undefined}
                                onClick={() => renewMutation.mutate(loan.id)}
                              >
                                Renew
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
          </>
        )}
      </div>

      <Drawer
        open={issuingLoan !== null}
        title={issuingLoan ? `Issue: ${issuingLoan.book_title}` : "Issue copy"}
        subtitle="Select or scan the physical copy to hand to the member."
        onClose={() => setIssuingLoan(null)}
      >
        {issuingLoan && (
          <IssueDrawerContent
            loan={issuingLoan}
            onClose={() => setIssuingLoan(null)}
            onSuccess={(nextReceipt) => {
              setIssuingLoan(null);
              setReceipt(nextReceipt);
              refreshAll();
            }}
          />
        )}
      </Drawer>

      <Drawer
        open={returningLoan !== null}
        title={returningLoan ? `Return: ${returningLoan.book_title}` : "Return copy"}
        subtitle="Inspect condition before returning the copy to circulation."
        onClose={() => setReturningLoan(null)}
      >
        {returningLoan && (
          <ReturnDrawerContent
            loan={returningLoan}
            onClose={() => setReturningLoan(null)}
            onSuccess={(nextReceipt) => {
              setReturningLoan(null);
              setReceipt(nextReceipt);
              refreshAll();
            }}
          />
        )}
      </Drawer>

      <ConfirmDialog
        open={rejectingLoan !== null}
        title={rejectingLoan ? `Reject request for "${rejectingLoan.book_title}"?` : "Reject request?"}
        description={
          rejectingLoan
            ? `This will reject ${rejectingLoan.member_name}'s pickup request and notify them via their loan history.`
            : ""
        }
        confirmLabel="Reject request"
        tone="danger"
        noteLabel="Reason for rejection"
        notePlaceholder="Explain why this request cannot be fulfilled…"
        noteRequired
        isSubmitting={rejectMutation.isPending}
        error={rejectError}
        onCancel={() => {
          setRejectingLoan(null);
          setRejectError(null);
        }}
        onConfirm={(reason) => {
          if (rejectingLoan) {
            rejectMutation.mutate({ id: rejectingLoan.id, reason });
          }
        }}
      />
    </div>
  );
}
