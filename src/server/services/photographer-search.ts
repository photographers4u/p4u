import "server-only";

import { scoreNameMatch } from "@/lib/name-search";
import { collections } from "@/server/db";

/**
 * In-memory list of published photographers for forgiving name search and
 * search-box suggestions. A few hundred short rows, refreshed every minute.
 */

type SearchEntry = {
  id: string;
  name: string;
  slug: string;
  avatar: string | null;
  locationCity: string | null;
};

const TTL_MS = 60_000;
let cache: { at: number; entries: Promise<SearchEntry[]> } | null = null;

function loadEntries() {
  if (!cache || Date.now() - cache.at > TTL_MS) {
    const entries = collections.photographer
      .find(
        { isPublished: true, slug: { $type: "string" } },
        {
          projection: { name: 1, slug: 1, avatar: 1, locationCity: 1 },
        },
      )
      .toArray()
      .then((docs) =>
        docs.flatMap((doc) =>
          doc.slug
            ? [
                {
                  id: doc._id,
                  name: doc.name ?? doc.slug,
                  slug: doc.slug,
                  avatar: doc.avatar,
                  locationCity: doc.locationCity,
                },
              ]
            : [],
        ),
      );
    cache = { at: Date.now(), entries };
    // Don't keep a failed load around.
    entries.catch(() => {
      cache = null;
    });
  }
  return cache.entries;
}

/** Published photographers matching `query`, best match first. */
export async function rankPhotographersByName(
  query: string,
  options: { location?: string | null } = {},
) {
  const entries = await loadEntries();
  const ranked: (SearchEntry & { score: number })[] = [];

  for (const entry of entries) {
    if (options.location && entry.locationCity !== options.location) continue;
    const score = Math.max(
      scoreNameMatch(query, entry.name),
      // Slugs carry the name without the decoration some studios add.
      scoreNameMatch(query, entry.slug.replace(/-[a-z0-9]{8}$/, "")) - 0.05,
    );
    if (score > 0) ranked.push({ ...entry, score });
  }

  return ranked.sort(
    (a, b) => b.score - a.score || a.name.localeCompare(b.name),
  );
}

/** Top matches for the search box dropdown. */
export async function suggestPhotographers(
  query: string,
  options: { location?: string | null; limit?: number } = {},
) {
  if (query.trim().length < 2) return [];
  const ranked = await rankPhotographersByName(query, options);
  return ranked
    .slice(0, options.limit ?? 6)
    .map(({ score: _s, ...entry }) => entry);
}
