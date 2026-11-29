import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { account } from "@/db/schema";
import { GSC_OAUTH_PROVIDER_ID } from "@/shared/gsc";

/**
 * Google grants for a user, filtered by what they actually authorize.
 *
 * Search Console and Analytics share one provider row, so its mere existence
 * says nothing about which integration is connected: someone who approved only
 * Search Console has a row that Analytics must not treat as its own. Without
 * the scope check the Analytics card would show a property picker, call the
 * API, and fail with a 403 the user can do nothing about.
 *
 * Google returns the granted scopes on the token response and better-auth
 * stores them here, so this reflects what was actually approved rather than
 * what was asked for — the two differ when a user unticks a permission on the
 * consent screen.
 */
type GoogleGrant = { id: string; accountId: string };

/** Scopes arrive as a delimited string; Google is not consistent about which. */
function grantsScope(stored: string | null, scope: string): boolean {
  if (!stored) return false;
  return stored.split(/[\s,]+/).some((granted) => granted.trim() === scope);
}

/**
 * Every Google grant of this user that carries `scope`.
 *
 * One row per Google account: a user can connect several (an agency managing a
 * client's property), and each is checked independently — one account approving
 * Analytics says nothing about another.
 */
export async function listGoogleGrantsWithScope(
  userId: string,
  scope: string,
): Promise<GoogleGrant[]> {
  const rows = await db
    .select({
      id: account.id,
      accountId: account.accountId,
      scope: account.scope,
    })
    .from(account)
    .where(
      and(
        eq(account.userId, userId),
        eq(account.providerId, GSC_OAUTH_PROVIDER_ID),
      ),
    );

  return rows
    .filter((row) => grantsScope(row.scope, scope))
    .map((row) => ({ id: row.id, accountId: row.accountId }));
}

/** Whether any of the user's Google accounts authorized `scope`. */
export async function hasGoogleGrantWithScope(
  userId: string,
  scope: string,
): Promise<boolean> {
  const grants = await listGoogleGrantsWithScope(userId, scope);
  return grants.length > 0;
}
