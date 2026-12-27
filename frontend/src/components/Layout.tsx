import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Drawer } from "./Drawer";

function NavSections({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    onNavigate?.();
    await logout();
    navigate("/login", { replace: true });
  };

  const isStaff = user?.role === "librarian" || user?.role === "admin";
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `sidebar-link${isActive ? " active" : ""}`;

  return (
    <div className="sidebar-content">
      <nav aria-label="Primary" className="sidebar-nav">
        <div className="nav-group">
          <div className="nav-group-label">Library</div>
          <NavLink to="/catalog" className={linkClass} onClick={onNavigate}>
            Catalog
          </NavLink>
        </div>

        {user?.role === "member" && (
          <div className="nav-group">
            <div className="nav-group-label">My account</div>
            <NavLink to="/" end className={linkClass} onClick={onNavigate}>
              Today
            </NavLink>
            <NavLink to="/my-loans" className={linkClass} onClick={onNavigate}>
              My loans
            </NavLink>
            <NavLink to="/my-reservations" className={linkClass} onClick={onNavigate}>
              Reservations
            </NavLink>
            <NavLink to="/my-fines" className={linkClass} onClick={onNavigate}>
              My fines
            </NavLink>
            <NavLink to="/my-donations" className={linkClass} onClick={onNavigate}>
              Donations
            </NavLink>
          </div>
        )}

        {isStaff && (
          <div className="nav-group">
            <div className="nav-group-label">Front desk</div>
            <NavLink to="/" end className={linkClass} onClick={onNavigate}>
              Today
            </NavLink>
            <NavLink to="/librarian/circulation" className={linkClass} onClick={onNavigate}>
              Circulation
            </NavLink>
            <NavLink to="/librarian/reservations" className={linkClass} onClick={onNavigate}>
              Holds queue
            </NavLink>
            <NavLink to="/librarian/donations" className={linkClass} onClick={onNavigate}>
              Donations
            </NavLink>
            <NavLink to="/librarian/fines" className={linkClass} onClick={onNavigate}>
              Fines
            </NavLink>
            <NavLink to="/librarian/catalog" className={linkClass} onClick={onNavigate}>
              Manage catalog
            </NavLink>
            {user?.role === "admin" && (
              <>
                <NavLink to="/librarian-requests" className={linkClass} onClick={onNavigate}>
                  Librarian requests
                </NavLink>
                <a
                  href="/admin/"
                  className="sidebar-link"
                  target="_blank"
                  rel="noreferrer"
                  onClick={onNavigate}
                >
                  Django Admin
                </a>
              </>
            )}
          </div>
        )}
      </nav>

      {user ? (
        <div className="sidebar-footer">
          <div className="sidebar-user">
            <span className="user-name">{user.full_name}</span>
            <span className="user-role">{user.role === "admin" ? "Admin" : user.role === "librarian" ? "Librarian" : "Member"}</span>
          </div>
          <button type="button" className="btn btn-secondary btn-full" onClick={handleLogout}>
            Sign out
          </button>
        </div>
      ) : (
        <div className="sidebar-footer">
          <NavLink to="/login" className="btn btn-primary btn-full" onClick={onNavigate}>
            Sign in
          </NavLink>
          <NavLink to="/register" className="btn btn-secondary btn-full" onClick={onNavigate}>
            Create account
          </NavLink>
        </div>
      )}
    </div>
  );
}

export function Layout() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Sidebar navigation">
        <div className="sidebar-brand-wrap">
          <NavLink to="/" className="brand">
            <span className="brand-mark" aria-hidden="true">A</span>
            <span>Athenaeum</span>
          </NavLink>
        </div>
        <NavSections />
      </aside>

      <header className="mobile-topbar">
        <NavLink to="/" className="brand">
          <span className="brand-mark" aria-hidden="true">A</span>
          <span>Athenaeum</span>
        </NavLink>
        <button
          type="button"
          className="btn btn-secondary btn-sm mobile-menu-btn"
          aria-expanded={menuOpen}
          aria-label="Open menu"
          onClick={() => setMenuOpen(true)}
        >
          Menu
        </button>
      </header>

      <Drawer
        open={menuOpen}
        side="left"
        title="Athenaeum"
        onClose={() => setMenuOpen(false)}
      >
        <NavSections onNavigate={() => setMenuOpen(false)} />
      </Drawer>

      <div className="workspace">
        <main className="main-content" id="main-content">
          <Outlet />
        </main>
        <footer className="footer">
          <div className="footer-inner">
            <span>Athenaeum Library Management System</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
