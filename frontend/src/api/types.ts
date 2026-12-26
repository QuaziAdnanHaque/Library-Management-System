export type UserRole = "member" | "librarian" | "admin";

export type LibrarianApplicationStatus = "pending" | "approved" | "rejected";

export interface LibrarianApplication {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  phone: string;
  reason: string;
  status: LibrarianApplicationStatus;
  review_notes: string;
  reviewed_by: number | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  created_user: number | null;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  role: UserRole;
  membership_number: string | null;
  phone: string;
  date_joined: string;
}

export interface AuthTokensResponse {
  access: string;
  refresh: string;
  user: User;
}

export interface RefreshResponse {
  access: string;
  refresh: string;
}

export interface PublicLibrarySettings {
  loan_days: number;
  max_active_loans: number;
  max_renewals: number;
  fine_per_day: string;
  fine_block_limit: string;
  reservation_hold_hours: number;
  currency: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details: Record<string, string[] | string>;
  };
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export type CopyCondition = "new" | "good" | "fair" | "poor" | "damaged";
export type CopyStatus = "available" | "on_hold" | "borrowed" | "lost" | "damaged";
export type AcquisitionSource = "purchase" | "donation";

export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string;
}

export interface Author {
  id: number;
  name: string;
  bio: string;
}

export interface Book {
  id: number;
  title: string;
  isbn: string | null;
  category: Category;
  authors: Author[];
  publisher: string;
  publication_year: number | null;
  description: string;
  total_copies: number;
  available_copies: number;
  on_hold_copies: number;
  borrowed_copies: number;
  waiting_count: number;
  is_available: boolean;
  created_at: string;
  updated_at: string;
}

export interface BookCopy {
  id: number;
  book: number;
  book_title: string;
  barcode: string;
  condition: CopyCondition;
  status: CopyStatus;
  acquisition_source: AcquisitionSource;
  notes: string;
  created_at: string;
  updated_at: string;
}

export type LoanStatus = "requested" | "active" | "returned" | "rejected" | "cancelled";
export type FineStatus = "unpaid" | "paid" | "waived";

export interface LoanFineSummary {
  id: number;
  amount: string;
  days_overdue: number;
  status: FineStatus;
}

export interface Loan {
  id: number;
  book: number;
  book_title: string;
  book_isbn: string | null;
  book_authors: string[];
  copy: number | null;
  copy_barcode: string | null;
  member: number;
  member_name: string;
  member_email: string;
  status: LoanStatus;
  requested_at: string;
  issued_by: number | null;
  issued_by_name: string | null;
  issued_at: string | null;
  due_date: string | null;
  renewal_count: number;
  renewed_at: string | null;
  returned_at: string | null;
  received_by: number | null;
  received_by_name: string | null;
  return_condition: string;
  early_return_requested_at: string | null;
  early_return_note: string;
  notes: string;
  rejection_reason: string;
  is_overdue: boolean;
  days_overdue: number;
  fine: LoanFineSummary | null;
}

export interface Fine {
  id: number;
  loan: number;
  book_title: string;
  copy_barcode: string | null;
  member: number;
  member_name: string;
  member_email: string;
  reason: string;
  days_overdue: number;
  rate_per_day: string;
  amount: string;
  status: FineStatus;
  resolved_by: number | null;
  resolved_by_name: string | null;
  resolved_at: string | null;
  notes: string;
  created_at: string;
}

export interface BorrowingStatus {
  active_loans_count: number;
  requested_loans_count: number;
  max_active_loans: number;
  overdue_loans_count: number;
  unpaid_fines_total: string;
  fine_block_limit: string;
  is_blocked_overdue: boolean;
  is_blocked_fines: boolean;
  is_limit_reached: boolean;
  can_request_more: boolean;
}

export type ReservationStatus = "waiting" | "ready" | "fulfilled" | "expired" | "cancelled";

export interface Reservation {
  id: number;
  book: number;
  book_title: string;
  book_isbn: string | null;
  copy: number | null;
  copy_barcode: string | null;
  member: number;
  member_name: string;
  member_email: string;
  status: ReservationStatus;
  queue_position: number | null;
  created_at: string;
  ready_at: string | null;
  hold_expires_at: string | null;
  fulfilled_at: string | null;
  cancelled_at: string | null;
}

export type DonationStatus = "pending" | "approved" | "rejected" | "received";

export interface BookDonation {
  id: number;
  donor: number;
  donor_name: string;
  donor_email: string;
  title: string;
  authors_text: string;
  isbn: string | null;
  category: number | null;
  category_name: string | null;
  publisher: string;
  publication_year: number | null;
  condition: CopyCondition;
  donor_notes: string;
  status: DonationStatus;
  review_notes: string;
  reviewed_by: number | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  received_by: number | null;
  received_by_name: string | null;
  received_at: string | null;
  resolved_book: number | null;
  created_copy: number | null;
  created_copy_barcode: string | null;
  created_at: string;
  updated_at: string;
}

export interface MemberDashboard {
  borrowing_status: BorrowingStatus;
  active_loans: Loan[];
  reservations: Reservation[];
  unpaid_fines: Fine[];
  donations_summary: Record<DonationStatus, number>;
  recent_donations: BookDonation[];
}

export interface LibrarianDashboard {
  counts: {
    pending_loan_requests: number;
    active_loans: number;
    overdue_loans: number;
    early_return_requests: number;
    pending_donations: number;
    approved_donations: number;
    ready_holds: number;
    waiting_reservations: number;
    unpaid_fines_count: number;
    unpaid_fines_total: string;
    available_copies: number;
    on_hold_copies: number;
    damaged_or_lost_copies: number;
  };
  pending_loan_requests: Loan[];
  overdue_loans: Loan[];
  pending_donations: BookDonation[];
  approved_donations: BookDonation[];
  expiring_holds: Reservation[];
}
