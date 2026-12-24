import { type AdminPanelRole, isAdminPanelRole } from "@/lib/admin-role";

/**
 * Everything a staff member can be allowed to do in the admin panel. Checks
 * name the permission, never the role, so a new role (or a change to what
 * sales may do) is a one-line edit to ROLE_PERMISSIONS below.
 */
export const ADMIN_PERMISSIONS = [
  "panel.access",
  "photographer.view",
  "photographer.create",
  "photographer.edit",
  "photographer.review",
  "photographer.feature",
  "photographer.portfolio_upload",
  "photographer.impersonate",
  "analytics.view",
  "billing.view",
  "staff.view",
  "staff.manage",
  "staff.view_performance",
  "reviews.moderate",
  /** Plans, subscribers, Cashfree transactions: admins only. */
  "plans.manage",
  /** Notifications to one user or to everyone: admins only. */
  "notifications.send",
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<AdminPanelRole, readonly AdminPermission[]> = {
  admin: ADMIN_PERMISSIONS,
  // Sales works the photographer pipeline. It cannot manage staff (that
  // would let it create admins) or see colleagues' performance.
  sales: [
    "panel.access",
    "photographer.view",
    "photographer.create",
    "photographer.edit",
    "photographer.review",
    "photographer.feature",
    "analytics.view",
    "staff.view",
    "reviews.moderate",
  ],
};

export function hasAdminPermission(
  role: string | null | undefined,
  permission: AdminPermission,
) {
  return isAdminPanelRole(role) && ROLE_PERMISSIONS[role].includes(permission);
}
