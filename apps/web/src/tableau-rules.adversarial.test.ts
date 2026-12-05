// The Maison tab's « Tableau » (ADR-0053, point 5): numbers only from a
// tableau the ronde judged fresh under a ronde still passing — « périmé »,
// « illisible », « absent » or unknown said in their place, NEVER zeros;
// « au moins » when a run's cost is unknown; the estimated part said; nine
// bars, the oldest first; an unknown status counted apart; the house's
// verdicts as alerts, with the command that reads their motifs, no sudo.
import { describe, expect, it } from "vitest";
import type { BackupView } from "./api.ts";
import type {
  PeriodCosts,
  TableauMachineView,
  TableauNumbers,
  TableauView,
} from "./tableau-api.ts";
import { dollars, TABLEAU_COMMAND, tableauBlock } from "./tableau-rules.ts";

const NOW = 1_794_679_300_000;
const MIN = 60_000;
const week = (cout: number, more: Partial<PeriodCosts> = {}): PeriodCosts => ({
  cout,
  estime: 0,
  inconnus: 0,
  runs: 10,
  echecs: 0,
  ...more,
});
const NUMBERS: TableauNumbers = {
  costs: {
    s0: week(1234, { estime: 300 }),
    s1: week(5000, { inconnus: 2 }),
    s2: week(2500),
    s3: week(0),
    s4: week(100),
    s5: week(100),
    s6: week(100),
    s7: week(100),
    s8: week(4000),
    mois: week(9999, { estime: 1, inconnus: 1 }),
  },
  tickets: { backlog: 4, todo: 3, in_progress: 2, in_review: 1, blocked: 0, autre: 2, fermes: 6 },
};
const alert = (source: string, judgment: BackupView["judgment"]): BackupView => ({
  source,
  judgment,
  verdict: judgment === "sain" ? "SAIN" : judgment === "malade" ? "MALADE" : null,
  at: judgment === "sain" || judgment === "malade" ? NOW - 60 * MIN : null,
  since: judgment === "malade" ? NOW - 60 * MIN : null,
  motifs: judgment === "malade" ? 2 : judgment === "sain" ? 0 : null,
});
const ALERTS = [alert("maison", "sain"), alert("maison-purge-tickets", "malade")];
const house = (
  tableau: Extract<TableauMachineView, { read: "ok" }>["tableau"],
  alerts: readonly BackupView[] | null = ALERTS,
): TableauMachineView => ({ name: "maison", read: "ok", tableau, alerts });
const view = (machines: TableauMachineView[], stale = false): TableauView => ({
  ronde: "ok",
  config: "ok",
  at: NOW,
  stale,
  machines,
});
const fresh = house({ judgment: "sain", at: NOW - 12 * MIN, numbers: NUMBERS });
const card = (v: TableauView) => tableauBlock(v, NOW).cards[0];
/** What the card would show as numbers, as text: never a zero in place of one. */
const shown = (v: TableauView) => JSON.stringify([card(v)?.costs, card(v)?.tickets]);

describe("a fresh tableau", () => {
  it("its three costs in dollars, the estimated part said, « au moins » with runs unknown", () => {
    expect(card(view([fresh]))?.costs?.lines).toEqual([
      { label: "Cette semaine", amount: dollars(1234), estimated: `dont ${dollars(300)} estimés` },
      { label: "La semaine dernière", amount: `au moins ${dollars(5000)}`, estimated: null },
      {
        label: "Ce mois",
        amount: `au moins ${dollars(9999)}`,
        estimated: `dont ${dollars(1)} estimés`,
      },
    ]);
    expect(dollars(1234)).toMatch(/^12,34\s\$$/);
    expect(dollars(999_999_999_999)).toMatch(/^9\D999\D999\D999,99\s\$$/);
  });

  it("nine bars, the oldest first, against the dearest week; a week at zero is a zero bar", () => {
    const bars = card(view([fresh]))?.costs?.bars ?? [];
    expect(bars.map((b) => b.label)).toEqual([
      "-8",
      "-7",
      "-6",
      "-5",
      "-4",
      "-3",
      "-2",
      "-1",
      "en cours",
    ]);
    expect(bars.map((b) => b.percent)).toEqual([80, 2, 2, 2, 2, 0, 50, 100, 25]);
    expect(bars[7]?.amount).toBe(`au moins ${dollars(5000)}`);
  });

  it("a week at one cent beside a dear one: a bar of 1 %, never as flat as a week at zero", () => {
    const costs = { ...NUMBERS.costs, s8: week(100_000), s1: week(1), s3: week(0) };
    const bars = card(view([house({ judgment: "sain", at: NOW, numbers: { ...NUMBERS, costs } })]))
      ?.costs?.bars;
    expect(bars?.find((b) => b.label === "-1")?.percent).toBe(1);
    expect(bars?.find((b) => b.label === "-3")?.percent).toBe(0);
    expect(bars?.find((b) => b.label === "-8")?.percent).toBe(100);
  });

  it("nine weeks at zero: bars at zero, no division by zero", () => {
    const zero = Object.fromEntries(Object.keys(NUMBERS.costs).map((k) => [k, week(0)]));
    const c = card(
      view([house({ judgment: "sain", at: NOW, numbers: { ...NUMBERS, costs: zero as never } })]),
    );
    expect(c?.costs?.bars.every((b) => b.percent === 0)).toBe(true);
  });

  it("tickets by open status, closed since Monday, an unknown status apart", () => {
    expect(card(view([fresh]))?.tickets).toEqual({
      open: [
        { label: "en réserve", count: 4 },
        { label: "à faire", count: 3 },
        { label: "en cours", count: 2 },
        { label: "en relecture", count: 1 },
        { label: "bloqués", count: 0 },
      ],
      other: 2,
      closed: 6,
    });
  });

  it("its age; no command when all is well", () => {
    expect(card(view([fresh]))).toMatchObject({
      tone: "bon",
      status: "à jour, calculé il y a 12 min",
      command: null,
    });
  });

  it("the house's verdicts as alerts: the purge ill gives the command for its motifs, without sudo", () => {
    const alerts = card(view([fresh]))?.alerts ?? [];
    expect(alerts.map((a) => [a.source, a.tone])).toEqual([
      ["maison", "bon"],
      ["maison-purge-tickets", "mauvais"],
    ]);
    expect(alerts[1]?.command).toBe("cat /var/lib/maison-purge-tickets/verdict");
    expect(alerts[1]?.words).toMatch(/^MALADE/);
  });
});

describe("never numbers that are not today's", () => {
  it.each([
    [
      "périmé",
      { judgment: "perime", at: NOW - 4 * 60 * MIN, numbers: null },
      /^périmé : le dernier a été calculé il y a 4 h/,
    ],
    ["daté du futur", { judgment: "futur", at: NOW + 60 * MIN, numbers: null }, /^daté du futur/],
    ["illisible", { judgment: "illisible", at: null, numbers: null }, /^illisible/],
    ["absent", { judgment: "absent", at: null, numbers: null }, /^absent/],
  ] as const)("%s: said in place of the numbers, never zeros", (_what, tableau, words) => {
    const c = card(view([house(tableau)]));
    expect(c?.status).toMatch(words);
    expect(c?.costs).toBeNull();
    expect(c?.tickets).toBeNull();
    expect(shown(view([house(tableau)]))).not.toMatch(/0,00|"count":0/);
    expect(c?.tone).not.toBe("bon");
  });

  it("stale, unreadable or from the future: the command that reads it on the machine", () => {
    for (const judgment of ["perime", "futur"] as const) {
      expect(card(view([house({ judgment, at: NOW, numbers: null })]))?.command).toBe(
        TABLEAU_COMMAND,
      );
    }
    expect(card(view([house({ judgment: "illisible", at: null, numbers: null })]))?.command).toBe(
      TABLEAU_COMMAND,
    );
  });

  it("a ronde too old: a fresh tableau shown without its numbers, every alert unknown", () => {
    const b = tableauBlock(view([fresh], true), NOW);
    expect(b.note).toMatch(/trop ancienne/);
    expect(b.cards[0]).toMatchObject({
      tone: "inconnu",
      status: "périmé : la ronde ne passe plus",
      costs: null,
      tickets: null,
    });
    expect(b.cards[0]?.alerts.every((a) => a.tone === "inconnu")).toBe(true);
  });

  it.each(["absente", "illisible"] as const)("the ronde's file %s: said, no card", (ronde) => {
    expect(
      tableauBlock({ ronde, config: "absent", at: null, stale: false, machines: [] }, NOW),
    ).toEqual({
      note: "La ronde n'est pas lue : le tableau de la maison est inconnu.",
      cards: [],
    });
  });

  it("a machine of the house unread: unknown, no number, its alerts unknown", () => {
    expect(card(view([{ name: "maison", read: "injoignable" }]))).toMatchObject({
      tone: "inconnu",
      costs: null,
      tickets: null,
      alerts: [],
      alertsNote: "inconnues : le bulletin n'a pas été lu",
    });
  });

  it.each([
    ["illisible", /^Configuration illisible \(parc\.local\.toml\)/],
    ["absent", /^Configuration absente \(parc\.local\.toml\)/],
  ] as const)("parc.local.toml %s: said, never « no machine of the house »", (config, words) => {
    const b = tableauBlock({ ...view([]), config }, NOW);
    expect(b.note).toMatch(words);
    expect(b.note).not.toMatch(/Aucune machine/);
    expect(b.cards).toEqual([]);
  });

  it("no machine of the house: said, never an empty block taken for calm", () => {
    expect(tableauBlock(view([]), NOW).note).toMatch(/^Aucune machine de la maison/);
  });

  it("a bulletin reciting no verdict: alerts said unknown, never « none »", () => {
    expect(
      card(view([house({ judgment: "absent", at: null, numbers: null }, null)]))?.alertsNote,
    ).toMatch(/^non récitées/);
  });

  it("a judgment the page does not know: unknown, no number", () => {
    const c = card(view([house({ judgment: "frais", at: NOW, numbers: NUMBERS } as never)]));
    expect(c).toMatchObject({
      tone: "inconnu",
      status: "état inconnu",
      costs: null,
      tickets: null,
    });
  });
});
