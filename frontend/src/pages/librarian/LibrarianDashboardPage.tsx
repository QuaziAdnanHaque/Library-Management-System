import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { dashboardApi } from "../../api/dashboard";
import { useAuth } from "../../auth/AuthContext";
import { ErrorState, LoadingState } from "../../components/PageState";
import { StatusBadge } from "../../components/StatusBadge";
import { formatDueDate, formatHoldDeadline } from "../../utils/dates";

export function LibrarianDashboardPage() {
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["librarian-dashboard"],
    queryFn: () => dashboardApi.librarian(),
  });

  if (!user) return null;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Welcome, {user.first_name}</h1>
          <p className="page-subtitle">Today at the front desk. Pick a task below to jump straight to that queue.</p>
        </div>
        <Link to="/librarian/circulation" className="btn btn-primary">
          Open circulation
        </Link>
      </div>

      {isLoading && <LoadingState message="Loading today's tasks…" />}
      {isError && <ErrorState message="Could not load today's front desk overview." onRetry={() => refetch()} />}

      {data && (
        <>
          <div className="summary-line" role="status">
            <span className="summary-item">
              <strong>{data.counts.available_copies}</strong> available copies
            </span>
            <span className="summary-dot" aria-hidden="true">·</span>
            <span className="summary-item">
              <strong>{data.counts.active_loans}</strong> active loans
            </span>
            <span className="summary-dot" aria-hidden="true">·</span>
            <span className="summary-item">
              <strong>{data.counts.on_hold_copies}</strong> on hold
            </span>
            <span className="summary-dot" aria-hidden="true">·</span>
            <span className={`summary-item${data.counts.damaged_or_lost_copies > 0 ? " summary-item-danger" : ""}`}>
              <strong>{data.counts.damaged_or_lost_copies}</strong> damaged or lost
            </span>
            <span className="summary-dot" aria-hidden="true">·</span>
            <span className="summary-item">
              Unpaid fines: <strong>${data.counts.unpaid_fines_total}</strong>
            </span>
          </div>

          <section aria-labelledby="tasks-heading">
            <h2 id="tasks-heading">Tasks waiting</h2>
            <div className="task-list">
              <Link
                to="/librarian/circulation?tab=requested"
                className={`task-row${data.counts.pending_loan_requests > 0 ? " task-row-active" : ""}`}
              >
                <div>
                  <div className="task-row-title">Pending loan requests</div>
                  <div className="task-row-hint">Issue a specific copy or reject with a reason</div>
                </div>
                <span className="task-row-count">{data.counts.pending_loan_requests}</span>
              </Link>

              <Link
                to="/librarian/circulation?tab=overdue"
                className={`task-row${data.counts.overdue_loans > 0 ? " task-row-urgent" : ""}`}
              >
                <div>
                  <div className="task-row-title">Overdue books</div>
                  <div className="task-row-hint">Process returns and record late fines</div>
                </div>
                <span className="task-row-count">{data.counts.overdue_loans}</span>
              </Link>

              <Link
                to="/librarian/circulation?tab=early_returns"
                className={`task-row${data.counts.early_return_requests > 0 ? " task-row-active" : ""}`}
              >
                <div>
                  <div className="task-row-title">Early return requests</div>
                  <div className="task-row-hint">Members planning to drop off books before their due date</div>
                </div>
                <span className="task-row-count">{data.counts.early_return_requests}</span>
              </Link>

              <Link
                to="/librarian/reservations?status=ready"
                className={`task-row${data.counts.ready_holds > 0 ? " task-row-active" : ""}`}
              >
                <div>
                  <div className="task-row-title">Ready holds awaiting pickup</div>
                  <div className="task-row-hint">
                    {data.counts.waiting_reservations} waiting in queue behind active holds
                  </div>
                </div>
                <span className="task-row-count">{data.counts.ready_holds}</span>
              </Link>

              <Link
                to="/librarian/donations?status=pending"
                className={`task-row${data.counts.pending_donations > 0 ? " task-row-active" : ""}`}
              >
                <div>
                  <div className="task-row-title">Donations to review</div>
                  <div className="task-row-hint">Approve or reject incoming donation proposals</div>
                </div>
                <span className="task-row-count">{data.counts.pending_donations}</span>
              </Link>

              <Link
                to="/librarian/donations?status=approved"
                className={`task-row${data.counts.approved_donations > 0 ? " task-row-active" : ""}`}
              >
                <div>
                  <div className="task-row-title">Approved donations awaiting receipt</div>
                  <div className="task-row-hint">Mark received to add Book and copy into the catalog</div>
                </div>
                <span className="task-row-count">{data.counts.approved_donations}</span>
              </Link>

              <Link
                to="/librarian/fines?status=unpaid"
                className={`task-row${data.counts.unpaid_fines_count > 0 ? " task-row-active" : ""}`}
              >
                <div>
                  <div className="task-row-title">Unpaid fines (${data.counts.unpaid_fines_total})</div>
                  <div className="task-row-hint">Record in-person payments or waive overdue charges</div>
                </div>
                <span className="task-row-count">{data.counts.unpaid_fines_count}</span>
              </Link>
            </div>
          </section>

          <div className="info-grid">
            <div className="card">
              <div className="section-header">
                <h2>Most overdue loans</h2>
                <Link to="/librarian/circulation?tab=overdue" className="btn btn-secondary btn-sm">
                  View all
                </Link>
              </div>
              {data.overdue_loans.length === 0 ? (
                <p className="page-subtitle">No overdue books right now.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table responsive-table">
                    <thead>
                      <tr>
                        <th>Book</th>
                        <th>Member</th>
                        <th>Due</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.overdue_loans.map((loan) => (
                        <tr key={loan.id}>
                          <td data-label="Book">
                            <div>
                              <Link to={`/catalog/${loan.book}`}>{loan.book_title}</Link>
                              <div className="book-meta mono">{loan.copy_barcode}</div>
                            </div>
                          </td>
                          <td data-label="Member">{loan.member_name}</td>
                          <td data-label="Due" className="overdue-line">{formatDueDate(loan.due_date)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card">
              <div className="section-header">
                <h2>Holds expiring soonest</h2>
                <Link to="/librarian/reservations?status=ready" className="btn btn-secondary btn-sm">
                  View all
                </Link>
              </div>
              {data.expiring_holds.length === 0 ? (
                <p className="page-subtitle">No copies currently on hold.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table responsive-table">
                    <thead>
                      <tr>
                        <th>Book</th>
                        <th>Member</th>
                        <th>Deadline</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.expiring_holds.map((res) => (
                        <tr key={res.id}>
                          <td data-label="Book">
                            <div>
                              <Link to={`/catalog/${res.book}`}>{res.book_title}</Link>
                              <div className="book-meta mono">{res.copy_barcode}</div>
                            </div>
                          </td>
                          <td data-label="Member">{res.member_name}</td>
                          <td data-label="Deadline">{formatHoldDeadline(res.hold_expires_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {(data.pending_loan_requests.length > 0 || data.pending_donations.length > 0 || data.approved_donations.length > 0) && (
            <div className="info-grid section-gap">
              <div className="card">
                <div className="section-header">
                  <h2>Next pickup requests</h2>
                  <Link to="/librarian/circulation?tab=requested" className="btn btn-secondary btn-sm">
                    Issue copies
                  </Link>
                </div>
                {data.pending_loan_requests.length === 0 ? (
                  <p className="page-subtitle">No pending pickup requests.</p>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table responsive-table">
                      <thead>
                        <tr>
                          <th>Book</th>
                          <th>Member</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.pending_loan_requests.map((loan) => (
                          <tr key={loan.id}>
                            <td data-label="Book">
                              <Link to={`/librarian/circulation?tab=requested&search=${encodeURIComponent(loan.book_title)}`}>
                                {loan.book_title}
                              </Link>
                            </td>
                            <td data-label="Member">{loan.member_name}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="card">
                <div className="section-header">
                  <h2>Donations queue</h2>
                  <Link to="/librarian/donations?status=pending" className="btn btn-secondary btn-sm">
                    Review
                  </Link>
                </div>
                {data.pending_donations.length === 0 && data.approved_donations.length === 0 ? (
                  <p className="page-subtitle">No donations waiting.</p>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table responsive-table">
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
                            <td data-label="Title">
                              <Link to={`/librarian/donations?status=${don.status}`}>{don.title}</Link>
                            </td>
                            <td data-label="Donor">{don.donor_name}</td>
                            <td data-label="Status"><StatusBadge value={don.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
