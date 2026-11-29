import { useState } from "react";
import type { useNavigate } from "@tanstack/react-router";
import type { useTurnstileCaptcha } from "@/client/features/auth/TurnstileWidget";
import { authClient } from "@/lib/auth-client";
import { getVerifyEmailSearch } from "@/lib/auth-redirect";

type SubmitSignUpInput = {
  email: string;
  password: string;
  name: string;
  postSignupRedirect: string;
  isTurnstileEnabled: boolean;
  captcha: ReturnType<typeof useTurnstileCaptcha>;
  navigate: ReturnType<typeof useNavigate>;
};

/** Email sign up. Resolves to an error message, or null once on its way to verify-email. */
export async function submitEmailSignUp({
  email,
  password,
  name,
  postSignupRedirect,
  isTurnstileEnabled,
  captcha,
  navigate,
}: SubmitSignUpInput): Promise<string | null> {
  const captchaToken = captcha.tokenRef.current;
  if (isTurnstileEnabled && !captchaToken) {
    return "Please complete the captcha to continue.";
  }
  try {
    const resolvedName = name.trim() || email.split("@")[0] || "Conqueror User";
    const verificationCallbackURL = new URL(
      "/verify-email",
      window.location.origin,
    );
    const verificationSearch = getVerifyEmailSearch(
      undefined,
      postSignupRedirect,
    );
    if (verificationSearch.redirect) {
      verificationCallbackURL.searchParams.set(
        "redirect",
        verificationSearch.redirect,
      );
    }
    const result = await authClient.signUp.email({
      name: resolvedName,
      email,
      password,
      callbackURL: verificationCallbackURL.toString(),
      ...(isTurnstileEnabled && captchaToken
        ? { fetchOptions: { headers: { "x-captcha-response": captchaToken } } }
        : {}),
    });
    if (result.error) {
      // Turnstile tokens are single-use; re-challenge so a retry can succeed.
      if (isTurnstileEnabled) captcha.reset();
      return result.error.message || "Unable to create account.";
    }
    void navigate({
      to: "/verify-email",
      search: getVerifyEmailSearch(email, postSignupRedirect),
      replace: true,
    });
    return null;
  } catch {
    if (isTurnstileEnabled) captcha.reset();
    return "Unable to create account right now. Please try again.";
  }
}

// Google sign-up: kicks off the social OAuth redirect and surfaces its error.
export function useGoogleSignUp({
  redirectTo,
  postSignupRedirect,
}: {
  redirectTo: string;
  postSignupRedirect: string;
}) {
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setError(null);
    setIsStarting(true);

    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: redirectTo,
        newUserCallbackURL: postSignupRedirect,
        requestSignUp: true,
      });

      if (result.error) {
        setError(
          result.error.message || "Google sign up is not available right now.",
        );
        setIsStarting(false);
      }
    } catch {
      setError("Google sign up is not available right now.");
      setIsStarting(false);
    }
  };

  return {
    isStarting,
    error,
    start,
    clearError: () => setError(null),
  };
}
