// ADR-0053, points 3, 4, 6 and 7, on the Mac's side: the ronde's judgment of
// the house's tableau — 3 hours sharp still fresh, a second more stale, 5
// minutes ahead the most it forgives — and NEVER a finding for it; the
// ronde's file, a tableau per machine at most, read back strictly, never the
// numbers of a stale tableau kept; the house's ticket purge, a ninth source
// of medium severity, read by hand without sudo. Host names fictional.
import { describe, expect, it } from "vitest";
import type { Bulletin } from "./bulletin.ts";
import { type BackupSource, type BackupState, SOURCE_FACTS } from "./bulletin-backups.ts";
import { TABLEAU_FIELDS, TABLEAU_PERIODS, type TableauNumbers } from "./bulletin-tableau.ts";
import { fixFor } from "./catalogue.ts";
import { classifyMotif, VERDICT_MOTIF } from "./parse-legion.ts";
import { BACKUP_STALE_MS, backupMotifs } from "./ronde-backups.ts";
import {
  measuresOnly,
  parseRondeBulletins,
  type RondeBulletins,
  rondeBulletinsText,
} from "./ronde-bulletins.ts";
import { judge, type MachineExpectation } from "./ronde-rules.ts";
import {
  type FileTableau,
  judgeTableau,
  TABLEAU_FUTURE_MS,
  TABLEAU_STALE_MS,
} from "./ronde-tableau.ts";

const NOW = 1_794_679_266_000;
const HOUR = 3_600_000;
const NUMBERS: TableauNumbers = {
  costs: Object.fromEntries(
    TABLEAU_PERIODS.map((p, i) => [
      p,
      // Costs and runs raised by 100: the numbers hold together, as the house writes them.
      Object.fromEntries(
        TABLEAU_FIELDS.map((f, j) => [f, i * 10 + j + (f === "cout" || f === "runs" ? 100 : 0)]),
      ),
    ]),
  ) as unknown as TableauNumbers["costs"],
  tickets: { backlog: 1, todo: 2, in_progress: 3, in_review: 4, blocked: 5, autre: 0, fermes: 7 },
};
const bulletin = (tableau: Bulletin["tableau"], backups: BackupState[] = []): Bulletin => ({
  version: 4,
  host: "maison-vm",
  at: NOW,
  uptimeSeconds: 1000,
  load: [10, 10, 10],
  cpus: 2,
  memory: { total: 1000, available: 500 },
  disks: [{ mount: "/", percent: 41, kilobytes: 1000 }],
  health: {
    rebootRequired: false,
    updates: { total: 0, security: 0 },
    servicesToRestart: 0,
    cluster: null,
    ports: [{ scope: "autre", protocol: "tcp", port: 22 }],
  },
  backups,
  tableau,
});
const aged = (ageMs: number) => bulletin({ read: "ok", at: NOW - ageMs, numbers: NUMBERS });
const HOUSE = ["maison", "maison-purge-tickets"] as const;

describe("the tableau's age, against the bulletin's instant", () => {
  it("3 hours sharp: still fresh, its numbers kept", () => {
    expect(judgeTableau(aged(TABLEAU_STALE_MS), [...HOUSE])).toEqual({
      judgment: "sain",
      at: NOW - 3 * HOUR,
      numbers: NUMBERS,
    });
  });

  it("3 hours and a second: stale, its date kept, never its numbers", () => {
    expect(judgeTableau(aged(TABLEAU_STALE_MS + 1000), [...HOUSE])).toEqual({
      judgment: "perime",
      at: NOW - 3 * HOUR - 1000,
      numbers: null,
    });
  });

  it("5 minutes ahead forgiven; a second more, from the future", () => {
    expect(judgeTableau(aged(-TABLEAU_FUTURE_MS), [])?.judgment).toBe("sain");
    expect(judgeTableau(aged(-TABLEAU_FUTURE_MS - 1000), [])).toEqual({
      judgment: "futur",
      at: NOW + TABLEAU_FUTURE_MS + 1000,
      numbers: null,
    });
  });

  it("said unreadable by the bulletin: unreadable, no date, no number", () => {
    expect(judgeTableau(bulletin({ read: "illisible" }), [])).toEqual({
      judgment: "illisible",
      at: null,
      numbers: null,
    });
  });

  it("absent where the house is declared; nothing at all elsewhere", () => {
    for (const declared of [
      ["maison"],
      ["maison-magasin"],
      ["copie-dumps", "maison-purge-tickets"],
    ]) {
      expect(judgeTableau(bulletin(null), declared as never)).toEqual({
        judgment: "absent",
        at: null,
        numbers: null,
      });
    }
    expect(judgeTableau(bulletin(null), [])).toBeNull();
    expect(judgeTableau(bulletin(null), ["copie-dumps", "myriade-base"])).toBeNull();
  });

  it("no finding, ever: a stale, unreadable or absent tableau leaves the verdict as it was", () => {
    const expect_: MachineExpectation = {
      hostname: "maison-vm",
      ports: ["tcp/22"],
      diskWarn: 80,
      diskAlarm: 90,
      backups: [],
    } as unknown as MachineExpectation;
    const healthy = judge("maison", bulletin(null), expect_, NOW);
    for (const t of [
      { read: "illisible" } as const,
      { read: "ok", at: NOW - 30 * 24 * HOUR, numbers: NUMBERS } as const,
      { read: "ok", at: NOW + 24 * HOUR, numbers: NUMBERS } as const,
    ]) {
      expect(judge("maison", bulletin(t), expect_, NOW)).toEqual(healthy);
    }
    expect(backupMotifs(aged(30 * 24 * HOUR), [])).toEqual([]);
  });
});

describe("in the ronde's file, written then read back", () => {
  const machine = (tableau: unknown, declared: string[] = [...HOUSE]) => ({
    name: "maison",
    read: "ok",
    bulletin: measuresOnly(aged(HOUR)),
    declared,
    // A bulletin reciting no backup: only the tableau is on trial here.
    backups: null,
    tableau,
  });
  const file = (...machines: unknown[]) => JSON.stringify({ at: NOW, config: "ok", machines });
  const fresh = judgeTableau(aged(HOUR), [...HOUSE]);

  it("as written, to the number; one tableau per machine", () => {
    const parsed: RondeBulletins = parseRondeBulletins(file(machine(fresh)));
    expect(parsed.machines[0]).toMatchObject({ tableau: fresh });
    for (const t of ["perime", "futur"]) {
      expect(() =>
        parseRondeBulletins(file(machine({ judgment: t, at: NOW, numbers: null }))),
      ).not.toThrow();
    }
  });

  it("numbers and fixed words only: no path, no name, no command", () => {
    const raw = file(machine(fresh));
    for (const word of ["/var/lib", "cat ", "sudo", "titre", "title"])
      expect(raw).not.toContain(word);
  });

  const out = (tableau: unknown, declared?: string[]) => () =>
    parseRondeBulletins(file(machine(tableau, declared)));
  const sain = (change: (n: Record<string, unknown>) => void) => {
    const n = JSON.parse(JSON.stringify(NUMBERS)) as Record<string, unknown>;
    change(n);
    return { judgment: "sain", at: NOW, numbers: n };
  };
  const costs = (n: Record<string, unknown>) => n.costs as Record<string, Record<string, unknown>>;
  const week = (n: Record<string, unknown>, p: string) => costs(n)[p] as Record<string, unknown>;

  it.each([
    ["two tableaux, as a list", [fresh, fresh]],
    ["no tableau where the house is declared", null],
    ["a word the ronde does not write", { judgment: "frais", at: NOW, numbers: null }],
    ["a stale tableau keeping its numbers", { judgment: "perime", at: NOW, numbers: NUMBERS }],
    [
      "a tableau from the future keeping its numbers",
      { judgment: "futur", at: NOW, numbers: NUMBERS },
    ],
    ["a fresh tableau without numbers", { judgment: "sain", at: NOW, numbers: null }],
    ["an unreadable one dated", { judgment: "illisible", at: NOW, numbers: null }],
    ["an absent one with numbers", { judgment: "absent", at: null, numbers: NUMBERS }],
    ["a key more", { ...(fresh as object), seen: 1 }],
    [
      "a number negative",
      sain((n) => {
        week(n, "s0").cout = -1;
      }),
    ],
    [
      "a number decimal",
      sain((n) => {
        week(n, "s3").estime = 1.5;
      }),
    ],
    [
      "a number as text",
      sain((n) => {
        week(n, "mois").runs = "4";
      }),
    ],
    [
      "a number of thirteen digits",
      sain((n) => {
        week(n, "s8").cout = 1e12;
      }),
    ],
    [
      "a week missing",
      sain((n) => {
        delete costs(n).s8;
      }),
    ],
    [
      "a week more",
      sain((n) => {
        costs(n).s9 = { ...week(n, "s8") };
      }),
    ],
    [
      "a field missing",
      sain((n) => {
        delete week(n, "s1").inconnus;
      }),
    ],
    [
      "a status more",
      sain((n) => {
        (n.tickets as Record<string, unknown>).done = 1;
      }),
    ],
    [
      "a status missing",
      sain((n) => {
        delete (n.tickets as Record<string, unknown>).autre;
      }),
    ],
  ])("%s: the whole file unreadable", (_what, tableau) => {
    expect(out(tableau)).toThrow(/unreadable ronde bulletins: tableau/);
  });

  it.each([
    ["an estimated part above its cost", "estime", "cout", 1],
    ["more runs of unknown cost than runs", "inconnus", "runs", 1],
    ["more failed runs than runs", "echecs", "runs", 1],
    ["at the edge, read", "echecs", "runs", 0],
  ] as const)("%s", (_what, part, whole, over) => {
    const t = sain((n) => {
      const w = week(n, "s5");
      w[part] = (w[whole] as number) + over;
    });
    if (over === 0) expect(out(t)).not.toThrow();
    else expect(out(t)).toThrow(/tableau numbers that do not hold together/);
  });

  it("absent where no house source is declared: unreadable; a tableau recited there, read", () => {
    expect(out({ judgment: "absent", at: null, numbers: null }, ["copie-dumps"])).toThrow(
      /tableau absent where none is expected/,
    );
    expect(out(fresh, ["copie-dumps"])).not.toThrow();
    // None to say: no key at all — null is a form the ronde never writes.
    expect(out(undefined, ["copie-dumps"])).not.toThrow();
    expect(out(null, ["copie-dumps"])).toThrow(/unreadable ronde bulletins: tableau/);
  });

  it("written as the ronde writes: the key left out where there is none, kept where there is", () => {
    const b = (tableau: FileTableau | null, declared: BackupSource[]): RondeBulletins => ({
      at: NOW,
      config: "ok",
      machines: [{ ...(machine(null, declared) as object), tableau } as never],
    });
    const none = rondeBulletinsText(b(null, ["copie-dumps"]));
    expect(none).not.toContain("tableau");
    expect(parseRondeBulletins(none)).toEqual(b(null, ["copie-dumps"]));
    const absent = b({ judgment: "absent", at: null, numbers: null }, [...HOUSE]);
    expect(parseRondeBulletins(rondeBulletinsText(absent))).toEqual(absent);
  });

  it("a file from before (no key): read where no house is declared; unreadable for the house's, until the ronde writes again", () => {
    const old = (declared?: string[]) => {
      const m = machine(fresh, declared) as Record<string, unknown>;
      delete m.tableau;
      return () => parseRondeBulletins(file(m));
    };
    expect(old(["copie-dumps"])).not.toThrow();
    expect(old(["copie-dumps"])().machines[0]).toMatchObject({ tableau: null });
    expect(old()).toThrow(/tableau missing/);
  });
});

describe("the house's ticket purge, a ninth source", () => {
  it("its facts: nightly, medium, its own name, read without sudo", () => {
    expect(SOURCE_FACTS["maison-purge-tickets"]).toEqual({
      path: "/var/lib/maison-purge-tickets/verdict",
      read: "cat /var/lib/maison-purge-tickets/verdict",
      name: "purge des tickets de la maison",
      rhythm: "nightly",
      severity: "moyen",
    });
    const fix = fixFor(
      { type: "sauvegarde", target: "maison-vm", occurrence: "maison-purge-tickets" },
      { host: "maison-vm", source: "maison-purge-tickets" },
    );
    expect(fix.command).toBe("cat /var/lib/maison-purge-tickets/verdict");
    expect(fix.command).not.toMatch(/sudo/);
  });

  it.each([
    ["MALADE", "purge des tickets de la maison MALADE"],
    ["illisible", "purge des tickets de la maison illisible"],
    ["sans verdict", "purge des tickets de la maison sans verdict"],
    ["sans verdict depuis 36 h", "purge des tickets de la maison sans verdict depuis 36 h"],
  ])(
    "« sauvegarde maison-purge-tickets %s »: its own title, of medium severity",
    (words, title) => {
      const motif = `sauvegarde maison-purge-tickets ${words}`;
      expect(motif).toMatch(VERDICT_MOTIF);
      expect(classifyMotif("maison-vm", motif)).toEqual([
        expect.objectContaining({
          type: "sauvegarde",
          occurrence: "maison-purge-tickets",
          severity: "moyen",
          title: `maison-vm : ${title}`,
        }),
      ]);
    },
  );

  it("36 hours sharp healthy, a second more stale; ill is ill", () => {
    const of = (ageMs: number, verdict: "SAIN" | "MALADE" = "SAIN") =>
      backupMotifs(
        bulletin(null, [
          {
            source: "maison-purge-tickets",
            read: "ok",
            verdict,
            at: NOW - ageMs,
            since: verdict === "MALADE" ? NOW - ageMs : null,
            motifs: verdict === "MALADE" ? 1 : 0,
          },
        ]),
        ["maison-purge-tickets"],
      );
    expect(of(BACKUP_STALE_MS)).toEqual([]);
    expect(of(BACKUP_STALE_MS + 1000)).toEqual([
      ["MALADE", "sauvegarde maison-purge-tickets sans verdict depuis 36 h"],
    ]);
    expect(of(HOUR, "MALADE")).toEqual([["MALADE", "sauvegarde maison-purge-tickets MALADE"]]);
    expect(backupMotifs(bulletin(null), ["maison-purge-tickets"])).toEqual([
      ["MALADE", "sauvegarde maison-purge-tickets sans verdict"],
    ]);
  });
});
