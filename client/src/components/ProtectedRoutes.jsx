import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";

const API_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/+$/, "");

export default function ProtectedRoute({ children }) {
  const [status, setStatus] = useState("loading");
  const location = useLocation();

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15_000);

    async function verifySession() {
      try {
        const response = await fetch(`${API_URL}/api/auth/me`, {
          method: "GET",
          credentials: "include",
          signal: controller.signal,
        });

        if (!active) return;

        setStatus(response.ok ? "authenticated" : "unauthenticated");
      } catch {
        if (active) setStatus("unauthenticated");
      } finally {
        window.clearTimeout(timer);
      }
    }

    verifySession();

    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, []);

  if (status === "loading") {
    return (
      <div className="auth-loading">
        Checking your session...
      </div>
    );
  }

  if (status === "unauthenticated") {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return children;
}