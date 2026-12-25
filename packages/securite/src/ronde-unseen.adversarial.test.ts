// What a silent machine proves (ADR-0054): nothing. On 2026-12-17 three
// machines stopped answering and their open findings were told "resolved".
// The motifs come from the ronde's own functions, never from a copy: a word
// changed there breaks these tests. Host names are fictional.
import { describe, expect, it } from "vitest";
import type { Bulletin } from "./bulletin.ts";
import type { BackupSource } from "./bulletin-backups.ts";
import { fixFor } from "./catalogue.ts";
import { type ActiveFinding, reconcile } from "./lifecycle.ts";
import { classifyMotif, readVerdict } from "./parse-legion.ts";
import {
  failureVerdict,
  type HostVerdict,
  judge,
  type MachineExpectation,
  type RondeFailure,
} from "./ronde-rules.ts";
import { verdictText } from "./ronde-verdict.ts";
import type { CheckResult } from "./types.ts";

const NOW = Date.parse("2026-12-17T13:15:00Z");
const STALE = 20 * 60_000;
const expected: MachineExpectation = {
  hostname: "alpha-host",
  ports: ["tcp/22"],
  diskWarn: 80,
  diskAlert: 90,
  backups: ["copie-dumps" as BackupSource],
};
const healthy: Bulletin = {
  version: 3,
  host: "alpha-host",
  at: NOW,
  uptimeSeconds: 1,
  load: null,
  cpus: 1,
  memory: { total: 100, available: 50 },
  disks: [{ mount: "/", percent: 10, kilobytes: 1 }],
  health: {
    rebootRequired: false,
    updates: { total: 0, security: 0 },
    servicesToRestart: 0,
    cluster: null,
    ports: [{ scope: "autre", protocol: "tcp", port: 22 }],
  },
  backups: [
    { source: "copie-dumps", read: "ok", verdict: "SAIN", at: NOW, since: null, motifs: 0 },
  ] as unknown as Bulletin["backups"],
  tableau: null,
};
const without = (health: Partial<NonNullable<Bulletin["health"]>>, over: Partial<Bulletin> = {}) =>
  judge(
    "alpha",
    {
      ...healthy,
      health: { ...(healthy.health as NonNullable<Bulletin["health"]>), ...health },
      ...over,
    },
    expected,
    NOW,
  );

const TYPES = [
  "serveur_port",
  "serveur_port_absent",
  "serveur_disque",
  "serveur_maj_securite",
  "serveur_services",
  "serveur_quorum",
  "serveur_redemarrage",
  "sauvegarde",
  "serveur_autre",
];
/** One open finding of each kind, on alpha (ids 1…) and on beta (ids 101…). */
const open: ActiveFinding[] = ["alpha", "beta"].flatMap((target, h) =>
  TYPES.map((type, i) => ({
    id: h * 100 + i + 1,
    check: "legion_ronde",
    type,
    target,
    occurrence: "ancienne",
    status: "ouvert" as const,
    firstSeen: new Date(NOW - 86_400_000),
  })),
);
const round = (alpha: HostVerdict): CheckResult[] => {
  const text = verdictText(
    [
      { name: "alpha", ...alpha },
      { name: "beta", state: "SAIN", motifs: [] },
    ],
    NOW / 1000,
  );
  return [{ check: "legion_ronde", ran: true, ...readVerdict(text, NOW, STALE) }];
};
const resolvedOn = (target: string, results: CheckResult[], active = open) => {
  const { resolve } = reconcile(active, results, new Date(NOW));
  return active.filter((f) => f.target === target && resolve.includes(f.id)).map((f) => f.type);
};

describe("a machine that does not answer closes none of its findings", () => {
  const failures: [RondeFailure, number][] = [
    ["cle", 0],
    ["delai", 0],
    ["lancement", 0],
    ["ssh", 255],
    ["ssh", 1],
    ["illisible", 0],
  ];
  it.each(failures)(
    "%s (%i): alpha keeps all, beta, which answered, closes its own",
    (why, code) => {
      const results = round(failureVerdict("alpha", why, code));
      expect(resolvedOn("alpha", results)).toEqual([]);
      expect(resolvedOn("beta", results)).toEqual(TYPES);
    },
  );

  it("another machine's bulletin proves nothing either", () => {
    expect(resolvedOn("alpha", round(without({}, { host: "gamma" })))).toEqual([]);
  });

  it("a candidate is not dropped either, and an expiring kind does not expire", () => {
    const candidate = { ...(open[0] as ActiveFinding), status: "candidat" as const };
    const plan = reconcile([candidate], round(failureVerdict("alpha", "delai")), new Date(NOW));
    expect([plan.drop, plan.resolve, plan.expire]).toEqual([[], [], []]);
  });

  it("back and healthy: everything really gone is resolved, the silence too", () => {
    const [silence] = classifyMotif("alpha", failureVerdict("alpha", "delai").motifs[0] ?? "");
    const mute: ActiveFinding = {
      id: 50,
      check: "legion_ronde",
      status: "ouvert",
      firstSeen: new Date(NOW - 3_600_000),
      type: silence?.type ?? "",
      target: "alpha",
      occurrence: silence?.occurrence ?? "",
    };
    expect(resolvedOn("alpha", round(without({})), [...open, mute])).toEqual([
      ...TYPES,
      "serveur_autre",
    ]);
  });
});

describe("the silence itself", () => {
  const of = (why: RondeFailure, code = 0) =>
    classifyMotif("alpha", failureVerdict("alpha", why, code).motifs[0] ?? "")[0];

  it("one finding whatever the reason: cut off, then refused, it is the same one", () => {
    const all = [of("delai"), of("ssh", 255), of("ssh", 1), of("cle"), of("illisible")];
    expect(new Set(all.map((o) => `${o?.type} ${o?.occurrence}`)).size).toBe(1);
    expect(all.every((o) => o?.severity === "eleve")).toBe(true);
    expect(of("ssh", 255)?.title).toBe("alpha : ne répond pas à la ronde (injoignable)");
  });

  it("its advice is about the machine, and gives no command to run on it", () => {
    const o = of("delai");
    const fix = fixFor(o ?? { type: "", target: "", occurrence: "" }, o?.params);
    expect(fix.advice).toMatch(/allumée et joignable/);
    expect(fix.command).toBeNull();
  });

  it("a motif naming another machine is not this one's silence", () => {
    expect(classifyMotif("alpha", "beta : injoignable (delai depasse)")[0]).toMatchObject({
      severity: "moyen",
    });
  });
});

describe("a part not recited leaves that part open, and only that one", () => {
  const cases: [string, HostVerdict, string[]][] = [
    ["ports", without({ ports: null }), ["serveur_port", "serveur_port_absent"]],
    ["updates", without({ updates: null }), ["serveur_maj_securite"]],
    ["services", without({ servicesToRestart: null }), ["serveur_services"]],
    ["disks", without({}, { disks: [] }), ["serveur_disque"]],
    ["backups", without({}, { backups: null }), ["sauvegarde"]],
    [
      "quorum",
      without({ cluster: { quorum: "illisible", votes: null, expected: null } }),
      ["serveur_quorum"],
    ],
  ];
  it.each(cases)("%s", (_what, verdict, kept) => {
    expect(verdict.motifs).toHaveLength(1);
    const results = round(verdict);
    expect(resolvedOn("alpha", results)).toEqual(TYPES.filter((t) => !kept.includes(t)));
    expect(resolvedOn("beta", results)).toEqual(TYPES);
  });

  it.each([
    ["memory at zero (nothing else judged)", without({}, { memory: { total: 0, available: 0 } })],
    ["a motif left out for its shape", { state: "MALADE", motifs: ["port [x]"] } as HostVerdict],
    [
      "motifs too many: the last ones left out",
      {
        state: "MALADE",
        motifs: Array.from({ length: 120 }, (_, i) => `disque /d${i} occupe a 95 %`),
      } as HostVerdict,
    ],
  ])("%s: closes nothing on this machine", (_what, verdict) => {
    expect(resolvedOn("alpha", round(verdict))).toEqual([]);
  });

  it("an ordinary fault hides nothing: what is gone is resolved", () => {
    expect(resolvedOn("alpha", round(without({ rebootRequired: true })))).toEqual(TYPES);
  });
});
