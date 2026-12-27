import { useAuth } from "../auth/AuthContext";
import { CatalogPage } from "./CatalogPage";
import { LibrarianDashboardPage } from "./librarian/LibrarianDashboardPage";
import { MemberDashboardPage } from "./member/MemberDashboardPage";

export function HomePage() {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return <div className="loading-screen">Loading catalog…</div>;
  }
  if (!user) {
    return <CatalogPage />;
  }
  if (user.role === "librarian" || user.role === "admin") {
    return <LibrarianDashboardPage />;
  }
  return <MemberDashboardPage />;
}
