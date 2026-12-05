/**
 * Forgiving name matching for the photographer search: ignores case, accents,
 * spaces and punctuation ("peiceofdesign" ~ "Piece Of Design",
 * "sam gawai" ~ "Sam_Gawai_Photography") and tolerates small typos.
 */

/** Unicode small capitals some studios use for styled names (ᴀᴅɪᴛʏᴀ). */
const SMALL_CAPS: Record<string, string> = {
  ᴀ: "a",
  ʙ: "b",
  ᴄ: "c",
  ᴅ: "d",
  ᴇ: "e",
  ꜰ: "f",
  ɢ: "g",
  ʜ: "h",
  ɪ: "i",
  ᴊ: "j",
  ᴋ: "k",
  ʟ: "l",
  ᴍ: "m",
  ɴ: "n",
  ᴏ: "o",
  ᴘ: "p",
  ꞯ: "q",
  ʀ: "r",
  ꜱ: "s",
  ᴛ: "t",
  ᴜ: "u",
  ᴠ: "v",
  ᴡ: "w",
  ʏ: "y",
  ᴢ: "z",
};

/** Lowercase words of letters and digits only. */
export function searchWords(value: string) {
  return (
    value
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[ᴀ-ᴢʙɢʜɪʟɴʀʏꜰꜱꞯ]/g, (char) => SMALL_CAPS[char] ?? char)
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

/**
 * Optimal-string-alignment distance (Levenshtein + adjacent swaps), giving
 * up early once it can't be within `max`.
 */
function editDistance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prevPrev: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);

  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, prevPrev[j - 2] + 1);
      }
      row.push(value);
      rowMin = Math.min(rowMin, value);
    }
    if (rowMin > max) return max + 1;
    prevPrev = prev;
    prev = row;
  }
  return prev[b.length];
}

/** Typos allowed for a query of this many characters. */
function allowedTypos(length: number) {
  if (length <= 3) return 0;
  if (length <= 6) return 1;
  if (length <= 10) return 2;
  return 3;
}

/**
 * Smallest edit distance between `query` and any stretch of `text` of about
 * the same length (so a query can match the start or middle of a name).
 */
function bestWindowDistance(query: string, text: string, max: number) {
  let best = max + 1;
  for (
    let length = query.length - max;
    length <= query.length + max;
    length++
  ) {
    if (length <= 0 || length > text.length) continue;
    for (let start = 0; start + length <= text.length; start++) {
      const distance = editDistance(
        query,
        text.slice(start, start + length),
        max,
      );
      if (distance < best) {
        best = distance;
        if (best === 0) return 0;
      }
    }
  }
  return best;
}

/**
 * How well `query` matches `name` (0 = no match, 1 = best). Exact prefix >
 * contained > every word starts a name word > close typo.
 */
export function scoreNameMatch(query: string, name: string) {
  const queryWords = searchWords(query);
  const nameWords = searchWords(name);
  const q = queryWords.join("").slice(0, 48);
  const n = nameWords.join("");
  if (!q || !n) return 0;

  if (n.startsWith(q)) return 1;
  if (nameWords.some((word) => word.startsWith(q))) return 0.95;
  if (n.includes(q)) return 0.9;
  if (
    queryWords.length > 1 &&
    queryWords.every((qw) => nameWords.some((nw) => nw.startsWith(qw)))
  ) {
    return 0.85;
  }

  const max = allowedTypos(q.length);
  if (max === 0) return 0;

  // A typo near the start of the name ranks above one in the middle.
  const prefixDistance = editDistance(q, n.slice(0, q.length), max);
  const distance = Math.min(prefixDistance, bestWindowDistance(q, n, max));
  if (distance > max) return 0;

  const closeness = 1 - distance / (max + 1);
  return 0.4 + 0.35 * closeness + (prefixDistance === distance ? 0.05 : 0);
}
