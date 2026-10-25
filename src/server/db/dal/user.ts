import { ADMIN_PANEL_ROLES } from "@/lib/admin-role";
import { collections, type DBClient } from "@/server/db";
import {
  type DashboardSeriesPoint,
  type DashboardTimeBucket,
  seriesStages,
} from "@/server/db/helpers/date-bucket";

export const userDal = {
  async setRole(userId: string, role: string, session?: DBClient) {
    // `updated_at` was not touched by the old `.set({ role })` either.
    await collections.user.updateOne(
      { _id: userId },
      { $set: { role } },
      { session },
    );
  },

  async getUserById(id: string) {
    const record = await collections.user.findOne(
      { _id: id },
      { projection: { _id: 1, name: 1, email: 1 } },
    );

    return record
      ? { id: record._id, name: record.name, email: record.email }
      : null;
  },

  async listStaffUsers() {
    const docs = await collections.user
      .find(
        { role: { $in: [...ADMIN_PANEL_ROLES] } },
        { projection: { _id: 1, name: 1, email: 1, role: 1, createdAt: 1 } },
      )
      .sort({ createdAt: -1 })
      .toArray();

    return docs.map((doc) => ({
      id: doc._id,
      name: doc.name,
      email: doc.email,
      role: doc.role ?? null,
      createdAt: doc.createdAt,
    }));
  },

  async getDashboardUserStats({ since }: { since: Date }): Promise<{
    total: number;
    newInRange: number;
    roleCounts: { role: string; count: number }[];
  }> {
    // group by coalesce(role, 'user'), count(*) filter (where created_at >= since)
    const rows = await collections.user
      .aggregate<{ role: string; count: number; newCount: number }>([
        {
          $group: {
            _id: { $ifNull: ["$role", "user"] },
            count: { $sum: 1 },
            newCount: {
              $sum: { $cond: [{ $gte: ["$createdAt", since] }, 1, 0] },
            },
          },
        },
        { $project: { _id: 0, role: "$_id", count: 1, newCount: 1 } },
      ])
      .toArray();

    return {
      total: rows.reduce((sum, row) => sum + row.count, 0),
      newInRange: rows.reduce((sum, row) => sum + row.newCount, 0),
      roleCounts: rows.map(({ role, count }) => ({ role, count })),
    };
  },

  async getSignupSeries({
    bucket,
    since,
  }: {
    bucket: DashboardTimeBucket;
    since: Date;
  }): Promise<DashboardSeriesPoint[]> {
    return collections.user
      .aggregate<DashboardSeriesPoint>([
        { $match: { createdAt: { $gte: since } } },
        ...seriesStages(bucket, "createdAt"),
      ])
      .toArray();
  },
};
