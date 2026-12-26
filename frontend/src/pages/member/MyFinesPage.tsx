import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { circulationApi } from "../../api/circulation";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";

export function MyFinesPage() {
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);

  const { data: borrowingStatus } = useQuery({
    queryKey: ["borrowing-status"],
    queryFn: () => circulationApi.myBorrowingStatus(),
  });

  const { data, isLoading, isError } = useQuery({
    queryKey: ["my-fines", { statusFilter, page }],
    queryFn: () => circulationApi.listFines({ status: statusFilter, page, page_size: 12 }),
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>My Fines</h1>
          <p className="page-subtitle">Fines are settled in person at the library desk (no online payments).</p>
        </div>
      </div>

      {borrowingStatus && (
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-label">Unpaid Total</div>
            <div className="stat-value">${borrowingStatus.unpaid_fines_total}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Block Limit</div>
            <div className="stat-value">${borrowingStatus.fine_block_limit}</div>
          </div>
        </div>
      )}

      <div className="tabs" role="tablist">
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
        <div className="card empty-state">
          <h2>No fines on record</h2>
          <p>Return books on time to keep your account clear.</p>
        </div>
      )}

      {data && data.results.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Book</th>
                  <th>Barcode</th>
                  <th>Days Late</th>
                  <th>Rate</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((fine) => (
                  <tr key={fine.id}>
                    <td>{fine.book_title}</td>
                    <td className="mono">{fine.copy_barcode ?? "—"}</td>
                    <td>{fine.days_overdue}</td>
                    <td>${fine.rate_per_day}/day</td>
                    <td className="mono">${fine.amount}</td>
                    <td><StatusBadge value={fine.status} /></td>
                    <td>{fine.notes || "—"}</td>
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
