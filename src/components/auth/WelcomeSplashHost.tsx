import { lazy, Suspense, useEffect } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import {
  clearSplash,
  loadSignOutSplash,
  loadWelcomeSplash,
  useSplashRequest,
} from "./welcomeSplashStore";

// Not in the main bundle; preloaded where they will be needed.
const LoginWelcomeSplash = lazy(loadWelcomeSplash);
const SignOutSplash = lazy(loadSignOutSplash);

/** Mount once inside the router; plays the sign-in / sign-out splashes. */
export default function WelcomeSplashHost() {
  const request = useSplashRequest();
  const navigate = useNavigate();
  const onSignInPage = useLocation().pathname.startsWith("/auth");

  // Once signed in, fetch the sign-out animation so it can start instantly.
  useEffect(() => {
    if (!onSignInPage) void loadSignOutSplash();
  }, [onSignInPage]);

  if (!request) return null;

  const go = () => navigate(request.to, { replace: true });

  // Rendered outside #root so it sits above the whole app.
  return createPortal(
    <Suspense fallback={null}>
      {request.kind === "login" ? (
        <LoginWelcomeSplash key={request.id} onNavigate={go} onDone={clearSplash} />
      ) : (
        <SignOutSplash
          key={request.id}
          to={request.to}
          endSession={request.endSession}
          clearSession={request.clearSession}
          onNavigate={go}
          onDone={clearSplash}
        />
      )}
    </Suspense>,
    document.body,
  );
}
