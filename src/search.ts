export interface Entry {
  path: string;
  isFolder: boolean;
  /** Lowercased path; ".md" stripped so the query "md" does not hit every note. */
  lowerPath: string;
  lowerName: string;
  /** Original text, empty for folders and non-markdown files. */
  content: string;
  lower: string;
  mtime: number;
}

export interface Hit {
  entry: Entry;
  score: number;
}

// A term found in the file name outranks one found only in the folder path,
// which outranks one found only in the body.
const NAME_SCORE = 4;
const PATH_SCORE = 2;
const CONTENT_SCORE = 1;

/** Whitespace-separated terms, AND semantics; "quoted text" is kept as one term. */
export function parseQuery(query: string): string[] {
  const terms: string[] = [];
  for (const m of query.toLowerCase().matchAll(/"([^"]+)"|(\S+)/g)) {
    terms.push(m[1] ?? m[2]);
  }
  return terms;
}

/** Plain substring scan: "10002" matches "xxxx10002xxxx", CJK needs no tokenizer. */
export function search(entries: Iterable<Entry>, terms: string[], limit: number): { hits: Hit[]; total: number } {
  const hits: Hit[] = [];
  outer: for (const entry of entries) {
    let score = 0;
    for (const term of terms) {
      if (entry.lowerName.includes(term)) score += NAME_SCORE;
      else if (entry.lowerPath.includes(term)) score += PATH_SCORE;
      else if (entry.lower.includes(term)) score += CONTENT_SCORE;
      else continue outer;
    }
    hits.push({ entry, score });
  }
  hits.sort((a, b) => b.score - a.score || b.entry.mtime - a.entry.mtime);
  return { hits: hits.slice(0, limit), total: hits.length };
}

/** Sorted, non-overlapping [start, end) ranges of every term occurrence in `lower`, capped at `max`. */
export function matchRanges(lower: string, terms: string[], max: number): [number, number][] {
  const ranges: [number, number][] = [];
  for (const term of terms) {
    for (let i = lower.indexOf(term); i !== -1 && ranges.length < max; i = lower.indexOf(term, i + term.length)) {
      ranges.push([i, i + term.length]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push(r);
  }
  return merged;
}
