import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/utils/csv";

describe("CSV export", () => {
  it("adds a BOM, quotes special characters and neutralizes formulas", () => {
    const csv = toCsv(["name", "note"], [["రవి", 'says "hi", ok'], ["=HYPERLINK(1)", null]]);
    expect(csv.startsWith("﻿")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[1]).toBe('రవి,"says ""hi"", ok"');
    expect(lines[2]).toBe("'=HYPERLINK(1),");
  });
});
