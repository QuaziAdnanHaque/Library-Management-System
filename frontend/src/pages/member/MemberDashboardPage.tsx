import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { authApi } from "../../api/auth";
import { dashboardApi } from "../../api/dashboard";
import { useAuth } from "../../auth/AuthContext";
import { StatusBadge } from "../../components/StatusBadge";

export function MemberDashboardPage() {
  const { user } = useAuth();

  const { data: settings } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => authApi.publicSettings(),
  });

  const { data, isLoading, isError } = useQuery({
    queryKey: ["member-dashboard"],
    queryFn: () => dashboardApi.member(),
  });

  if (!user) return null;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Welcome, {user.first_name}</h1>
          <p className="page-subtitle">
            Card <strong className="mono">{user.membership_number ?? "—"}</strong>
            {settings ? ` · Loan period: ${settings.loan_days} days · Limit: ${settings.max_active_loans} books` : ""}
          </p>
        </div>
        <div className="table-actions">
          <Link to="/catalog" className="btn btn-primary">Browse Catalog</Link>
          <Link to="/my-donations" className="btn btn-secondary">Donate a Book</Link>
        </div>
      </div>

      {isLoading && <div className="card">Loading your dashboard…</div>}
      {isError && <div className="alert alert-error" role="alert">Could not load member dashboard.</div>}

      {data && (
        <>
          {data.borrowing_status.is_blocked_overdue && (
            <div className="alert alert-error" role="alert">
              You have overdue books. Please return them to restore borrowing access.
            </div>
          )}
          {data.borrowing_status.is_blocked_fines && (
            <div className="alert alert-error" role="alert">
              Unpaid fines (${data.borrowing_status.unpaid_fines_total}) exceed the ${data.borrowing_status.fine_block_limit} borrowing limit.
            </div>
          )}

          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-label">Active Loans</div>
              <div className="stat-value">
                {data.borrowing_status.active_loans_count} / {data.borrowing_status.max_active_loans}
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Overdue Books</div>
              <div className="stat-value">{data.borrowing_status.overdue_loans_count}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Unpaid Fines</div>
              <div className="stat-value">${data.borrowing_status.unpaid_fines_total}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Active Reservations</div>
              <div className="stat-value">{data.reservations.length}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Pending Donations</div>
              <div className="stat-value">{data.donations_summary.pending ?? 0}</div>
            </div>
            {settings && (
              <div className="stat-card">
                <div className="stat-label">Loan Period</div>
                <div className="stat-value">{settings.loan_days} days</div>
              </div>
            )}
          </div>

          <div className="info-grid">
            <div className="card">
              <div className="section-header">
                <h2>Loans & Due Dates</h2>
                <Link to="/my-loans" className="btn btn-secondary btn-sm">View all</Link>
              </div>
              {data.active_loans.length === 0 ? (
                <p className="page-subtitle">No active or requested loans.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Book</th>
                        <th>Status</th>
                        <th>Due Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.active_loans.map((loan) => (
                        <tr key={loan.id}>
                          <td><Link to={`/catalog/${loan.book}`}>{loan.book_title}</Link></td>
                          <td>
                            <StatusBadge value={loan.status} />
                            {loan.is_overdue && (
                              <div><span className="badge badge-status-damaged">{loan.days_overdue}d late</span></div>
                            )}
                          </td>
                          <td className="mono">{loan.due_date ?? "Pending issue"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card">
              <div className="section-header">
                <h2>Unpaid Fines</h2>
                <Link to="/my-fines" className="btn btn-secondary btn-sm">View all</Link>
              </div>
              {data.unpaid_fines.length === 0 ? (
                <p className="page-subtitle">No unpaid fines.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Book</th>
                        <th>Days Late</th>
                        <th>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.unpaid_fines.map((fine) => (
                        <tr key={fine.id}>
                          <td>{fine.book_title}</td>
                          <td>{fine.days_overdue}</td>
                          <td className="mono">${fine.amount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <div className="info-grid section-gap">
            <div className="card">
              <div className="section-header">
                <h2>Reservations</h2>
                <Link to="/my-reservations" className="btn btn-secondary btn-sm">View all</Link>
              </div>
              {data.reservations.length === 0 ? (
                <p className="page-subtitle">No active reservations.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Book</th>
                        <th>Status</th>
                        <th>Queue / Hold</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.reservations.map((res) => (
                        <tr key={res.id}>
                          <td><Link to={`/catalog/${res.book}`}>{res.book_title}</Link></td>
                          <td><StatusBadge value={res.status} /></td>
                          <td className="mono">
                            {res.status === "ready" && res.hold_expires_at
                              ? `Until ${new Date(res.hold_expires_at).toLocaleDateString()}`
                              : res.queue_position
                                ? `#${res.queue_position}`
                                : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card">
              <div className="section-header">
                <h2>Recent Donations</h2>
                <Link to="/my-donations" className="btn btn-secondary btn-sm">View all</Link>
              </div>
              {data.recent_donations.length === 0 ? (
                <p className="page-subtitle">No donations submitted yet.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Title</th>
                        <th>Condition</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recent_donations.map((don) => (
                        <tr key={don.id}>
                          <td>{don.title}</td>
                          <td><StatusBadge value={don.condition} /></td>
                          <td><StatusBadge value={don.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
