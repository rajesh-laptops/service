import { dictionaries } from "@/lib/i18n/dictionaries";
import { createTranslator, interpolate, lookup } from "@/lib/i18n/translate";
import { resolveLocale } from "@/lib/i18n/config";

type Tree = { [k: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out[key] = v;
    else Object.assign(out, flatten(v, key));
  }
  return out;
}

const en = flatten(dictionaries.en as unknown as Tree);
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe.each(["te", "hi"] as const)("translation key validation: %s", (locale) => {
  const dict = flatten(dictionaries[locale] as unknown as Tree);

  it("has exactly the same keys as English", () => {
    expect(Object.keys(dict).sort()).toEqual(Object.keys(en).sort());
  });
  it("has no empty values", () => {
    expect(Object.entries(dict).filter(([, v]) => v.trim() === "")).toEqual([]);
  });
  it("keeps every {placeholder}", () => {
    const mismatched = Object.keys(en).filter(
      (k) => placeholders(en[k]!).join() !== placeholders(dict[k]!).join(),
    );
    expect(mismatched).toEqual([]);
  });
  it("is actually translated (not an English copy)", () => {
    const same = Object.keys(en).filter((k) => en[k] === dict[k]);
    // Product names, codes and format strings may legitimately stay identical.
    expect(same.length / Object.keys(en).length).toBeLessThan(0.05);
  });
  it("uses the native script", () => {
    const script = locale === "te" ? /[ఀ-౿]/ : /[ऀ-ॿ]/;
    expect(dict["nav.items.dashboard"]).toMatch(script);
  });
});

describe("translator", () => {
  it("interpolates values", () => {
    expect(interpolate("Page {page} of {total}", { page: 2, total: 5 })).toBe("Page 2 of 5");
    expect(interpolate("Hello {name}", {})).toBe("Hello {name}");
  });
  it("translates per locale", () => {
    expect(createTranslator("en")("nav.items.settings")).toBe("Settings");
    expect(createTranslator("te")("nav.items.settings")).toBe("సెట్టింగ్‌లు");
    expect(createTranslator("hi")("nav.items.settings")).toBe("सेटिंग्स");
  });
  it("returns the key for unknown keys", () => {
    const t = createTranslator("en") as (k: string) => string;
    expect(t("does.not.exist")).toBe("does.not.exist");
  });
  it("looks up nested keys safely", () => {
    expect(lookup(dictionaries.en, "app.name")).toBe("Laptop Service Center");
    expect(lookup(dictionaries.en, "app")).toBeUndefined();
  });
  it("resolves unknown locales to English", () => {
    expect(resolveLocale("fr")).toBe("en");
    expect(resolveLocale("te")).toBe("te");
  });
});
