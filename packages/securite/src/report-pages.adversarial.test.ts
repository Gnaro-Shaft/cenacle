// Messages too long for Telegram (ADR-0054): cut into pages, no finding split
// nor lost in silence. A page only claims the findings it really names; past
// the last page the rest is counted and claimed by nobody. The AI notice goes
// with every page. On 2026-12-14, ten findings of a review were counted only.
import { describe, expect, it } from "vitest";
import { AI_NOTICE, formatDaily, formatWeekly, type ReportFinding } from "./report.ts";
import { MAX_PAGES, paginate, TELEGRAM_MAX } from "./report-pages.ts";

const NOW = new Date("2026-12-14T06:30:00Z");
const finding = (id: number, over: Partial<ReportFinding> = {}): ReportFinding => ({
  id,
  type: "firewall_off",
  target: "mac",
  occurrence: "off",
  severity: "moyen",
  title: `Constat numéro ${id}`,
  params: {},
  firstSeen: new Date("2026-12-10T05:30:00Z"),
  ...over,
});
const many = (n: number, over: Partial<ReportFinding> = {}) =>
  Array.from({ length: n }, (_, i) => finding(i + 1, over));
const named = (text: string) =>
  [...text.matchAll(/(?:Constat|constat) n°(\d+)/g)].map((m) => Number(m[1]));

describe("a review as long as the one of 14 December", () => {
  const pages = formatWeekly({
    date: NOW,
    open: many(20),
    accepted: [21, 22, 23].map((id) => ({ ...finding(id), reason: "voulu", acceptedAt: NOW })),
  });

  it("names all 23, over several messages, each within the limit", () => {
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flatMap((p) => named(p.text))).toEqual(many(23).map((f) => f.id));
    for (const p of pages) expect(p.text.length).toBeLessThanOrEqual(TELEGRAM_MAX);
    expect(pages.some((p) => p.text.includes("sans place ici"))).toBe(false);
  });

  it("each page claims exactly the findings it names, and carries its number and the hint", () => {
    pages.forEach((p, i) => {
      expect(p.ids).toEqual(named(p.text));
      expect(p.text).toMatch(/^🛡 Bilan sécurité de la semaine/);
      expect(p.text.split("\n")[0]).toContain(`(${i + 1}/${pages.length})`);
      expect(p.text).toMatch(/accepter <n°>/);
    });
  });
});

describe("limits", () => {
  it("a short message is one page, without a number", () => {
    const [page, ...others] = formatDaily({
      date: NOW,
      opened: [finding(1)],
      resolved: [finding(2)],
      openTotal: 1,
    });
    expect(others).toEqual([]);
    expect(page?.text.split("\n")[0]).not.toMatch(/\(\d/);
    expect(page?.ids).toEqual([1, 2]);
  });

  it("a flood: MAX_PAGES messages at most; the left-out are counted and claimed by nobody", () => {
    const pages = formatDaily({
      date: NOW,
      opened: many(200, { title: `Constat ${"t".repeat(250)}`, comment: "c".repeat(390) }),
      resolved: [],
      openTotal: 200,
    });
    expect(pages).toHaveLength(MAX_PAGES);
    const claimed = pages.flatMap((p) => p.ids);
    expect(pages.flatMap((p) => named(p.text))).toEqual(claimed);
    const left = Number(/\+ (\d+) autre\(s\)/.exec(pages.at(-1)?.text ?? "")?.[1]);
    expect(claimed.length + left).toBe(200);
    for (const p of pages) {
      expect(p.text.length).toBeLessThanOrEqual(TELEGRAM_MAX);
      expect(p.text.endsWith(AI_NOTICE)).toBe(true);
    }
  });

  it("one block longer than a whole message: cut, said, never blocking the next ones", () => {
    const pages = formatDaily({
      date: NOW,
      opened: [finding(1, { title: "é🛡".repeat(4000) }), finding(2)],
      resolved: [],
      openTotal: 2,
    });
    expect(pages.flatMap((p) => p.ids)).toEqual([1, 2]);
    for (const p of pages) {
      expect(p.text.length).toBeLessThanOrEqual(TELEGRAM_MAX);
      // No half emoji: it would throw here.
      expect(() => encodeURIComponent(p.text)).not.toThrow();
    }
  });

  it("every length around the limit: within it, nothing lost", () => {
    for (let size = 1900; size <= 2100; size += 1) {
      const blocks = [1, 2, 3].map((id) => ({ id, text: "x".repeat(size) }));
      const pages = paginate("Titre\nintro", blocks, ["pied"]);
      expect(pages.flatMap((p) => p.ids)).toEqual([1, 2, 3]);
      for (const p of pages) expect(p.text.length).toBeLessThanOrEqual(TELEGRAM_MAX);
    }
  });

  it("full to the last character, number and count included: still within the limit", () => {
    for (let size = 20; size <= 60; size += 1) {
      const blocks = Array.from({ length: 900 }, (_, i) => ({ id: i, text: "x".repeat(size) }));
      const pages = paginate("T".repeat(300), blocks, ["pied"]);
      expect(pages).toHaveLength(MAX_PAGES);
      expect(pages.at(-1)?.text).toMatch(/\+ \d+ autre\(s\)/);
      for (const p of pages) expect(p.text.length).toBeLessThanOrEqual(TELEGRAM_MAX);
    }
  });

  it("a block that is no finding (the trust record) is claimed by nobody", () => {
    expect(paginate("Titre", [{ id: null, text: "carnet" }], [])).toEqual([
      { text: "Titre\n\ncarnet", ids: [] },
    ]);
  });
});
