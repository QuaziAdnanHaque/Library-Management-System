import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { dashboardApi } from "../../api/dashboard";
import { useAuth } from "../../auth/AuthContext";
import { StatusBadge } from "../../components/StatusBadge";

export function LibrarianDashboardPage() {
  const { user } = useAuth();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["librarian-dashboard"],
    queryFn: () => dashboardApi.librarian(),
  });

  if (!user) return null;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Welcome, {user.first_name}</h1>
          <p className="page-subtitle">Staff overview of pending requests, overdue books, holds, and donations.</p>
        </div>
        <div className="table-actions">
          <Link to="/librarian/circulation" className="btn btn-primary">Open Circulation</Link>
          <Link to="/librarian/donations" className="btn btn-secondary">Review Donations</Link>
        </div>
      </div>

      {isLoading && <div className="card">Loading dashboard…</div>}
      {isError && <div className="alert alert-error" role="alert">Could not load librarian dashboard.</div>}

      {data && (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-label">Pending Requests</div>
              <div className="stat-value">{data.counts.pending_loan_requests}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Overdue Loans</div>
              <div className="stat-value">{data.counts.overdue_loans}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Pending Donations</div>
              <div className="stat-value">{data.counts.pending_donations}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Awaiting Receipt</div>
              <div className="stat-value">{data.counts.approved_donations}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Ready Holds</div>
              <div className="stat-value">{data.counts.ready_holds}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Unpaid Fines</div>
              <div className="stat-value">${data.counts.unpaid_fines_total}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Available Copies</div>
              <div className="stat-value">{data.counts.available_copies}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Damaged / Lost</div>
              <div className="stat-value">{data.counts.damaged_or_lost_copies}</div>
            </div>
          </div>

          <div className="info-grid">
            <div className="card">
              <div className="section-header">
                <h2>Pending Loan Requests</h2>
                <Link to="/librarian/circulation" className="btn btn-secondary btn-sm">Circulation</Link>
              </div>
              {data.pending_loan_requests.length === 0 ? (
                <p className="page-subtitle">No pending requests.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Book</th>
                        <th>Member</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.pending_loan_requests.map((loan) => (
                        <tr key={loan.id}>
                          <td><Link to={`/catalog/${loan.book}`}>{loan.book_title}</Link></td>
                          <td>{loan.member_name}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card">
              <div className="section-header">
                <h2>Overdue Books</h2>
                <Link to="/librarian/circulation" className="btn btn-secondary btn-sm">Process returns</Link>
              </div>
              {data.overdue_loans.length === 0 ? (
                <p className="page-subtitle">No overdue books.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Book</th>
                        <th>Member</th>
                        <th>Overdue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.overdue_loans.map((loan) => (
                        <tr key={loan.id}>
                          <td>
                            <div>{loan.book_title}</div>
                            <div className="book-meta mono">{loan.copy_barcode}</div>
                          </td>
                          <td>{loan.member_name}</td>
                          <td><span className="badge badge-status-damaged">{loan.days_overdue}d</span></td>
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
                <h2>Donations Queue</h2>
                <Link to="/librarian/donations" className="btn btn-secondary btn-sm">Review all</Link>
              </div>
              {data.pending_donations.length === 0 && data.approved_donations.length === 0 ? (
                <p className="page-subtitle">No donations awaiting review or receipt.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Title</th>
                        <th>Donor</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...data.pending_donations, ...data.approved_donations].map((don) => (
                        <tr key={don.id}>
                          <td>{don.title}</td>
                          <td>{don.donor_name}</td>
                          <td><StatusBadge value={don.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card">
              <div className="section-header">
                <h2>Active Holds (Expiring Soonest)</h2>
                <Link to="/librarian/reservations" className="btn btn-secondary btn-sm">Holds Queue</Link>
              </div>
              {data.expiring_holds.length === 0 ? (
                <p className="page-subtitle">No copies currently on hold.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Book</th>
                        <th>Member</th>
                        <th>Expires</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.expiring_holds.map((res) => (
                        <tr key={res.id}>
                          <td>
                            <div>{res.book_title}</div>
                            <div className="book-meta mono">{res.copy_barcode}</div>
                          </td>
                          <td>{res.member_name}</td>
                          <td className="mono">
                            {res.hold_expires_at ? new Date(res.hold_expires_at).toLocaleString() : "—"}
                          </td>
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
