import { Building2, MailOpen, MapPin, Users } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Footer } from "@/components/footer";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import Navbar from "@/components/navbar";
import {
  LeaveTeamButton,
  TeamInviteActions,
} from "@/components/studio/team-invite-actions";
import { buildAuthRedirectPath } from "@/lib/auth-redirect";
import { formatDay, memberRoleLabels, memberTypeLabels } from "@/lib/studio";
import { getAuthSession } from "@/server/auth/session";
import { listMyInvites } from "@/server/services/studio-invites";

export const metadata: Metadata = {
  title: "Team invites",
  robots: { index: false, follow: false },
};

export default async function TeamInvitesPage() {
  const session = await getAuthSession({ headers: await headers() });

  if (!session?.user) {
    redirect(buildAuthRedirectPath("/login", { callbackUrl: "/invites" }));
  }

  const { pending, teams } = await listMyInvites(session.user.id);

  return (
    <>
      <Navbar session={session} />
      <MobileBottomNav session={session} />
      <main className="min-h-screen bg-slate-50 px-4 py-10 max-md:pb-28 sm:py-14">
        <div className="mx-auto max-w-2xl space-y-10">
          <header>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
              Team invites
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Studios on Photographers4U that want you on their team. Accepting
              shares your phone and email with that studio so they can book you
              for shoots.
            </p>
          </header>

          <section>
            <h2 className="text-sm font-semibold text-slate-900">
              Waiting for you
              {pending.length > 0 && (
                <span className="ml-2 rounded-full bg-amber-100 px-2 text-xs font-medium text-amber-700">
                  {pending.length}
                </span>
              )}
            </h2>
            {pending.length === 0 ? (
              <div className="mt-3 flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
                <MailOpen className="size-6 text-slate-400" />
                <p className="mt-3 text-sm font-medium text-slate-900">
                  No pending invites
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  When a studio invites you, it shows up here and in your
                  notifications.
                </p>
              </div>
            ) : (
              <ul className="mt-3 space-y-3">
                {pending.map((invite) => (
                  <li
                    key={invite.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                  >
                    <div className="flex items-start gap-4">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <Building2 className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-950">
                          {invite.studioName}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                          {invite.ownerName && (
                            <span>Invited by {invite.ownerName}</span>
                          )}
                          {invite.studioCity && (
                            <span className="flex items-center gap-0.5">
                              <MapPin className="size-3" />
                              {invite.studioCity}
                            </span>
                          )}
                          <span>{formatDay(invite.invitedAt)}</span>
                        </p>
                        <p className="mt-3 text-sm text-slate-700">
                          Role:{" "}
                          <span className="font-medium">
                            {memberRoleLabels[invite.role]}
                          </span>{" "}
                          · {memberTypeLabels[invite.type]}
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                      <p className="text-xs text-muted-foreground">
                        Accepting shares your phone and email with this studio.
                      </p>
                      <TeamInviteActions
                        id={invite.id}
                        studioName={invite.studioName}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {teams.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold text-slate-900">
                Teams you&apos;re on
              </h2>
              <ul className="mt-3 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                {teams.map((team) => (
                  <li
                    key={team.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                        <Users className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {team.studioName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {memberRoleLabels[team.role]}
                          {team.respondedAt &&
                            ` · joined ${formatDay(team.respondedAt)}`}
                        </p>
                      </div>
                    </div>
                    <LeaveTeamButton
                      id={team.id}
                      studioName={team.studioName}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
