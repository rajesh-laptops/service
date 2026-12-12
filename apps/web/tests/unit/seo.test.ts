import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/public/blog", () => ({ loadBlogPosts: async () => ({ posts: [] }) }));
vi.mock("@/lib/public/laptops", () => ({ loadCatalogue: async () => ({ failed: true }) }));

const APP = join(__dirname, "../../src/app");

describe("robots.txt", () => {
  it("allows public pages, blocks private portals and links the sitemap", async () => {
    const { default: robots } = await import("@/app/robots");
    const r = robots();
    const rule = Array.isArray(r.rules) ? r.rules[0]! : r.rules;
    expect(rule.allow).toBe("/");
    for (const p of ["/admin", "/staff", "/dealer", "/api/", "/login", "/setup"]) expect(rule.disallow).toContain(p);
    expect(r.sitemap).toMatch(/\/sitemap\.xml$/);
  });
});

describe("sitemap.xml", () => {
  it("lists the Karimnagar landing page, every service and brand page, and no private routes", async () => {
    const { default: sitemap } = await import("@/app/sitemap");
    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls.some((u) => u.endsWith("/laptop-repair-karimnagar"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/services/chip-level-motherboard-repair"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/brands/dell"))).toBe(true);
    expect(urls.some((u) => /\/(admin|staff|dealer|api|login)(\/|$)/.test(u))).toBe(false);
    expect(new Set(urls).size).toBe(urls.length);
    expect(entries.find((e) => e.url.endsWith("/laptop-repair-karimnagar"))!.priority).toBeGreaterThanOrEqual(0.9);
  });
});

describe("canonical URLs", () => {
  it("the root layout does not force one canonical on every page", () => {
    expect(readFileSync(join(APP, "layout.tsx"), "utf8")).not.toMatch(/canonical:\s*"\/"/);
  });

  it("every indexable public page declares its own canonical", () => {
    const missing: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (name === "page.tsx") {
          const s = readFileSync(p, "utf8");
          if (/index:\s*false/.test(s) || /[rR]edirect\(/.test(s) || /laptops\/\[slug\]|blog\/\[slug\]|category/.test(p)) continue;
          if (!/canonical/.test(s)) missing.push(p.replace(APP, ""));
        }
      }
    };
    walk(join(APP, "(public)"));
    expect(missing).toEqual([]);
  });

  it("the Karimnagar page targets the local search terms", async () => {
    const mod = await import("@/app/(public)/laptop-repair-karimnagar/page");
    const m = mod.metadata;
    expect(m.alternates?.canonical).toBe("/laptop-repair-karimnagar");
    expect(JSON.stringify(m.title)).toMatch(/Laptop Repair in Karimnagar/);
    expect(String(m.description)).toMatch(/Karimnagar/);
    expect(String(m.description).length).toBeLessThanOrEqual(170);
  }, 20_000);
});
