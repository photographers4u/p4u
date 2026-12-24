import { collections } from "@/server/db";
import { escapeRegex } from "@/server/db/helpers/mongo";

export type AdminSearchPhotographer = {
  id: string;
  name: string | null;
  avatar: string | null;
  locationCity: string | null;
  status: string | null;
};

export type AdminSearchUser = {
  id: string;
  name: string;
  email: string;
  role: string | null;
  phoneNumber: string | null;
};

/**
 * Name / email lookups for the admin command bar. A case-insensitive prefix
 * or word match is plenty at this size; swap for Atlas Search when
 * collections reach the hundreds of thousands.
 */
export const adminSearchDal = {
  async photographers(query: string, limit: number) {
    const pattern = new RegExp(`(^|\\s)${escapeRegex(query)}`, "i");
    const docs = await collections.photographer
      .find(
        { $or: [{ name: pattern }, { slug: pattern }] },
        {
          projection: {
            _id: 1,
            name: 1,
            avatar: 1,
            locationCity: 1,
            status: 1,
          },
        },
      )
      .sort({ updatedAt: -1 })
      .limit(limit)
      .toArray();

    return docs.map(
      (doc): AdminSearchPhotographer => ({
        id: doc._id,
        name: doc.name,
        avatar: doc.avatar,
        locationCity: doc.locationCity,
        status: doc.status ?? null,
      }),
    );
  },

  async users(query: string, limit: number) {
    const pattern = new RegExp(escapeRegex(query), "i");
    // Numbers are stored as E.164 (+9198...); match typed digits anywhere.
    const digits = /^[\d\s()+-]+$/.test(query) ? query.replace(/\D/g, "") : "";
    const docs = await collections.user
      .find(
        {
          $or: [
            { name: pattern },
            { email: pattern },
            ...(digits.length >= 4
              ? [{ phoneNumber: { $regex: digits } }]
              : []),
          ],
        },
        { projection: { _id: 1, name: 1, email: 1, role: 1, phoneNumber: 1 } },
      )
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();

    return docs.map(
      (doc): AdminSearchUser => ({
        id: doc._id,
        name: doc.name,
        email: doc.email,
        role: doc.role ?? null,
        phoneNumber: doc.phoneNumber ?? null,
      }),
    );
  },
};
