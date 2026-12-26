import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { authApi } from "../api/auth";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { StatusNotice } from "../components/PageState";

type AccountType = "member" | "librarian";

export function RegisterPage() {
  const { user, isLoading, register } = useAuth();
  const navigate = useNavigate();

  const [accountType, setAccountType] = useState<AccountType>("member");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [reason, setReason] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);

  if (isLoading) {
    return <div className="loading-screen">Checking session…</div>;
  }

  if (user) {
    return <Navigate to="/" replace />;
  }

  const switchTab = (next: AccountType) => {
    setAccountType(next);
    setError(null);
    setFieldErrors({});
    setSubmittedEmail(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    setSubmitting(true);

    try {
      if (accountType === "member") {
        await register({
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
        });
        navigate("/", { replace: true });
      } else {
        const application = await authApi.applyLibrarian({
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
          reason: reason.trim(),
        });
        setSubmittedEmail(application.email);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        const mapped: Record<string, string> = {};
        for (const [key, value] of Object.entries(err.details)) {
          mapped[key] = Array.isArray(value) ? value.join(" ") : String(value);
        }
        setFieldErrors(mapped);
      } else {
        setError(
          accountType === "member"
            ? "Unable to create account right now. Please try again."
            : "Unable to submit application right now. Please try again.",
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-header">
          <div className="auth-brand">
            <span className="brand-mark" aria-hidden="true">A</span>
            <span>Athenaeum Library</span>
          </div>
          <h1>{accountType === "member" ? "Create member account" : "Apply as a librarian"}</h1>
          <p className="auth-subtitle">
            {accountType === "member"
              ? "Self-registration creates a library member account with borrowing access."
              : "Librarian applications require admin approval before you can sign in."}
          </p>
        </div>

        <div className="tabs" role="tablist" aria-label="Account type">
          <button
            type="button"
            role="tab"
            aria-selected={accountType === "member"}
            className={`tab-btn${accountType === "member" ? " active" : ""}`}
            onClick={() => switchTab("member")}
          >
            Member
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={accountType === "librarian"}
            className={`tab-btn${accountType === "librarian" ? " active" : ""}`}
            onClick={() => switchTab("librarian")}
          >
            Librarian
          </button>
        </div>

        {submittedEmail ? (
          <div className="form-grid">
            <StatusNotice
              type="success"
              text={`Application submitted for ${submittedEmail}. An admin must approve your request before you can sign in.`}
            />
            <Link to="/login" className="btn btn-primary btn-full">
              Back to sign in
            </Link>
          </div>
        ) : (
          <>
            {error && <StatusNotice type="error" text={error} />}

            <form onSubmit={handleSubmit} className="form-grid" noValidate>
              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="reg-first-name">First name</label>
                  <input
                    id="reg-first-name"
                    name="first_name"
                    type="text"
                    className={`input${fieldErrors.first_name ? " input-error" : ""}`}
                    autoComplete="given-name"
                    aria-invalid={Boolean(fieldErrors.first_name)}
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                  />
                  {fieldErrors.first_name && (
                    <span className="field-error" role="alert">{fieldErrors.first_name}</span>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="reg-last-name">Last name</label>
                  <input
                    id="reg-last-name"
                    name="last_name"
                    type="text"
                    className={`input${fieldErrors.last_name ? " input-error" : ""}`}
                    autoComplete="family-name"
                    aria-invalid={Boolean(fieldErrors.last_name)}
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                  />
                  {fieldErrors.last_name && (
                    <span className="field-error" role="alert">{fieldErrors.last_name}</span>
                  )}
                </div>
              </div>

              <div className="field">
                <label htmlFor="reg-email">Email address</label>
                <input
                  id="reg-email"
                  name="email"
                  type="email"
                  className={`input${fieldErrors.email ? " input-error" : ""}`}
                  autoComplete="email"
                  aria-invalid={Boolean(fieldErrors.email)}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                {fieldErrors.email && (
                  <span className="field-error" role="alert">{fieldErrors.email}</span>
                )}
              </div>

              <div className="field">
                <label htmlFor="reg-phone">Phone (optional)</label>
                <input
                  id="reg-phone"
                  name="phone"
                  type="tel"
                  className={`input${fieldErrors.phone ? " input-error" : ""}`}
                  autoComplete="tel"
                  aria-invalid={Boolean(fieldErrors.phone)}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
                {fieldErrors.phone && (
                  <span className="field-error" role="alert">{fieldErrors.phone}</span>
                )}
              </div>

              {accountType === "librarian" && (
                <div className="field">
                  <label htmlFor="reg-reason">Staff note or reason (optional)</label>
                  <textarea
                    id="reg-reason"
                    name="reason"
                    rows={3}
                    className={`textarea${fieldErrors.reason ? " input-error" : ""}`}
                    aria-invalid={Boolean(fieldErrors.reason)}
                    placeholder="Briefly describe your branch, role, or library experience."
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                  {fieldErrors.reason && (
                    <span className="field-error" role="alert">{fieldErrors.reason}</span>
                  )}
                </div>
              )}

              <div className="field">
                <label htmlFor="reg-password">Password</label>
                <div className="password-wrap">
                  <input
                    id="reg-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    className={`input${fieldErrors.password ? " input-error" : ""}`}
                    autoComplete="new-password"
                    minLength={8}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby="reg-password-rules"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary password-toggle"
                    aria-pressed={showPassword}
                    aria-controls="reg-password"
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                <ul id="reg-password-rules" className="password-rules">
                  <li>At least 8 characters</li>
                  <li>Not too similar to your name or email</li>
                  <li>Not a commonly used or entirely numeric password</li>
                </ul>
                {fieldErrors.password && (
                  <span className="field-error" role="alert">{fieldErrors.password}</span>
                )}
              </div>

              <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
                {submitting
                  ? accountType === "member"
                    ? "Creating account…"
                    : "Submitting application…"
                  : accountType === "member"
                    ? "Create account"
                    : "Submit librarian application"}
              </button>
            </form>
          </>
        )}

        <div className="auth-footer">
          Already registered? <Link to="/login">Sign in</Link>
        </div>
      </div>
    </div>
  );
}
