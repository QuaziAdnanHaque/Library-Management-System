import { apiRequest } from "./client";
import type {
  BorrowingStatus,
  CopyCondition,
  Fine,
  Loan,
  PaginatedResponse,
} from "./types";

function toQueryString(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export const circulationApi = {
  listLoans(params: { status?: string; overdue?: string; early_return_requested?: string; book?: number; search?: string; ordering?: string; page?: number; page_size?: number } = {}): Promise<PaginatedResponse<Loan>> {
    return apiRequest<PaginatedResponse<Loan>>(`/loans/${toQueryString(params)}`);
  },

  myBorrowingStatus(): Promise<BorrowingStatus> {
    return apiRequest<BorrowingStatus>("/loans/my-status/");
  },

  requestLoan(bookId: number): Promise<Loan> {
    return apiRequest<Loan>("/loans/", { method: "POST", body: { book_id: bookId } });
  },

  issueLoan(loanId: number, payload: { copy_id?: number; barcode?: string }): Promise<Loan> {
    return apiRequest<Loan>(`/loans/${loanId}/issue/`, { method: "POST", body: payload });
  },

  rejectLoan(loanId: number, reason: string): Promise<Loan> {
    return apiRequest<Loan>(`/loans/${loanId}/reject/`, { method: "POST", body: { reason } });
  },

  cancelLoan(loanId: number): Promise<Loan> {
    return apiRequest<Loan>(`/loans/${loanId}/cancel/`, { method: "POST" });
  },

  renewLoan(loanId: number): Promise<Loan> {
    return apiRequest<Loan>(`/loans/${loanId}/renew/`, { method: "POST" });
  },

  requestEarlyReturn(loanId: number, note = ""): Promise<Loan> {
    return apiRequest<Loan>(`/loans/${loanId}/request-early-return/`, { method: "POST", body: { note } });
  },

  cancelEarlyReturn(loanId: number): Promise<Loan> {
    return apiRequest<Loan>(`/loans/${loanId}/cancel-early-return/`, { method: "POST" });
  },

  returnLoan(loanId: number, payload: { condition: CopyCondition; mark_lost?: boolean; notes?: string }): Promise<{ loan: Loan; fine: Fine | null }> {
    return apiRequest<{ loan: Loan; fine: Fine | null }>(`/loans/${loanId}/return/`, { method: "POST", body: payload });
  },

  listFines(params: { status?: string; ordering?: string; page?: number; page_size?: number } = {}): Promise<PaginatedResponse<Fine>> {
    return apiRequest<PaginatedResponse<Fine>>(`/fines/${toQueryString(params)}`);
  },

  payFine(fineId: number, notes = ""): Promise<Fine> {
    return apiRequest<Fine>(`/fines/${fineId}/pay/`, { method: "POST", body: { notes } });
  },

  waiveFine(fineId: number, notes = ""): Promise<Fine> {
    return apiRequest<Fine>(`/fines/${fineId}/waive/`, { method: "POST", body: { notes } });
  },
};
