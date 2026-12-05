import { headers } from "next/headers";
import { AdminCreateStaffDialog } from "@/components/admin/admin-create-staff-dialog";
import { PageHeader } from "@/components/admin/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { getAdminAuthSession } from "@/server/auth/session";
import { listAdminStaff } from "@/server/services/admin-staff";

const adminDateFormatter = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
});

const roleLabels: Record<string, string> = {
  admin: "Admin",
  sales: "Sales",
};

export default async function AdminTeamPage() {
  const [session, staff] = await Promise.all([
    getAdminAuthSession({ headers: await headers(), permission: "staff.view" }),
    listAdminStaff(),
  ]);
  const canManageStaff = hasAdminPermission(session.user.role, "staff.manage");

  return (
    <div className="space-y-8">
      <PageHeader
        title="Staff accounts"
        description="Only admins can add staff or log in as a photographer. Sales staff can review and edit photographers."
        actions={canManageStaff ? <AdminCreateStaffDialog /> : null}
      />

      {staff.length === 0 ? (
        <div className="border-t border-dashed border-border/70 px-6 py-12 text-center">
          <h2 className="text-xl font-semibold text-foreground">
            No staff accounts yet
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Add an admin or sales login to get started.
          </p>
        </div>
      ) : (
        <section className="border-t border-border/70">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-border/70 text-left">
                  <th className="px-5 py-3 font-medium text-foreground sm:px-6">
                    Name
                  </th>
                  <th className="px-5 py-3 font-medium text-foreground">
                    Email
                  </th>
                  <th className="px-5 py-3 font-medium text-foreground">
                    Role
                  </th>
                  <th className="px-5 py-3 font-medium text-foreground">
                    Created
                  </th>
                </tr>
              </thead>
              <tbody>
                {staff.map((member) => (
                  <tr
                    key={member.id}
                    className="border-b border-border/60 transition-colors hover:bg-muted/5"
                  >
                    <td className="px-5 py-4 align-top font-medium text-foreground sm:px-6">
                      {member.name}
                    </td>
                    <td className="px-5 py-4 align-top text-muted-foreground">
                      {member.email}
                    </td>
                    <td className="px-5 py-4 align-top">
                      <Badge variant="outline">
                        {roleLabels[member.role ?? ""] ?? "Staff"}
                      </Badge>
                    </td>
                    <td className="px-5 py-4 align-top text-muted-foreground">
                      {adminDateFormatter.format(member.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
