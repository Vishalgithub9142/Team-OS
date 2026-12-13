import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, AlertCircle, Mail } from "lucide-react";

import { workspaceApi } from "../services/workspaceApi";
import "../styles/workspace.css";

export default function AcceptInvitation() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const autoAccept = searchParams.get("auto") === "1";
  const autoAttemptedRef = useRef(false);

  const [status, setStatus] = useState(
    token ? "ready" : "error"
  );

  const [message, setMessage] = useState(
    token ? "" : "Invitation token is missing."
  );

  const handleAccept = useCallback(async () => {
    if (!token) return;

    try {
      setStatus("loading");
      setMessage("");

      const result = await workspaceApi.acceptInvitation(token);

      setStatus("success");
      setMessage(result.message);
    } catch (error) {
      if (error.status === 401) {
        setStatus("login-required");
        setMessage(
          "Log in with the email address that received this invitation, then accept it to join the workspace."
        );
      } else {
        setStatus("error");
        setMessage(error.message);
      }
    }
  }, [token]);

  useEffect(() => {
    if (!autoAccept || !token || autoAttemptedRef.current) return;

    autoAttemptedRef.current = true;
    // The user just returned from login, so finish the invitation without
    // making them click the accept button a second time.
    handleAccept();
  }, [autoAccept, token, handleAccept]);

  return (
    <div className="invitation-page">
      <div className="invitation-card">
        <div className="invitation-logo">T</div>

        {status === "ready" && (
          <>
            <div className="invitation-status-icon">
              <Mail size={30} />
            </div>

            <h1>You're invited!</h1>
            <p>
              Accept this invitation to join your team on TeamOS AI.
            </p>

            <button
              className="primary-button full-width"
              onClick={handleAccept}
            >
              Accept invitation
            </button>
          </>
        )}

        {status === "loading" && (
          <>
            <div className="invitation-status-icon">
              <Mail size={30} />
            </div>
            <h1>Verifying invitation...</h1>
            <p>Please wait.</p>
          </>
        )}

        {status === "success" && (
          <>
            <div className="invitation-status-icon success-icon">
              <CheckCircle2 size={32} />
            </div>

            <h1>Welcome to the team!</h1>
            <p>{message}</p>

            <Link
              className="primary-button invitation-link"
              to="/app/workspaces"
            >
              Open TeamOS AI
            </Link>
          </>
        )}

        {(status === "error" || status === "login-required") && (
          <>
            <div className="invitation-status-icon error-icon">
              <AlertCircle size={32} />
            </div>

            <h1>
              {status === "login-required"
                ? "Login required"
                : "Invitation unavailable"}
            </h1>

            <p>{message}</p>

            {status === "login-required" && (
              <Link
                className="primary-button invitation-link"
                to="/login"
                state={{
                  from: `/accept-invitation?token=${token}&auto=1`,
                }}
              >
                Log in
              </Link>
            )}

            {status === "error" && (
              <Link className="secondary-button" to="/">
                Return home
              </Link>
            )}
          </>
        )}
      </div>
    </div>
  );
}