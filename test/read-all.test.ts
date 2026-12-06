import { readAll } from "../src/util/read-all";

/** A table of `total` rows served in the ranges asked for, counting the calls. */
function table(total: number): {
  calls: number[][];
  page: (from: number, to: number) => Promise<{ data: number[]; error: null }>;
} {
  const calls: number[][] = [];

  return {
    calls,
    page: (from, to) => {
      calls.push([from, to]);

      return Promise.resolve({
        data: Array.from(
          { length: Math.max(0, Math.min(total, to + 1) - from) },
          (_, i) => from + i,
        ),
        error: null,
      });
    },
  };
}

describe("readAll()", () => {
  it("reads until a page comes back short", async () => {
    const t = table(2500),
      result = await readAll(t.page, 1000);

    expect(result.rows).toHaveLength(2500);
    expect(result.complete).toBe(true);
    expect(t.calls).toStrictEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it("asks once more when the last page is exactly full", async () => {
    const t = table(2000),
      result = await readAll(t.page, 1000);

    expect(result.rows).toHaveLength(2000);
    expect(t.calls).toHaveLength(3);
  });

  it("stops on a failed page with what it has, and says so", async () => {
    let calls = 0;
    const result = await readAll<number>((from) => {
      calls += 1;

      return Promise.resolve(
        from === 0 ? { data: [1, 2], error: null } : { data: null, error: {} },
      );
    }, 2);

    expect(result).toStrictEqual({ complete: false, rows: [1, 2] });
    expect(calls).toBe(2);
  });

  it("returns nothing, complete, for an empty table", async () => {
    await expect(readAll(table(0).page, 10)).resolves.toStrictEqual({ complete: true, rows: [] });
  });
});
