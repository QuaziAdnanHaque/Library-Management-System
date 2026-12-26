import { useAuth } from "../auth/AuthContext";
import { LibrarianDashboardPage } from "./librarian/LibrarianDashboardPage";
import { MemberDashboardPage } from "./member/MemberDashboardPage";

export function HomePage() {
  const { user } = useAuth();
  if (!user) return null;
  if (user.role === "librarian" || user.role === "admin") {
    return <LibrarianDashboardPage />;
  }
  return <MemberDashboardPage />;
}
