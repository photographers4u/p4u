import {
  ExternalLink,
  Pencil,
  Plus,
  Trash2,
  UserSearch,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { MemberSheet } from "@/components/studio/member-sheet";
import { P4uInviteDialog } from "@/components/studio/p4u-invite-dialog";
import {
  EmptyState,
  LinkTabs,
  Pill,
  StudioPageHeader,
  TableShell,
  Td,
  Th,
} from "@/components/studio/studio-ui";
import { DeleteMemberButton } from "@/components/studio/team-actions";
import { Button } from "@/components/ui/button";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  addDays,
  formatInr,
  getInitials,
  memberRoleLabels,
  memberTypeLabels,
  todayKey,
} from "@/lib/studio";
import {
  getScheduledEvents,
  getStudioPageContext,
  listMembers,
} from "@/server/services/studio";
import { getLinkedProfiles } from "@/server/services/studio-invites";
import { memberTypeValues } from "@/zod/schema/studio";

export const metadata: Metadata = { title: "Team" };

export default async function StudioTeamPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { user, studio } = await getStudioPageContext(
    await headers(),
    "team.manage",
  );
  const params = await searchParams;
  const type = memberTypeValues.find((value) => value === params.type);
  const today = todayKey();
  const [members, upcoming] = await Promise.all([
    listMembers(user.id),
    getScheduledEvents(studio.id, today, addDays(today, 60)),
  ]);
  const profiles = await getLinkedProfiles(
    members.flatMap((m) => (m.p4uPhotographerId ? [m.p4uPhotographerId] : [])),
  );
  const pendingCount = members.filter(
    (m) => m.inviteStatus === "invited",
  ).length;

  const bookings = new Map<string, number>();
  for (const event of upcoming) {
    for (const crew of event.crew) {
      bookings.set(crew.memberId, (bookings.get(crew.memberId) ?? 0) + 1);
    }
  }

  const visible = type
    ? members.filter((member) => member.type === type)
    : members;
  const countOf = (value?: string) =>
    value
      ? members.filter((member) => member.type === value).length
      : members.length;

  const addButton = (
    <div className="flex flex-wrap gap-2">
      <P4uInviteDialog
        trigger={
          <Button variant="outline">
            <UserSearch />
            Add from Photographers4U
          </Button>
        }
      />
      <MemberSheet
        trigger={
          <Button>
            <Plus />
            Add member
          </Button>
        }
      />
    </div>
  );

  return (
    <>
      <StudioPageHeader
        title="Team"
        subtitle={
          studio.kind === "studio"
            ? "Your crew, their roles and your freelancer bench."
            : "Second shooters, editors and freelancers you work with."
        }
        actions={addButton}
      />

      <LinkTabs
        tabs={[
          {
            label: "Everyone",
            href: "/studio/team",
            active: !type,
            count: countOf(),
          },
          ...memberTypeValues.map((value) => ({
            label: value === "in_house" ? "In-house" : "Freelancers",
            href: `/studio/team?type=${value}`,
            active: type === value,
            count: countOf(value),
          })),
        ]}
      />

      {pendingCount > 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          {pendingCount} invite{pendingCount === 1 ? "" : "s"} waiting for a
          reply. Invited photographers can be assigned to events once they
          accept.
        </p>
      )}

      {visible.length === 0 ? (
        <EmptyState
          className="rounded-xl border border-dashed border-slate-300 bg-white"
          icon={Users}
          title="No one here yet"
          description="Add the people you shoot with so you can assign them to events and see who's free."
          action={addButton}
        />
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Name</Th>
              <Th>Role</Th>
              <Th>Type</Th>
              <Th>Contact</Th>
              <Th className="text-right">Day rate</Th>
              <Th className="text-right">Next 60 days</Th>
              <Th className="w-24" />
            </tr>
          </thead>
          <tbody>
            {visible.map((member) => {
              const profile = member.p4uPhotographerId
                ? profiles.get(member.p4uPhotographerId)
                : undefined;
              return (
                <tr key={member.id} className="hover:bg-slate-50/60">
                  <Td>
                    <div className="flex items-center gap-3">
                      {profile?.avatar ? (
                        // biome-ignore lint/performance/noImgElement: remote profile photo
                        <img
                          src={profile.avatar}
                          alt=""
                          className="size-8 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                          {getInitials(member.name)}
                        </span>
                      )}
                      <div className="min-w-0">
                        <span className="font-medium text-slate-950">
                          {member.name}
                          {member.isOwner && (
                            <span className="ml-2 text-xs font-normal text-muted-foreground">
                              (you)
                            </span>
                          )}
                        </span>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          {member.inviteStatus === "invited" && (
                            <Pill className="bg-amber-50 text-[10px] text-amber-700 ring-amber-600/15">
                              Invite pending
                            </Pill>
                          )}
                          {member.inviteStatus === "declined" && (
                            <Pill className="bg-slate-100 text-[10px] text-slate-600 ring-slate-500/15">
                              Declined / left
                            </Pill>
                          )}
                          {member.p4uPhotographerId &&
                            (profile?.profilePath ? (
                              <a
                                href={profile.profilePath}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 rounded-full bg-primary/5 px-1.5 py-0.5 text-[10px] font-medium text-primary ring-1 ring-primary/15 ring-inset hover:bg-primary/10"
                              >
                                P4U profile
                                <ExternalLink className="size-2.5" />
                              </a>
                            ) : (
                              <Pill className="bg-primary/5 text-[10px] text-primary ring-primary/15">
                                P4U
                              </Pill>
                            ))}
                        </div>
                      </div>
                    </div>
                  </Td>
                  <Td>{memberRoleLabels[member.role]}</Td>
                  <Td>
                    <Pill
                      className={
                        member.type === "in_house"
                          ? "bg-primary/5 text-primary ring-primary/15"
                          : "bg-slate-100 text-slate-600 ring-slate-500/15"
                      }
                    >
                      {memberTypeLabels[member.type]}
                    </Pill>
                  </Td>
                  <Td className="text-muted-foreground">
                    {member.inviteStatus === "invited" ? (
                      <span className="text-xs">Shared when they accept</span>
                    ) : (
                      <div>{member.phone ?? "—"}</div>
                    )}
                    {member.email && (
                      <div className="text-xs">{member.email}</div>
                    )}
                  </Td>
                  <Td className="text-right tabular-nums">
                    {formatInr(member.dayRate)}
                  </Td>
                  <Td className="text-right tabular-nums">
                    {bookings.get(member.id) ?? 0} shoots
                  </Td>
                  <Td>
                    <div className="flex justify-end gap-1">
                      <MemberSheet
                        member={member}
                        trigger={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Edit"
                          >
                            <Pencil />
                          </Button>
                        }
                      />
                      {!member.isOwner && (
                        <DeleteMemberButton
                          id={member.id}
                          name={member.name}
                          trigger={
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Remove"
                              className="text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 />
                            </Button>
                          }
                        />
                      )}
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </TableShell>
      )}
    </>
  );
}
