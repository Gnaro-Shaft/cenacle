// ADR-0053, points 1 and 2, on the Mac's side: the bulletin's version 4 and
// the house's tableau it recites. Read strictly — a key missing, a key of
// another form, a number out of shape, a tableau in a bulletin of version 1
// to 3 — the whole bulletin unreadable, never a tableau half read, never a
// number taken as zero. Versions 1 to 3 still read. Host names fictional.
import { describe, expect, it } from "vitest";
import { BulletinError, MAX_BULLETIN, parseBulletin } from "./bulletin.ts";
import { TABLEAU_NUMBER_KEYS } from "./bulletin-tableau.ts";

const INSTANT = 1_796_400_000;
const HEAD = ["bulletin=1", "hote=maison-vm", `instant=${INSTANT + 60}`];
const V2 = [
  "redemarrage=non",
  "maj.total=0",
  "maj.securite=0",
  "services.a_relancer=0",
  "ports=tcp/22",
];
/**
 * Each number its rank in the list, so that a key swapped would show; the
 * costs and the runs raised by 500 000, so that the numbers hold together
 * (estime <= cout, inconnus and echecs <= runs) as the house writes them.
 */
const RAISED = /^(cout|runs)\./;
const tableauLines = (): string[] => [
  `tableau.instant=${INSTANT}`,
  ...TABLEAU_NUMBER_KEYS.map((k, i) => `tableau.${k}=${(RAISED.test(k) ? 500_000 : 0) + i * 1000}`),
];
const bulletin = (version: number, ...rest: string[]) =>
  [...HEAD, `version=${version}`, ...(version >= 2 ? V2 : []), ...rest, "fin=1"].join("\n");
const V4 = (lines = tableauLines()) => bulletin(4, ...lines);
const swap = (key: string, value: string) =>
  tableauLines().map((l) => (l.startsWith(`tableau.${key}=`) ? `tableau.${key}=${value}` : l));

describe("version 4: the house's tableau", () => {
  it("read whole: its instant, its 50 costs and its 7 tickets, each at its place", () => {
    const b = parseBulletin(V4());
    expect(b.version).toBe(4);
    expect(b.tableau?.read).toBe("ok");
    if (b.tableau?.read !== "ok") return;
    expect(b.tableau.at).toBe(INSTANT * 1000);
    expect(TABLEAU_NUMBER_KEYS).toHaveLength(57);
    expect(b.tableau.numbers.costs.s0).toEqual({
      cout: 500_000,
      estime: 1000,
      inconnus: 2000,
      runs: 503_000,
      echecs: 4000,
    });
    expect(b.tableau.numbers.costs.mois.echecs).toBe(49_000);
    expect(b.tableau.numbers.tickets).toEqual({
      backlog: 50_000,
      todo: 51_000,
      in_progress: 52_000,
      in_review: 53_000,
      blocked: 54_000,
      autre: 55_000,
      fermes: 56_000,
    });
  });

  it("twelve digits, the largest the bulletin says, read; and the whole stays small", () => {
    const b = parseBulletin(V4(swap("cout.mois", "999999999999")));
    expect(b.tableau?.read === "ok" && b.tableau.numbers.costs.mois.cout).toBe(999_999_999_999);
    expect(V4().length).toBeLessThan(MAX_BULLETIN / 4);
  });

  it("version 4 without a tableau: none, and its backups still read", () => {
    const b = parseBulletin(
      bulletin(
        4,
        "sauvegarde.maison-purge-tickets.verdict=MALADE",
        `sauvegarde.maison-purge-tickets.instant=${INSTANT}`,
        `sauvegarde.maison-purge-tickets.depuis=${INSTANT}`,
        "sauvegarde.maison-purge-tickets.motifs=2",
      ),
    );
    expect(b.tableau).toBeNull();
    expect(b.backups).toEqual([
      {
        source: "maison-purge-tickets",
        read: "ok",
        verdict: "MALADE",
        at: INSTANT * 1000,
        since: INSTANT * 1000,
        motifs: 2,
      },
    ]);
  });

  it("said unreadable by the server: unreadable, and no number with it", () => {
    expect(parseBulletin(V4(["tableau.lecture=illisible"])).tableau).toEqual({ read: "illisible" });
  });

  it.each([
    ["lecture with a number", ["tableau.lecture=illisible", "tableau.cout.s0=1"]],
    ["lecture with the whole tableau", ["tableau.lecture=illisible", ...tableauLines()]],
    ["lecture another word", ["tableau.lecture=ok"]],
    ["a key missing", tableauLines().slice(0, -1)],
    ["the instant missing", tableauLines().slice(1)],
    ["only the instant", [`tableau.instant=${INSTANT}`]],
    ["a key of another form", [...tableauLines(), "tableau.cout.s9=1"]],
    ["a status the reader does not know", [...tableauLines(), "tableau.tickets.done=1"]],
    ["a key said twice", [...tableauLines(), "tableau.tickets.todo=3"]],
    ["a negative number", swap("estime.s2", "-1")],
    ["a decimal number", swap("cout.s0", "12.5")],
    ["thirteen digits", swap("cout.mois", "1000000000000")],
    ["a leading zero", swap("runs.s4", "007")],
    ["a sign", swap("runs.s4", "+7")],
    ["an empty value", swap("tickets.autre", "")],
    ["a space in the number", swap("tickets.fermes", "1 000")],
    ["an instant of zero", swap("instant", "0")],
    ["an instant of twelve digits", swap("instant", "179640000000")],
  ])("%s: the whole bulletin unreadable", (_what, lines) => {
    expect(() => parseBulletin(V4(lines))).toThrow(BulletinError);
  });

  it.each([
    ["an estimated part above its cost", swap("estime.s3", "999999")],
    ["more runs of unknown cost than runs", swap("inconnus.mois", "999999999")],
    ["more failed runs than runs", swap("echecs.s0", "503001")],
  ])("%s: numbers that do not hold together, the whole bulletin unreadable", (_what, lines) => {
    expect(() => parseBulletin(V4(lines))).toThrow(/numbers that do not hold together/);
  });

  it("at the edge: the estimated part the whole cost, every run unknown and failed — read", () => {
    const edge = tableauLines().map((l) =>
      l.replace(/^tableau\.(estime|inconnus|echecs)\.s2=.*/, (_m, f: string) =>
        f === "estime" ? "tableau.estime.s2=510000" : `tableau.${f}.s2=513000`,
      ),
    );
    const b = parseBulletin(V4(edge));
    expect(b.tableau?.read === "ok" && b.tableau.numbers.costs.s2).toEqual({
      cout: 510_000,
      estime: 510_000,
      inconnus: 513_000,
      runs: 513_000,
      echecs: 513_000,
    });
  });

  it.each([1, 2, 3])("a tableau key in a version %i bulletin: unreadable", (version) => {
    for (const line of [
      `tableau.instant=${INSTANT}`,
      "tableau.lecture=illisible",
      "tableau.cout.s0=1",
    ]) {
      expect(() => parseBulletin(bulletin(version, line))).toThrow(BulletinError);
    }
  });

  it("a version 5 is not read", () => {
    expect(() => parseBulletin(bulletin(5))).toThrow(/unknown version/);
  });
});

describe("versions 1 to 3 still read, as before", () => {
  it.each([1, 2, 3])("version %i: no tableau, and what it knows", (version) => {
    const b = parseBulletin(bulletin(version));
    expect(b.version).toBe(version);
    expect(b.tableau).toBeNull();
    expect(b.health === null).toBe(version === 1);
    expect(b.backups === null).toBe(version < 3);
  });

  it("a version 4 key of the backups in version 2: still refused", () => {
    expect(() =>
      parseBulletin(bulletin(2, "sauvegarde.maison-purge-tickets.lecture=illisible")),
    ).toThrow(/version 3 key in a version 2/);
  });
});
