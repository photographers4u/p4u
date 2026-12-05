import { collections } from "@/server/db";

type Grouped = { _id: string; count: number; last: Date | null };

export type StudioDirectoryRecord = {
  id: string;
  name: string;
  kind: string;
  city: string | null;
  createdAt: Date;
  acceptingEnquiries: boolean;
  landingSlug: string | null;
  owner: {
    id: string;
    name: string | null;
    email: string | null;
    phone: string | null;
  };
  photographer: {
    id: string;
    name: string | null;
    avatar: string | null;
    slug: string | null;
    status: string | null;
    isPublished: boolean;
  } | null;
  members: number;
  enquiries: number;
  projects: number;
  quotations: number;
  tasks: number;
  /** Sum of payments received. */
  revenue: number;
  /** Latest enquiry, project, payment, task or quotation; null if none. */
  lastActiveAt: Date | null;
};

function groupByStudio(
  collection:
    | typeof collections.studioEnquiry
    | typeof collections.studioProject
    | typeof collections.studioTask
    | typeof collections.studioQuotation,
  dateField: "createdAt" | "updatedAt",
) {
  return (collection as typeof collections.studioEnquiry)
    .aggregate<Grouped>([
      {
        $group: {
          _id: "$studioId",
          count: { $sum: 1 },
          last: { $max: `$${dateField}` },
        },
      },
    ])
    .toArray();
}

function latest(...dates: (Date | null | undefined)[]) {
  let result: Date | null = null;
  for (const date of dates) {
    if (date && (!result || date > result)) result = date;
  }
  return result;
}

/**
 * Every P4U Studio workspace with its owner, their photographer profile and
 * how much they use it. One grouped query per activity collection, joined in
 * memory: cheap for thousands of studios.
 */
export const studioDirectoryDal = {
  async listAll(): Promise<StudioDirectoryRecord[]> {
    const [
      studios,
      enquiries,
      projects,
      tasks,
      quotations,
      transactions,
      members,
    ] = await Promise.all([
      collections.studio
        .find(
          {},
          {
            projection: {
              _id: 1,
              ownerId: 1,
              name: 1,
              kind: 1,
              city: 1,
              createdAt: 1,
              acceptingEnquiries: 1,
              "landingPage.enabled": 1,
              "landingPage.slug": 1,
            },
          },
        )
        .toArray(),
      groupByStudio(collections.studioEnquiry, "createdAt"),
      groupByStudio(collections.studioProject, "updatedAt"),
      groupByStudio(collections.studioTask, "updatedAt"),
      groupByStudio(collections.studioQuotation, "createdAt"),
      collections.studioTransaction
        .aggregate<Grouped & { revenue: number }>([
          {
            $group: {
              _id: "$studioId",
              count: { $sum: 1 },
              last: { $max: "$createdAt" },
              revenue: {
                $sum: {
                  $cond: [{ $eq: ["$kind", "payment"] }, "$amount", 0],
                },
              },
            },
          },
        ])
        .toArray(),
      collections.studioMember
        .aggregate<{ _id: string; count: number }>([
          { $group: { _id: "$studioId", count: { $sum: 1 } } },
        ])
        .toArray(),
    ]);

    const ownerIds = studios.map((studio) => studio.ownerId);
    const [owners, photographers] = await Promise.all([
      collections.user
        .find(
          { _id: { $in: ownerIds } },
          { projection: { _id: 1, name: 1, email: 1, phoneNumber: 1 } },
        )
        .toArray(),
      collections.photographer
        .find(
          { userId: { $in: ownerIds } },
          {
            projection: {
              _id: 1,
              userId: 1,
              name: 1,
              avatar: 1,
              slug: 1,
              status: 1,
              isPublished: 1,
            },
          },
        )
        .toArray(),
    ]);

    const byId = <T extends { _id: string }>(rows: T[]) =>
      new Map(rows.map((row) => [row._id, row]));
    const enquiryMap = byId(enquiries);
    const projectMap = byId(projects);
    const taskMap = byId(tasks);
    const quotationMap = byId(quotations);
    const transactionMap = byId(transactions);
    const memberMap = byId(members);
    const ownerMap = byId(owners);
    const photographerByUser = new Map(
      photographers.map((photographer) => [photographer.userId, photographer]),
    );

    return studios.map((studio) => {
      const owner = ownerMap.get(studio.ownerId);
      const photographer = photographerByUser.get(studio.ownerId);
      const transaction = transactionMap.get(studio._id);
      return {
        id: studio._id,
        name: studio.name,
        kind: studio.kind,
        city: studio.city,
        createdAt: studio.createdAt,
        acceptingEnquiries: studio.acceptingEnquiries !== false,
        landingSlug: studio.landingPage?.enabled
          ? studio.landingPage.slug
          : null,
        owner: {
          id: studio.ownerId,
          name: owner?.name ?? null,
          email: owner?.email ?? null,
          phone: owner?.phoneNumber ?? null,
        },
        photographer: photographer
          ? {
              id: photographer._id,
              name: photographer.name,
              avatar: photographer.avatar,
              slug: photographer.slug,
              status: photographer.status ?? null,
              isPublished: photographer.isPublished,
            }
          : null,
        members: memberMap.get(studio._id)?.count ?? 0,
        enquiries: enquiryMap.get(studio._id)?.count ?? 0,
        projects: projectMap.get(studio._id)?.count ?? 0,
        quotations: quotationMap.get(studio._id)?.count ?? 0,
        tasks: taskMap.get(studio._id)?.count ?? 0,
        revenue: transaction?.revenue ?? 0,
        lastActiveAt: latest(
          enquiryMap.get(studio._id)?.last,
          projectMap.get(studio._id)?.last,
          taskMap.get(studio._id)?.last,
          quotationMap.get(studio._id)?.last,
          transaction?.last,
        ),
      };
    });
  },
};
