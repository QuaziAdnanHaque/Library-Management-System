import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/" className="brand">
            <span className="brand-mark" aria-hidden="true">A</span>
            <span>Athenaeum</span>
          </NavLink>

          <nav className="nav-links" aria-label="Primary">
            <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
              Overview
            </NavLink>
            <NavLink to="/catalog" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
              Catalog
            </NavLink>
            {user?.role === "member" && (
              <>
                <NavLink to="/my-loans" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
                  My Loans
                </NavLink>
                <NavLink to="/my-fines" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
                  My Fines
                </NavLink>
                <NavLink to="/my-reservations" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
                  Reservations
                </NavLink>
                <NavLink to="/my-donations" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
                  Donations
                </NavLink>
              </>
            )}
            {(user?.role === "librarian" || user?.role === "admin") && (
              <>
                <NavLink to="/librarian/catalog" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
                  Manage Catalog
                </NavLink>
                <NavLink to="/librarian/circulation" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
                  Circulation
                </NavLink>
                <NavLink to="/librarian/reservations" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
                  Holds Queue
                </NavLink>
                <NavLink to="/librarian/donations" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
                  Donations
                </NavLink>
                <NavLink to="/librarian/fines" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
                  Fines
                </NavLink>
              </>
            )}
            {user?.role === "admin" && (
              <a href="/admin/" className="nav-link" target="_blank" rel="noreferrer">
                Django Admin
              </a>
            )}
          </nav>

          {user && (
            <div className="user-menu">
              <div className="user-meta">
                <span className="user-name">{user.full_name}</span>
                <span className={`badge badge-${user.role}`}>{user.role}</span>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
                Sign out
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="main-content">
        <Outlet />
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <span>Athenaeum Library Management System</span>
          <span>Same-origin JWT API · v1</span>
        </div>
      </footer>
    </div>
  );
}
