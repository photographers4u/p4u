import { Pencil, Plus, Trash2, Users } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { MemberSheet } from "@/components/studio/member-sheet";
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
import { memberTypeValues } from "@/zod/schema/studio";

export const metadata: Metadata = { title: "Team" };

export default async function StudioTeamPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { user, studio } = await getStudioPageContext(await headers());
  const params = await searchParams;
  const type = memberTypeValues.find((value) => value === params.type);
  const today = todayKey();
  const [members, upcoming] = await Promise.all([
    listMembers(user.id),
    getScheduledEvents(studio.id, today, addDays(today, 60)),
  ]);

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
    <MemberSheet
      trigger={
        <Button>
          <Plus />
          Add member
        </Button>
      }
    />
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
            {visible.map((member) => (
              <tr key={member.id} className="hover:bg-slate-50/60">
                <Td>
                  <div className="flex items-center gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                      {getInitials(member.name)}
                    </span>
                    <span className="font-medium text-slate-950">
                      {member.name}
                      {member.isOwner && (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          (you)
                        </span>
                      )}
                    </span>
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
                  <div>{member.phone ?? "—"}</div>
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
            ))}
          </tbody>
        </TableShell>
      )}
    </>
  );
}
