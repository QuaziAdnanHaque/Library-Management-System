import { apiRequest } from "./client";
import type { PaginatedResponse, Reservation } from "./types";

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

export const reservationsApi = {
  list(params: { status?: string; book?: number; ordering?: string; page?: number; page_size?: number } = {}): Promise<PaginatedResponse<Reservation>> {
    return apiRequest<PaginatedResponse<Reservation>>(`/reservations/${toQueryString(params)}`);
  },

  create(bookId: number): Promise<Reservation> {
    return apiRequest<Reservation>("/reservations/", { method: "POST", body: { book_id: bookId } });
  },

  cancel(id: number): Promise<Reservation> {
    return apiRequest<Reservation>(`/reservations/${id}/cancel/`, { method: "POST" });
  },
};
