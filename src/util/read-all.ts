/**
 * Every row of a query, a page at a time.
 *
 * PostgREST stops an unpaged select at the server's row cap (1,000 on Supabase by
 * default) and says nothing — the rows simply end. A screen that compares against
 * "the whole roster" would then compare against the first thousand of it, and flag the
 * rest as missing. So a read that means "all of them" asks in pages until a page comes
 * back short.
 *
 * `page` is handed the inclusive range to ask for, and the caller decides what a
 * failed page means: a failure ends the read with what was gathered, and `complete`
 * says whether every page arrived.
 */
export async function readAll<Row>(
  page: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: unknown }>,
  // 10,000 a page: few enough requests for a large table, small enough to answer quickly.
  size = 10_000,
): Promise<{ complete: boolean; rows: Row[] }> {
  const rows: Row[] = [];

  for (let from = 0; ; from += size) {
    // oxlint-disable-next-line no-await-in-loop -- range paging: each page decides whether there is a next one
    const { data, error } = await page(from, from + size - 1);

    if (error || data === null) return { complete: false, rows };

    rows.push(...data);

    if (data.length < size) return { complete: true, rows };
  }
}
