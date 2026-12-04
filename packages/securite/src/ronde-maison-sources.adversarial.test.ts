// ADR-0051: the house's nightly backup and the guard of its decision store,
// two more sources of the ronde — end to end on the Mac's side: the
// bulletin's lines, parc.local.toml, the judgment (36 hours, like Legion's
// nightly sources), the finding read back by the security agent (its own
// title, « eleve »), the second sighting that opens it, its catalogue entry
// (read without sudo). What it would never call SAIN: either source ill,
// missing, unreadable, 36 hours and a second old, or dated ahead; and an
// illness whose start the house keeps is never restarted by a new night.
// Host names here are fictional.
import { describe, expect, it } from "vitest";
import { type Bulletin, parseBulletin } from "./bulletin.ts";
import { type BackupSource, type BackupState, SOURCE_FACTS } from "./bulletin-backups.ts";
import { fixFor } from "./catalogue.ts";
import { DEBOUNCE_MINUTES, reconcile } from "./lifecycle.ts";
import { parseParkMachines } from "./park-machines.ts";
import { classifyMotif, parseLegionVerdict, VERDICT_MOTIF } from "./parse-legion.ts";
import { BACKUP_STALE_MS, backupMotifs } from "./ronde-backups.ts";
import { judge, type MachineExpectation } from "./ronde-rules.ts";
import { CENACLE_STALE_MS } from "./ronde-source.ts";
import { verdictText } from "./ronde-verdict.ts";

const NOW = 1_794_679_266_000;
const HOUR = 3_600_000;
const SOURCES = ["maison-sauvegarde", "maison-magasin"] as const;
const ok = (
  source: BackupSource,
  ageMs: number,
  verdict: "SAIN" | "MALADE" = "SAIN",
  motifs = 0,
): BackupState => ({
  source,
  read: "ok",
  verdict,
  at: NOW - ageMs,
  since: verdict === "MALADE" ? NOW - ageMs : null,
  motifs,
});
const healthy = (ageMs = HOUR) => SOURCES.map((s) => ok(s, ageMs));
const bulletin = (backups: readonly BackupState[] | null): Bulletin => ({
  version: 3,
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
  tableau: null,
});
const HOUSE: MachineExpectation = {
  hostname: "maison-vm",
  ports: ["tcp/22"],
  diskWarn: 80,
  diskAlert: 90,
  backups: [...SOURCES],
};
const text = (instant: number, ...lines: string[]) =>
  [
    "bulletin=1",
    "version=3",
    "hote=maison-vm",
    `instant=${instant}`,
    "redemarrage=non",
    ...lines,
    "fin=1",
  ].join("\n");

describe("the bulletin's lines for the house's backup and store", () => {
  it.each(SOURCES)("%s: read as any source, its motifs counted", (source) => {
    const b = parseBulletin(
      text(
        1794679266,
        `sauvegarde.${source}.verdict=MALADE`,
        `sauvegarde.${source}.instant=1794600000`,
        `sauvegarde.${source}.depuis=1794000000`,
        `sauvegarde.${source}.motifs=2`,
      ),
    );
    expect(b.backups).toEqual([
      {
        source,
        read: "ok",
        verdict: "MALADE",
        at: 1_794_600_000_000,
        since: 1_794_000_000_000,
        motifs: 2,
      },
    ]);
  });

  it.each(SOURCES)("%s said unreadable: read as unreadable, never a verdict", (source) => {
    const b = parseBulletin(text(1794679266, `sauvegarde.${source}.lecture=illisible`));
    expect(b.backups).toEqual([{ source, read: "illisible" }]);
  });

  const SAIN = [
    "sauvegarde.maison-magasin.verdict=SAIN",
    "sauvegarde.maison-magasin.instant=1794600000",
    "sauvegarde.maison-magasin.motifs=0",
  ];
  it.each([
    ["a name like it, but not it", "sauvegarde.maison-magasins.verdict=SAIN"],
    ["a field of Legion's sources", "sauvegarde.maison-magasin.gardes=7"],
    ["a motif's text", "sauvegarde.maison-magasin.motif=baux-recule"],
    ["a source of the house it does not know", "sauvegarde.maison-garde.verdict=SAIN"],
  ])("%s: the whole bulletin unreadable, never half read", (_what, line) => {
    expect(() => parseBulletin(text(1794679266, ...SAIN, line))).toThrow(
      /unknown key sauvegarde\./,
    );
  });

  it.each([
    ["half said, the instant missing", ["sauvegarde.maison-magasin.verdict=SAIN"]],
    [
      "ill after its instant",
      [
        "sauvegarde.maison-magasin.verdict=MALADE",
        "sauvegarde.maison-magasin.instant=1794600000",
        "sauvegarde.maison-magasin.depuis=1794600001",
        "sauvegarde.maison-magasin.motifs=1",
      ],
    ],
    ["unreadable said beside a verdict", [...SAIN, "sauvegarde.maison-magasin.lecture=illisible"]],
  ])("%s: the whole bulletin unreadable", (_what, lines) => {
    expect(() => parseBulletin(text(1794679266, ...lines))).toThrow(/maison-magasin/);
  });

  it("the base lines alone are read: each refusal above is the line's, never the fixture", () => {
    expect(parseBulletin(text(1794679266, ...SAIN)).backups?.length).toBe(1);
  });
});

describe("the ronde judges them by the night", () => {
  it("both SAIN, an hour old: the machine SAIN", () => {
    expect(judge("maison", bulletin(healthy()), HOUSE, NOW)).toEqual({
      state: "SAIN",
      motifs: [],
    });
  });

  it("exactly 36 hours old: still within", () => {
    expect(backupMotifs(bulletin(healthy(BACKUP_STALE_MS)), [...SOURCES])).toEqual([]);
  });

  const other = (s: BackupSource) => SOURCES.filter((x) => x !== s).map((x) => ok(x, HOUR));
  it.each(
    SOURCES.flatMap((s) => [
      [`${s} ill`, [ok(s, HOUR, "MALADE", 1), ...other(s)], `sauvegarde ${s} MALADE`],
      [
        `${s} 36 h and a second old`,
        [ok(s, BACKUP_STALE_MS + 1000), ...other(s)],
        `sauvegarde ${s} sans verdict depuis 36 h`,
      ],
      [`${s} absent from the machine`, other(s), `sauvegarde ${s} sans verdict`],
      [
        `${s} unreadable (a motif unknown, a forged line)`,
        [{ source: s, read: "illisible" }, ...other(s)],
        `sauvegarde ${s} illisible`,
      ],
      [`${s} dated ahead`, [ok(s, -6 * 60_000), ...other(s)], `sauvegarde ${s} datee du futur`],
    ]) as [string, BackupState[], string][],
  )("%s: MALADE, in fixed words", (_what, backups, motif) => {
    expect(judge("maison", bulletin(backups), HOUSE, NOW)).toEqual({
      state: "MALADE",
      motifs: [motif],
    });
  });

  it("recited but not declared: shown, never judged", () => {
    const bare = { ...HOUSE, backups: ["maison" as const] };
    const b = bulletin([ok("maison", HOUR), ok("maison-magasin", HOUR, "MALADE", 3)]);
    expect(judge("maison", b, bare, NOW)).toEqual({ state: "SAIN", motifs: [] });
  });

  it("the start of an illness the house keeps: the same from night to night, one finding", () => {
    const night = (instant: number) =>
      parseBulletin(
        text(
          instant,
          "sauvegarde.maison-sauvegarde.verdict=MALADE",
          `sauvegarde.maison-sauvegarde.instant=${instant - 60}`,
          "sauvegarde.maison-sauvegarde.depuis=1794500000",
          "sauvegarde.maison-sauvegarde.motifs=1",
        ),
      );
    const first = night(1794600000);
    const second = night(1794686400);
    const since = (b: Bulletin) => (b.backups?.[0]?.read === "ok" ? b.backups[0].since : null);
    expect(since(first)).toBe(1_794_500_000_000);
    expect(since(second)).toBe(since(first));
    const motifs = (b: Bulletin) => backupMotifs(b, ["maison-sauvegarde"]);
    expect(motifs(second)).toEqual(motifs(first));
    expect(motifs(first)).toEqual([["MALADE", "sauvegarde maison-sauvegarde MALADE"]]);
  });

  it("the weekly measure keeps its 8 days beside them", () => {
    expect(backupMotifs(bulletin([ok("maison", 7 * 24 * HOUR)]), ["maison"])).toEqual([]);
  });
});

describe("read back by the security agent", () => {
  it.each([
    ["sauvegarde maison-sauvegarde MALADE", "maison-sauvegarde", "sauvegarde de la maison MALADE"],
    [
      "sauvegarde maison-sauvegarde sans verdict depuis 36 h",
      "maison-sauvegarde",
      "sauvegarde de la maison sans verdict depuis 36 h",
    ],
    ["sauvegarde maison-magasin MALADE", "maison-magasin", "magasin de la maison MALADE"],
    ["sauvegarde maison-magasin illisible", "maison-magasin", "magasin de la maison illisible"],
    [
      "sauvegarde maison-magasin datee du futur",
      "maison-magasin",
      "magasin de la maison datée du futur",
    ],
  ])("« %s »: its own title, of high severity", (motif, source, title) => {
    expect(motif).toMatch(VERDICT_MOTIF);
    expect(classifyMotif("maison-vm", motif)).toEqual([
      expect.objectContaining({
        type: "sauvegarde",
        occurrence: source,
        severity: "eleve",
        title: `maison-vm : ${title}`,
      }),
    ]);
  });

  it("the weekly measure keeps its title and its severity", () => {
    expect(classifyMotif("maison-vm", "sauvegarde maison MALADE")).toEqual([
      expect.objectContaining({
        severity: "moyen",
        title: "maison-vm : mesure de la maison MALADE",
      }),
    ]);
  });

  it("the store MALADE opens a finding at the second sighting, never the first", () => {
    const raw = verdictText(
      [{ name: "maison-vm", state: "MALADE", motifs: ["sauvegarde maison-magasin MALADE"] }],
      Math.floor(NOW / 1000),
    );
    const observations = parseLegionVerdict(raw, NOW, CENACLE_STALE_MS);
    const results = [{ check: "legion_ronde", ran: true, observations }];
    const first = reconcile([], results, new Date(NOW));
    expect(first.insert.find((o) => o.occurrence === "maison-magasin")?.title).toBe(
      "maison-vm : magasin de la maison MALADE",
    );
    expect(first.promote).toEqual([]);
    const candidate = {
      id: 1,
      check: "legion_ronde",
      status: "candidat" as const,
      firstSeen: new Date(NOW),
      type: "sauvegarde",
      target: "maison-vm",
      occurrence: "maison-magasin",
    };
    expect(reconcile([candidate], results, new Date(NOW + 60_000)).promote).toEqual([]);
    const later = reconcile([candidate], results, new Date(NOW + DEBOUNCE_MINUTES * 60_000));
    expect(later.promote.map((p) => p.id)).toEqual([1]);
  });
});

describe("their catalogue entries, their declaration, their facts", () => {
  it.each(SOURCES)("%s: read by hand without sudo, at its own path", (source) => {
    const fix = fixFor(
      { type: "sauvegarde", target: "maison-vm", occurrence: source },
      { host: "maison-vm", source },
    );
    expect(fix.command).toBe(`cat /var/lib/${source}/verdict`);
    expect(fix.command).not.toMatch(/sudo/);
    expect(SOURCE_FACTS[source]).toMatchObject({
      path: `/var/lib/${source}/verdict`,
      rhythm: "nightly",
      severity: "eleve",
    });
  });

  const toml = (list: string) =>
    `known_hosts = "/k/kh"\n[[machine]]\nnom = "maison"\nadresse = "maison.exemple.test"\ncompte = "cenacle"\ncle = "/k/maison-bulletin"\nsauvegardes = ${list}\n`;
  it("declared in parc.local.toml beside the measure", () => {
    const list = '["maison", "maison-sauvegarde", "maison-magasin"]';
    expect(parseParkMachines(toml(list)).machines[0]?.expect.backups).toEqual([
      "maison",
      "maison-sauvegarde",
      "maison-magasin",
    ]);
  });

  it.each([
    '["maison-sauvegardes"]',
    '["maison_magasin"]',
    '["Maison-Magasin"]',
    '["maison-garde"]',
  ])("a look-alike (%s): refused", (list) => {
    expect(() => parseParkMachines(toml(list))).toThrow(/unknown backup source/);
  });
});
