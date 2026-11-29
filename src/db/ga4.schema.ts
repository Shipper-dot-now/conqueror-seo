import { sqliteTable, text, uniqueIndex, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { organization } from "./better-auth-schema";
import { projects } from "./app.schema";

// Connected Google Analytics property per project.
// OAuth tokens live in the better-auth `account` table under providerId
// "google-analytics"; this row only records which property maps to a project
// and whose grant to use when calling the GA4 APIs.
export const ga4Connections = sqliteTable(
  "ga4_connections",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    // The bare numeric property id ("123456789"). The Admin API reports it as
    // "properties/123456789"; the prefix is added back at call time.
    propertyId: text("property_id").notNull(),
    // Display name at the time of connecting, for labelling the settings card
    // without a round trip. Refreshed whenever the property is re-selected.
    propertyDisplayName: text("property_display_name"),
    // Whose google-analytics grant getAccessToken should use.
    connectedByUserId: text("connected_by_user_id").notNull(),
    ga4AccountId: text("ga4_account_id"),
    connectedAccountEmail: text("connected_account_email"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(current_timestamp)`),
  },
  (table) => [
    // One selected property per project in v1; switching replaces the row.
    uniqueIndex("ga4_connections_project_idx").on(table.projectId),
    index("ga4_connections_organization_idx").on(table.organizationId),
  ],
);
