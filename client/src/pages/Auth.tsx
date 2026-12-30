import { useState, type FormEvent } from "react";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { Brand } from "../components/Brand";
import { api } from "../api/http";
import type { User } from "../types";

export function Auth({
  signup,
  onSuccess,
  onSwitch,
  onHome,
}: {
  signup: boolean;
  onSuccess: (user: User) => void;
  onSwitch: () => void;
  onHome: () => void;
}) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const title = signup ? "Create your account" : "Sign in to Tracelyt";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name") ?? "").trim();
    const email = String(fields.get("email")).trim().toLowerCase();
    const password = String(fields.get("password"));
    const confirmPassword = String(fields.get("confirmPassword") ?? "");
    if (signup && !name) return setError("Enter your name.");
    const length = [...password].length;
    if (signup && length < 8) return setError("Use at least 8 characters.");
    if (length > 1024) return setError("Use at most 1,024 characters.");
    if (signup && password !== confirmPassword)
      return setError("Passwords must match.");
    setError("");
    setBusy(true);
    try {
      const user = await api<User>(
        signup ? "/auth/signup" : "/auth/login",
        "POST",
        signup
          ? { name, email, password, confirmPassword }
          : { email, password },
      );
      onSuccess(user);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to sign in. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-page">
      <div className="auth-shell">
        <button className="auth-home" onClick={onHome} disabled={busy}>
          <ArrowLeft size={15} /> Product home
        </button>
        <form
          onSubmit={submit}
          className="auth-card"
          aria-labelledby="auth-title"
        >
          <Brand />
          <h1 id="auth-title">{title}</h1>
          {signup && (
            <label>
              Name
              <input name="name" autoComplete="name" required maxLength={100} />
            </label>
          )}
          <label>
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
            />
          </label>
          <label>
            Password
            <span className="auth-password">
              <input
                name="password"
                autoComplete={signup ? "new-password" : "current-password"}
                type={visible ? "text" : "password"}
                minLength={signup ? 8 : 1}
                aria-describedby={signup ? "password-hint" : undefined}
                required
              />
              <button
                type="button"
                aria-label={visible ? "Hide password" : "Show password"}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </label>
          {signup && (
            <>
              <small id="password-hint">
                Use 8 to 1,024 characters. Avoid common or compromised
                passwords.
              </small>
              <label>
                Confirm password
                <input
                  name="confirmPassword"
                  type={visible ? "text" : "password"}
                  autoComplete="new-password"
                  required
                />
              </label>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="primary" disabled={busy}>
            {busy
              ? signup
                ? "Creating account…"
                : "Signing in…"
              : signup
                ? "Sign up"
                : "Log in"}
          </button>
          <div className="auth-switch">
            {signup ? "Already have an account?" : "New to Tracelyt?"}
            <button type="button" onClick={onSwitch} disabled={busy}>
              {signup ? "Log in" : "Sign up"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
