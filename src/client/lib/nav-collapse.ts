// Remembers whether the user collapsed the desktop left nav. Browser-local only
// (per-device) and purely cosmetic — nothing about what the nav links to depends
// on it, so there's no server-side equivalent.
const NAV_COLLAPSED_KEY = "conqueror:navCollapsed";

export function getNavCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(NAV_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function setNavCollapsed(collapsed: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(NAV_COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    // Ignore private-mode / disabled-storage failures.
  }
}
