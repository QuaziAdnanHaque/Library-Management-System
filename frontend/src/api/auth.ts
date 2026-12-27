import { apiRequest } from "./client";
import type {
  AuthTokensResponse,
  LibrarianApplication,
  LibrarianApplicationStatus,
  PaginatedResponse,
  PublicLibrarySettings,
  User,
} from "./types";

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  phone?: string;
}

export interface LibrarianApplicationPayload extends RegisterPayload {
  reason?: string;
}

export const authApi = {
  login(payload: LoginPayload): Promise<AuthTokensResponse> {
    return apiRequest<AuthTokensResponse>("/auth/login/", {
      method: "POST",
      body: payload,
      skipAuth: true,
    });
  },

  register(payload: RegisterPayload): Promise<AuthTokensResponse> {
    return apiRequest<AuthTokensResponse>("/auth/register/", {
      method: "POST",
      body: payload,
      skipAuth: true,
    });
  },

  registerLibrarian(payload: RegisterPayload): Promise<AuthTokensResponse> {
    return apiRequest<AuthTokensResponse>("/auth/register-librarian/", {
      method: "POST",
      body: payload,
      skipAuth: true,
    });
  },

  applyLibrarian(payload: LibrarianApplicationPayload): Promise<LibrarianApplication> {
    return apiRequest<LibrarianApplication>("/auth/librarian-applications/", {
      method: "POST",
      body: payload,
      skipAuth: true,
    });
  },

  listLibrarianApplications(params: {
    status?: LibrarianApplicationStatus;
    page?: number;
  } = {}): Promise<PaginatedResponse<LibrarianApplication>> {
    const query = new URLSearchParams();
    if (params.status) query.set("status", params.status);
    if (params.page) query.set("page", String(params.page));
    const qs = query.toString();
    return apiRequest<PaginatedResponse<LibrarianApplication>>(
      `/auth/librarian-applications/${qs ? `?${qs}` : ""}`,
    );
  },

  approveLibrarianApplication(id: number, review_notes = ""): Promise<LibrarianApplication> {
    return apiRequest<LibrarianApplication>(`/auth/librarian-applications/${id}/approve/`, {
      method: "POST",
      body: { review_notes },
    });
  },

  rejectLibrarianApplication(id: number, review_notes = ""): Promise<LibrarianApplication> {
    return apiRequest<LibrarianApplication>(`/auth/librarian-applications/${id}/reject/`, {
      method: "POST",
      body: { review_notes },
    });
  },

  logout(refresh: string): Promise<{ detail: string }> {
    return apiRequest<{ detail: string }>("/auth/logout/", {
      method: "POST",
      body: { refresh },
      skipAuth: true,
    });
  },

  me(): Promise<User> {
    return apiRequest<User>("/auth/me/");
  },

  publicSettings(): Promise<PublicLibrarySettings> {
    return apiRequest<PublicLibrarySettings>("/settings/public/");
  },
};
