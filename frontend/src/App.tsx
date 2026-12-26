import { Navigate, Route, Routes } from "react-router-dom";
import { ProtectedRoute } from "./auth/ProtectedRoute";
import { Layout } from "./components/Layout";
import { BookDetailPage } from "./pages/BookDetailPage";
import { CatalogPage } from "./pages/CatalogPage";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { LibrarianApplicationsPage } from "./pages/admin/LibrarianApplicationsPage";
import { CirculationPage } from "./pages/librarian/CirculationPage";
import { DonationsReviewPage } from "./pages/librarian/DonationsReviewPage";
import { FinesPage } from "./pages/librarian/FinesPage";
import { ManageCatalogPage } from "./pages/librarian/ManageCatalogPage";
import { ReservationsQueuePage } from "./pages/librarian/ReservationsQueuePage";
import { MyDonationsPage } from "./pages/member/MyDonationsPage";
import { MyFinesPage } from "./pages/member/MyFinesPage";
import { MyLoansPage } from "./pages/member/MyLoansPage";
import { MyReservationsPage } from "./pages/member/MyReservationsPage";

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/catalog" element={<CatalogPage />} />
          <Route path="/catalog/:id" element={<BookDetailPage />} />

          <Route element={<ProtectedRoute allowedRoles={["member"]} />}>
            <Route path="/my-loans" element={<MyLoansPage />} />
            <Route path="/my-fines" element={<MyFinesPage />} />
            <Route path="/my-reservations" element={<MyReservationsPage />} />
            <Route path="/my-donations" element={<MyDonationsPage />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={["librarian", "admin"]} />}>
            <Route path="/librarian/catalog" element={<ManageCatalogPage />} />
            <Route path="/librarian/circulation" element={<CirculationPage />} />
            <Route path="/librarian/reservations" element={<ReservationsQueuePage />} />
            <Route path="/librarian/donations" element={<DonationsReviewPage />} />
            <Route path="/librarian/fines" element={<FinesPage />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={["admin"]} />}>
            <Route path="/librarian-requests" element={<LibrarianApplicationsPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
