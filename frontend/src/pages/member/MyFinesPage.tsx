import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { circulationApi } from "../../api/circulation";
import { EmptyState, ErrorState, LoadingState } from "../../components/PageState";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";

export function MyFinesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = searchParams.get("status") ?? "";
  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);

  const { data: borrowingStatus } = useQuery({
    queryKey: ["borrowing-status"],
    queryFn: () => circulationApi.myBorrowingStatus(),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["my-fines", { statusFilter, page }],
    queryFn: () => circulationApi.listFines({ status: statusFilter, ordering: "-created_at", page, page_size: 12 }),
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

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>My fines</h1>
          <p className="page-subtitle">Fines are paid in person at the front desk (no online payments).</p>
        </div>
      </div>

      {borrowingStatus && (
        <div className="summary-line" role="status">
          <span className={`summary-item${borrowingStatus.is_blocked_fines ? " summary-item-danger" : ""}`}>
            Unpaid total: <strong>${borrowingStatus.unpaid_fines_total}</strong>
          </span>
          <span className="summary-dot" aria-hidden="true">·</span>
          <span className="summary-item">
            Borrowing block limit: <strong>${borrowingStatus.fine_block_limit}</strong>
          </span>
          {borrowingStatus.is_blocked_fines && (
            <>
              <span className="summary-dot" aria-hidden="true">·</span>
              <StatusBadge value="blocked" label="Borrowing blocked" />
            </>
          )}
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="Filter fines">
        {[
          { label: "All", value: "" },
          { label: "Unpaid", value: "unpaid" },
          { label: "Paid", value: "paid" },
          { label: "Waived", value: "waived" },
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

      {isLoading && <LoadingState message="Loading fines…" />}
      {isError && <ErrorState message="Could not load fines." onRetry={() => refetch()} />}

      {!isLoading && !isError && data && data.results.length === 0 && (
        <div className="card">
          <EmptyState
            title="No fines on record"
            description="Return books on or before their due date to keep your account clear."
            action={<Link to="/my-loans" className="btn btn-secondary">Check due dates</Link>}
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
                  <th>Barcode</th>
                  <th>Days late</th>
                  <th>Rate</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((fine) => (
                  <tr key={fine.id}>
                    <td data-label="Book">{fine.book_title}</td>
                    <td data-label="Barcode" className="mono">{fine.copy_barcode ?? "—"}</td>
                    <td data-label="Days late">{fine.days_overdue}</td>
                    <td data-label="Rate">${fine.rate_per_day}/day</td>
                    <td data-label="Amount" className="mono">${fine.amount}</td>
                    <td data-label="Status"><StatusBadge value={fine.status} /></td>
                    <td data-label="Notes">{fine.notes || "—"}</td>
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
