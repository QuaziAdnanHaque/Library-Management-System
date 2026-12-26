import { apiRequest } from "./client";
import type { BookDonation, CopyCondition, PaginatedResponse } from "./types";

export interface DonationCreatePayload {
  title: string;
  authors_text: string;
  isbn?: string | null;
  category?: number | null;
  publisher?: string;
  publication_year?: number | null;
  condition: CopyCondition;
  donor_notes?: string;
}

export interface DonationReceivePayload {
  barcode?: string;
  isbn?: string | null;
  category?: number | null;
  condition?: CopyCondition | null;
  review_notes?: string;
}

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

export const donationsApi = {
  list(params: { status?: string; ordering?: string; page?: number; page_size?: number } = {}): Promise<PaginatedResponse<BookDonation>> {
    return apiRequest<PaginatedResponse<BookDonation>>(`/donations/${toQueryString(params)}`);
  },

  submit(payload: DonationCreatePayload): Promise<BookDonation> {
    return apiRequest<BookDonation>("/donations/", { method: "POST", body: payload });
  },

  approve(id: number, reviewNotes = ""): Promise<BookDonation> {
    return apiRequest<BookDonation>(`/donations/${id}/approve/`, {
      method: "POST",
      body: { review_notes: reviewNotes },
    });
  },

  reject(id: number, reviewNotes = ""): Promise<BookDonation> {
    return apiRequest<BookDonation>(`/donations/${id}/reject/`, {
      method: "POST",
      body: { review_notes: reviewNotes },
    });
  },

  receive(id: number, payload: DonationReceivePayload): Promise<BookDonation> {
    return apiRequest<BookDonation>(`/donations/${id}/receive/`, {
      method: "POST",
      body: payload,
    });
  },
};
