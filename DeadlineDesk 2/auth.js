"use strict";

/*
 * DeadlineDesk OS — Supabase Auth + Google sign-in.
 * Google OAuth is handled by Supabase, not by this app. No Google password
 * is collected by DeadlineDesk.
 *
 * This is authentication ONLY. Assignment records remain in localStorage,
 * attached PDFs in IndexedDB, and both remain accessible in guest mode.
 * No account-specific cloud synchronization or access control is implied.
 */
(() => {
  const byId = id => document.getElementById(id);
  const authButton = byId("ddAuthButton");
  const dialog = byId("ddAuthDialog");
  const googleButton = byId("ddGoogleLogin");
  const signOutButton = byId("ddGoogleLogout");
  const guestButton = byId("ddGuestContinue");
  const closeButton = byId("ddAuthClose");
  const status = byId("ddAuthStatus");
  const accountCard = byId("ddAccountCard");
  const accountName = byId("ddAccountName");
  const accountEmail = byId("ddAccountEmail");
  const avatar = byId("ddAccountAvatar");
  const setup = byId("ddSupabaseSetup");
  const nameForm = byId("ddDisplayNameForm");
  const nameInput = byId("ddDisplayNameInput");
  const nameReset = byId("ddDisplayNameReset");
  const nameStatus = byId("ddDisplayNameStatus");
  const retryButton = byId("ddAuthRetry");
  const googleLabel = byId("ddGoogleLabel");
  if (![authButton,dialog,googleButton,signOutButton,guestButton,closeButton,status,accountCard,accountName,accountEmail,avatar,setup,nameForm,nameInput,nameReset,nameStatus].every(Boolean)) return;

  function setGoogleText(text) {
    if (googleLabel) googleLabel.textContent = text;
    else googleButton.textContent = text;
  }

  function markAuthDismissed() {
    try {
      if (typeof sessionStorage !== "undefined") sessionStorage.setItem("deadlinedesk-auth-dismissed", "1");
    } catch {}
  }

  function shouldAutoOpenAuth() {
    try {
      if (typeof sessionStorage !== "undefined" && sessionStorage.getItem("deadlinedesk-auth-dismissed") === "1") return false;
      const hash = String(window.location?.hash || "");
      const search = String(window.location?.search || "");
      if (/access_token=|code=|error=/.test(hash + search)) return false;
      return typeof dialog.showModal === "function" && !dialog.open;
    } catch { return false; }
  }

  let supabase = null;
  let configured = false;
  let busy = false;
  let initializationError = "";
  let signedUser = null;
  const DISPLAY_KEY = "deadlinedesk-display-name-v1:";

  function originalName(user) {
    const metadata = user?.user_metadata || {};
    return String(metadata.full_name || metadata.name || user?.email?.split("@")[0] || "Google user").trim().slice(0,100);
  }

  function savedDisplayName(user) {
    if (!user?.id) return "";
    try {
      const name = localStorage.getItem(DISPLAY_KEY + user.id);
      return name && name.length >= 2 && name.length <= 40 ? name : "";
    } catch { return ""; }
  }

  function updateNameDisplay(user) {
    const display = savedDisplayName(user) || originalName(user);
    accountName.textContent = display;
    avatar.textContent = display.slice(0,1).toUpperCase() || "G";
    authButton.textContent = "◉ " + display.split(/\s+/)[0].slice(0,15);
    authButton.title = "Display name: " + display + " · Google account: " + String(user.email || "");
    authButton.setAttribute("aria-label", "Account settings for " + display);
    return display;
  }

  function showStatus(message, error = false) {
    status.textContent = message || "";
    status.classList.toggle("is-error", Boolean(error));
  }

  function busyState(value) {
    busy = Boolean(value);
    googleButton.disabled = busy || !supabase || !configured;
    googleButton.classList?.toggle("is-loading", busy);
    signOutButton.disabled = busy || !supabase;
  }

  function identity(user) {
    signedUser = user || null;
    const signedIn = Boolean(user);
    accountCard.hidden = !signedIn;
    nameForm.hidden = !signedIn;
    nameStatus.textContent = "";
    googleButton.hidden = signedIn;
    signOutButton.hidden = !signedIn;
    if (retryButton) retryButton.hidden = true;

    let currentDisplayName = "";
    if (signedIn) {
      currentDisplayName = updateNameDisplay(user);
      accountEmail.textContent = String(user.email || "");
      nameInput.value = savedDisplayName(user) || originalName(user);
      guestButton.textContent = "Back to DeadlineDesk";
      showStatus("Signed in with Google. Your assignments and PDFs stay saved on this device.");
    } else {
      accountName.textContent = "";
      accountEmail.textContent = "";
      nameInput.value = "";
      avatar.textContent = "G";
      authButton.textContent = "Sign in";
      authButton.title = "Sign in with Google";
      authButton.setAttribute("aria-label", "Sign in with Google");
      guestButton.textContent = "Continue as guest";
      showStatus(initializationError || (configured
        ? "Google sign-in is ready. You can also continue as a guest."
        : "Guest mode is active on this device."), Boolean(initializationError));
    }

    busyState(false);
    document.dispatchEvent(new CustomEvent("deadlinedesk:auth-change", {
      detail: { signedIn, uid: signedIn ? user.id : null, displayName: currentDisplayName }
    }));
  }

  nameForm.addEventListener("submit", event => {
    event.preventDefault();
    if (!signedUser?.id) return;
    const next = nameInput.value.replace(/\s+/g," ").trim();
    if (next.length < 2 || next.length > 40 || /[<>\u0000-\u001f\u007f]/.test(next)) {
      nameStatus.textContent = "Enter a display name between 2 and 40 characters.";
      return;
    }
    try {
      localStorage.setItem(DISPLAY_KEY + signedUser.id, next);
      updateNameDisplay(signedUser);
      nameInput.value = next;
      nameStatus.textContent = "Display name saved on this device.";
      document.dispatchEvent(new CustomEvent("deadlinedesk:profile-updated", { detail: { displayName: next } }));
    } catch {
      nameStatus.textContent = "Could not save the name in this browser.";
    }
  });

  nameReset.addEventListener("click", () => {
    if (!signedUser?.id) return;
    try {
      localStorage.removeItem(DISPLAY_KEY + signedUser.id);
      const restored = updateNameDisplay(signedUser);
      nameInput.value = originalName(signedUser);
      nameStatus.textContent = "Restored your Google account name.";
      document.dispatchEvent(new CustomEvent("deadlinedesk:profile-updated", { detail: { displayName: restored } }));
    } catch {
      nameStatus.textContent = "Could not reset the name in this browser.";
    }
  });

  function humanError(error) {
    const message = String(error?.message || "");
    if (/provider.*(not enabled|disabled|unsupported)/i.test(message)) {
      return "Google sign-in is not enabled right now. Please try guest mode or contact support.";
    }
    if (/redirect|callback|allow.?list/i.test(message)) {
      return "Sign-in redirect could not be verified. Please try again or continue as a guest.";
    }
    if (/network|failed to fetch/i.test(message)) {
      return "Could not reach the sign-in service. Check your internet connection and try again.";
    }
    return "Google sign-in could not be completed. Please try again or continue as a guest.";
  }

  function openDialog() {
    if (!dialog.open) dialog.showModal();
    if (initializationError) showStatus(initializationError, true);
    googleButton.focus();
  }
  function closeDialog() {
    markAuthDismissed();
    dialog.close();
  }
  authButton.addEventListener("click", openDialog);
  closeButton.addEventListener("click", closeDialog);
  guestButton.addEventListener("click", closeDialog);
  dialog.addEventListener("click", event => {
    if (event.target === dialog) closeDialog();
  });
  retryButton?.addEventListener("click", () => {
    initializationError = "";
    initialize();
  });

  // Supabase redirects to Google and then back to this exact site origin.
  // The SDK handles OAuth PKCE code exchange and persists the user session.
  googleButton.addEventListener("click", async () => {
    if (busy || !configured || !supabase) return;
    busyState(true);
    showStatus("Redirecting to Google…");
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: window.location.origin + "/",
          queryParams: { prompt: "select_account" }
        }
      });
      if (error) throw error;
      // On success, the browser navigates to the provider's page.
    } catch (error) {
      showStatus(humanError(error), true);
      busyState(false);
    }
  });

  signOutButton.addEventListener("click", async () => {
    if (!supabase || busy) return;
    if (!window.confirm("Sign out of Google? Assignments and PDFs will remain visible to anyone using this browser, including guests.")) return;
    busyState(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      showStatus("Signed out. Your browser-local assignments remain here.");
    } catch (error) {
      showStatus(humanError(error), true);
      busyState(false);
    }
  });

  async function initialize() {
    googleButton.disabled = true;
    googleButton.classList?.toggle("is-loading", true);
    setGoogleText("Checking Google sign-in…");
    showStatus("Connecting to account service…");
    if (retryButton) retryButton.hidden = true;
    let hasStoredSession = false;
    try { hasStoredSession = Boolean(localStorage.getItem("deadlinedesk-supabase-auth-v1")); } catch {}
    if (!hasStoredSession && shouldAutoOpenAuth()) {
      dialog.showModal();
    }
    try {
      const response = await fetch("/api/supabase-config", { cache:"no-store" });
      if (!response.ok) throw Error("Couldn't load the sign-in configuration.");
      const data = await response.json();
      if (!data.configured || !data.supabase) {
        configured = false;
        setup.hidden = false;
        setGoogleText("Continue with Google");
        identity(null);
        return;
      }

      // Dynamic import keeps the rest of the offline-first app usable without
      // requiring npm or a JS build step.
      const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
      supabase = createClient(data.supabase.url, data.supabase.publishableKey, {
        auth: {
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: true,
          flowType: "pkce",
          storageKey: "deadlinedesk-supabase-auth-v1"
        }
      });
      configured = true;
      setup.hidden = true;
      setGoogleText("Continue with Google");

      // In the browser, the SDK refreshes or restores the session after OAuth redirects.
      supabase.auth.onAuthStateChange((_event, session) => {
        identity(session?.user || null);
      });
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const activeUser = sessionData?.session?.user || null;
      identity(activeUser);
      if (!activeUser && shouldAutoOpenAuth()) {
        dialog.showModal();
      }
    } catch (error) {
      configured = false;
      initializationError = "Google sign-in is temporarily unavailable. Check your connection and try again, or continue as a guest.";
      setGoogleText("Continue with Google");
      setup.hidden = false;
      if (retryButton) retryButton.hidden = false;
      showStatus(initializationError, true);
      busyState(false);
    }
  }

  initialize();
})();
