import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dictionaries } from "@/lib/i18n/dictionaries";
import { createTranslator, interpolate } from "@/lib/i18n/translate";

type Tree = { [k: string]: string | Tree };
function flatten(tree: Tree, prefix = ""): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((acc, [k, v]) => {
    if (typeof v === "string") acc[prefix + k] = v;
    else Object.assign(acc, flatten(v, `${prefix}${k}.`));
    return acc;
  }, {});
}
const placeholders = (s: string) => [...s.matchAll(/(?<!\{)\{(\w+)\}(?!\})/g)].map((m) => m[1]).sort();

const en = flatten(dictionaries.en as unknown as Tree);

describe("dictionaries", () => {
  for (const locale of ["te", "hi"] as const) {
    const other = flatten(dictionaries[locale] as unknown as Tree);
    it(`${locale} has exactly the English keys`, () => {
      expect(Object.keys(other).sort()).toEqual(Object.keys(en).sort());
    });
    it(`${locale} keeps every placeholder`, () => {
      const mismatched = Object.keys(en).filter((k) => placeholders(en[k]!).join() !== placeholders(other[k] ?? "").join());
      expect(mismatched).toEqual([]);
    });
    it(`${locale} has no empty values`, () => {
      expect(Object.entries(other).filter(([, v]) => !v.trim())).toEqual([]);
    });
  }

  it("covers every literal key used in source", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(name)) files.push(p);
      }
    };
    walk(join(__dirname, "../../src"));
    const missing = new Set<string>();
    for (const f of files) {
      for (const m of readFileSync(f, "utf8").matchAll(/\bt\(\s*"([a-zA-Z][\w.]+)"/g)) if (!(m[1]! in en)) missing.add(`${m[1]} (${f.split("src/")[1]})`);
    }
    expect([...missing]).toEqual([]);
  });

  it("translates with interpolation and English fallback", () => {
    expect(createTranslator("te")("booking.left", { count: 3 })).toBe("3 మిగిలాయి");
    expect(createTranslator("hi")("shell.searchShortcut")).toBe("Ctrl K");
    expect(interpolate("{a} and {b}", { a: 1 })).toBe("1 and {b}");
  });
});
