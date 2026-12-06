import { isDataUnreachable } from "../src/util/data-error";

describe("isDataUnreachable", () => {
  it("matches each browser's failed fetch", () => {
    for (const message of [
      "Failed to fetch",
      "NetworkError when attempting to fetch resource.",
      "Load failed",
    ])
      expect(isDataUnreachable(new TypeError(message))).toBe(true);
  });

  it("does not excuse the app's own type errors", () => {
    expect(isDataUnreachable(new TypeError("x is undefined"))).toBe(false);
    expect(isDataUnreachable(new Error("Failed to fetch"))).toBe(false);
  });

  it("matches an expired session and a 5xx", () => {
    expect(isDataUnreachable({ code: "401", message: "" })).toBe(true);
    expect(isDataUnreachable({ code: "503", message: "" })).toBe(true);
  });

  it("does not match the app's own 4xx or a database error", () => {
    expect(isDataUnreachable({ code: "400", message: "" })).toBe(false);
    expect(isDataUnreachable({ code: "42501", message: "" })).toBe(false);
    expect(isDataUnreachable(null)).toBe(false);
  });
});
