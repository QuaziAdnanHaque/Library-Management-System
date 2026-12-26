import { apiRequest } from "./client";
import type { LibrarianDashboard, MemberDashboard } from "./types";

export const dashboardApi = {
  member(): Promise<MemberDashboard> {
    return apiRequest<MemberDashboard>("/dashboard/member/");
  },

  librarian(): Promise<LibrarianDashboard> {
    return apiRequest<LibrarianDashboard>("/dashboard/librarian/");
  },
};
