import { apiRequest } from "./client";
import type { AuthTokensResponse, PublicLibrarySettings, User } from "./types";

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
