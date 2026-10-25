import { collections, type DBClient } from "@/server/db";
import { newId } from "@/server/db/helpers/base-column";
import type { BookmarkDoc } from "@/server/db/schema";
import type { BookmarkIdentifier } from "@/zod/schema/bookmark";

export type BookmarkRecord = Omit<BookmarkDoc, "_id">;

function normalizeBookmarkValue(value: string) {
  return value.trim();
}

// Bookmarks had no id column in Postgres (the composite unique key was the
// identity), so `_id` is internal and never returned.
function toBookmarkRecord({
  _id: _,
  ...bookmark
}: BookmarkDoc): BookmarkRecord {
  return bookmark;
}

export const bookmarkDal = {
  normalizeValue: normalizeBookmarkValue,

  async getValuesByIdentifier(userId: string, identifier: BookmarkIdentifier) {
    const rows = await collections.bookmark
      .find({ userId, identifier }, { projection: { value: 1 } })
      .sort({ createdAt: -1 })
      .toArray();

    return rows.map((row) => row.value);
  },

  async hasBookmark(
    userId: string,
    identifier: BookmarkIdentifier,
    value: string,
  ) {
    const normalizedValue = normalizeBookmarkValue(value);
    const bookmark = await collections.bookmark.findOne({
      userId,
      identifier,
      value: normalizedValue,
    });

    return bookmark ? toBookmarkRecord(bookmark) : null;
  },

  async createBookmark(
    userId: string,
    identifier: BookmarkIdentifier,
    value: string,
  ) {
    const normalizedValue = normalizeBookmarkValue(value);
    const bookmark: BookmarkDoc = {
      _id: newId(),
      userId,
      identifier,
      value: normalizedValue,
      createdAt: new Date(),
    };

    await collections.bookmark.insertOne(bookmark);

    return toBookmarkRecord(bookmark);
  },

  async deleteBookmark(
    userId: string,
    identifier: BookmarkIdentifier,
    value: string,
  ) {
    const normalizedValue = normalizeBookmarkValue(value);
    const bookmark = await collections.bookmark.findOneAndDelete({
      userId,
      identifier,
      value: normalizedValue,
    });

    return bookmark ? toBookmarkRecord(bookmark) : null;
  },

  async deleteAllByTarget(
    identifier: BookmarkIdentifier,
    value: string,
    session?: DBClient,
  ) {
    const normalizedValue = normalizeBookmarkValue(value);
    const filter = { identifier, value: normalizedValue };
    const bookmarks = await collections.bookmark
      .find(filter, { session })
      .toArray();

    if (bookmarks.length > 0) {
      await collections.bookmark.deleteMany(
        { _id: { $in: bookmarks.map((bookmark) => bookmark._id) } },
        { session },
      );
    }

    return bookmarks.map(toBookmarkRecord);
  },

  async getTotalCount(session?: DBClient): Promise<number> {
    return collections.bookmark.countDocuments({}, { session });
  },

  async countByValue(
    identifier: BookmarkIdentifier,
    value: string,
    session?: DBClient,
  ): Promise<number> {
    const normalizedValue = normalizeBookmarkValue(value);

    return collections.bookmark.countDocuments(
      { identifier, value: normalizedValue },
      { session },
    );
  },
};
