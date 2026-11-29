import { Link, Outlet, createFileRoute } from "@tanstack/react-router";
import { isHostedClientAuthMode } from "@/lib/auth-mode";

export const Route = createFileRoute("/_app/settings")({
  component: SettingsLayout,
});

/** Settings hub: account preferences and team, each in its own section. */
function SettingsLayout() {
  const isHosted = isHostedClientAuthMode();

  return (
    <div className="h-full overflow-auto bg-base-100 px-4 py-8 pb-24 md:px-6 md:py-12 md:pb-8">
      <div className="mx-auto max-w-4xl space-y-8">
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>

        <div className="flex flex-col gap-8 md:flex-row md:gap-10">
          {/* Only worth a nav when there's more than one section: without
              hosted auth there is no team, so it stays a single column. */}
          {isHosted ? (
            <nav className="shrink-0 md:w-44">
              <ul className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
                <SettingsNavLink to="/settings" label="General" />
                <SettingsNavLink to="/settings/team" label="Team" />
              </ul>
            </nav>
          ) : null}

          <div className="min-w-0 flex-1">
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  );
}

function SettingsNavLink({ to, label }: { to: string; label: string }) {
  return (
    <li>
      <Link
        to={to}
        // `exact` on General only: without it the parent route would stay
        // highlighted while a child section is open.
        activeOptions={{ exact: to === "/settings" }}
        className="block whitespace-nowrap rounded-field px-3 py-1.5 text-sm text-base-content/60 transition hover:text-base-content data-[status=active]:bg-base-200 data-[status=active]:font-medium data-[status=active]:text-base-content"
      >
        {label}
      </Link>
    </li>
  );
}
