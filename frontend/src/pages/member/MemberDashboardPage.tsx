import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { authApi } from "../../api/auth";
import { dashboardApi } from "../../api/dashboard";
import { useAuth } from "../../auth/AuthContext";
import { ErrorState, LoadingState } from "../../components/PageState";
import { StatusBadge } from "../../components/StatusBadge";
import { formatDueDate, formatHoldDeadline } from "../../utils/dates";

export function MemberDashboardPage() {
  const { user } = useAuth();

  const { data: settings } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => authApi.publicSettings(),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["member-dashboard"],
    queryFn: () => dashboardApi.member(),
  });

  if (!user) return null;

  const readyHolds = (data?.reservations ?? []).filter((r) => r.status === "ready");
  const waitingHolds = (data?.reservations ?? []).filter((r) => r.status === "waiting");
  const overdueLoans = (data?.active_loans ?? []).filter((l) => l.is_overdue);
  const currentLoans = (data?.active_loans ?? []).filter((l) => !l.is_overdue);
  const hasActions =
    overdueLoans.length > 0 || (data?.unpaid_fines.length ?? 0) > 0 || readyHolds.length > 0;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Welcome, {user.first_name}</h1>
          <p className="page-subtitle">
            Card <span className="mono">{user.membership_number ?? "—"}</span>
            {settings ? ` · Loan period: ${settings.loan_days} days` : ""}
          </p>
        </div>
        <div className="table-actions">
          <Link to="/catalog" className="btn btn-primary">
            Browse catalog
          </Link>
          <Link to="/my-donations" className="btn btn-secondary">
            Donate a book
          </Link>
        </div>
      </div>

      {isLoading && <LoadingState message="Loading your account…" />}
      {isError && <ErrorState message="Could not load your dashboard." onRetry={() => refetch()} />}

      {data && (
        <>
          {/* 1. Borrowing status first */}
          <div className="summary-line" role="status">
            <span className="summary-item">
              <StatusBadge
                value={
                  data.borrowing_status.is_blocked_overdue || data.borrowing_status.is_blocked_fines
                    ? "blocked"
                    : data.borrowing_status.is_limit_reached
                      ? "unavailable"
                      : "available"
                }
                label={
                  data.borrowing_status.is_blocked_overdue || data.borrowing_status.is_blocked_fines
                    ? "Borrowing blocked"
                    : data.borrowing_status.is_limit_reached
                      ? "Loan limit reached"
                      : "Good standing"
                }
              />
            </span>
            <span className="summary-item">
              <strong>
                {data.borrowing_status.active_loans_count} / {data.borrowing_status.max_active_loans}
              </strong>{" "}
              active loans
              {data.borrowing_status.requested_loans_count > 0
                ? ` (+${data.borrowing_status.requested_loans_count} pending)`
                : ""}
            </span>
            <span className="summary-dot" aria-hidden="true">·</span>
            <span className={`summary-item${data.borrowing_status.overdue_loans_count > 0 ? " summary-item-danger" : ""}`}>
              <strong>{data.borrowing_status.overdue_loans_count}</strong> overdue
            </span>
            <span className="summary-dot" aria-hidden="true">·</span>
            <span className={`summary-item${data.borrowing_status.is_blocked_fines ? " summary-item-danger" : ""}`}>
              Unpaid fines: <strong>${data.borrowing_status.unpaid_fines_total}</strong>
            </span>
          </div>

          {data.borrowing_status.is_blocked_overdue && (
            <div className="alert alert-error" role="alert">
              Borrowing is blocked until your overdue {data.borrowing_status.overdue_loans_count === 1 ? "book is" : "books are"} returned.
            </div>
          )}
          {data.borrowing_status.is_blocked_fines && (
            <div className="alert alert-error" role="alert">
              Borrowing is blocked because unpaid fines (${data.borrowing_status.unpaid_fines_total}) exceed the ${data.borrowing_status.fine_block_limit} limit. Pay at the front desk to restore access.
            </div>
          )}

          {/* 2. Actions needing attention */}
          {hasActions && (
            <section className="section-gap" aria-labelledby="member-actions-heading">
              <h2 id="member-actions-heading">Needs your attention</h2>
              <div className="action-list">
                {overdueLoans.map((loan) => (
                  <div key={`overdue-${loan.id}`} className="action-item action-item-urgent">
                    <div>
                      <div className="task-row-title">
                        <Link to={`/catalog/${loan.book}`}>{loan.book_title}</Link>
                      </div>
                      <div className="overdue-line">{formatDueDate(loan.due_date)}</div>
                    </div>
                    <Link to="/my-loans" className="btn btn-secondary btn-sm">
                      View loan
                    </Link>
                  </div>
                ))}

                {readyHolds.map((res) => (
                  <div key={`hold-${res.id}`} className="action-item action-item-ready">
                    <div>
                      <div className="task-row-title">
                        Hold ready: <Link to={`/catalog/${res.book}`}>{res.book_title}</Link>
                      </div>
                      <div className="task-row-hint">
                        Pick up before {formatHoldDeadline(res.hold_expires_at)}
                      </div>
                    </div>
                    <Link to="/my-reservations" className="btn btn-primary btn-sm">
                      Request pickup
                    </Link>
                  </div>
                ))}

                {data.unpaid_fines.map((fine) => (
                  <div key={`fine-${fine.id}`} className="action-item action-item-urgent">
                    <div>
                      <div className="task-row-title">
                        Unpaid fine: ${fine.amount} ({fine.book_title})
                      </div>
                      <div className="task-row-hint">
                        {fine.days_overdue} {fine.days_overdue === 1 ? "day" : "days"} late — pay at the library desk
                      </div>
                    </div>
                    <Link to="/my-fines" className="btn btn-secondary btn-sm">
                      View fines
                    </Link>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 3. Current books with due dates */}
          <div className="info-grid section-gap">
            <div className="card">
              <div className="section-header">
                <h2>Current books</h2>
                <Link to="/my-loans" className="btn btn-secondary btn-sm">
                  All loans
                </Link>
              </div>
              {currentLoans.length === 0 ? (
                <p className="page-subtitle">
                  You have no current loans. <Link to="/catalog">Browse the catalog</Link> to request a book.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table responsive-table">
                    <thead>
                      <tr>
                        <th>Book</th>
                        <th>Status</th>
                        <th>Due date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {currentLoans.map((loan) => (
                        <tr key={loan.id}>
                          <td data-label="Book">
                            <Link to={`/catalog/${loan.book}`}>{loan.book_title}</Link>
                          </td>
                          <td data-label="Status">
                            <div>
                              <StatusBadge value={loan.status} />
                              {loan.early_return_requested_at && (
                                <div className="field-hint">Early return requested</div>
                              )}
                            </div>
                          </td>
                          <td data-label="Due date">
                            {loan.due_date ? formatDueDate(loan.due_date) : "Waiting for issue at desk"}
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
                <h2>Waitlist & donations</h2>
                <Link to="/my-reservations" className="btn btn-secondary btn-sm">
                  Reservations
                </Link>
              </div>
              {waitingHolds.length === 0 && data.recent_donations.length === 0 ? (
                <p className="page-subtitle">
                  No waiting reservations or recent donations.
                </p>
              ) : (
                <div className="detail-list">
                  {waitingHolds.map((res) => (
                    <div key={`wait-${res.id}`} className="detail-row">
                      <span className="detail-key">
                        <Link to={`/catalog/${res.book}`}>{res.book_title}</Link>
                      </span>
                      <span className="detail-value">Queue #{res.queue_position ?? 1}</span>
                    </div>
                  ))}
                  {data.recent_donations.slice(0, 3).map((don) => (
                    <div key={`don-${don.id}`} className="detail-row">
                      <span className="detail-key">Donation: {don.title}</span>
                      <span className="detail-value"><StatusBadge value={don.status} /></span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
