// The Maison tab's « Tableau » route (ADR-0053, point 5): only the page with
// this run's token reads it; it says the ronde's file as it is — unread,
// stale, a machine of the house unread — never fresher, never with a number
// the ronde did not keep; only the house's verdicts as alerts. Host names
// fictional.
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { defaultGuardConfig } from "./guard.ts";
import { createMachines, RONDE_STALE_MS } from "./machines.ts";
import type { ProposalsService } from "./proposals-service.ts";
import { createTableau, type TableauView, tableauView } from "./tableau.ts";

const TOKEN = "s3cr3t-token-of-this-run-xxxxxxxxxxxxxxxxxx";
const none = async () => {
  throw new Error("not used");
};
const proposals: ProposalsService = {
  list: async () => [],
  edit: none,
  accept: none,
  refuse: none,
  cancel: none,
};
const AT = 1_794_679_300_000;
const PERIOD = { cout: 1234, estime: 200, inconnus: 0, runs: 9, echecs: 1 };
const NUMBERS = {
  costs: Object.fromEntries(
    ["s0", "s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "mois"].map((p) => [p, PERIOD]),
  ),
  tickets: { backlog: 1, todo: 2, in_progress: 3, in_review: 0, blocked: 1, autre: 0, fermes: 4 },
};
const measures = {
  host: "maison-vm",
  at: AT - 5000,
  uptimeSeconds: null,
  load: null,
  cpus: 2,
  memory: null,
  disks: [],
};
const backup = (source: string, judgment = "sain") => ({
  source,
  judgment,
  verdict: judgment === "sain" ? "SAIN" : "MALADE",
  at: AT - 3_600_000,
  since: judgment === "sain" ? null : AT - 3_600_000,
  motifs: judgment === "sain" ? 0 : 2,
});
const FILE = {
  at: AT,
  config: "ok",
  machines: [
    {
      name: "maison",
      read: "ok",
      bulletin: measures,
      declared: ["maison", "maison-purge-tickets"],
      backups: [
        backup("maison"),
        backup("maison-purge-tickets", "malade"),
        backup("copie-dumps"),
      ].map((b, i) => (i === 2 ? { ...b, judgment: "non-declaree" } : b)),
      tableau: { judgment: "sain", at: AT - 600_000, numbers: NUMBERS },
    },
    {
      name: "vps",
      read: "ok",
      bulletin: { ...measures, host: "vps-host" },
      declared: ["copie-dumps"],
      backups: [backup("copie-dumps")],
    },
    { name: "maison-bis", read: "injoignable", declared: ["maison-sauvegarde"] },
    { name: "autre", read: "cle", declared: ["copie-bases"] },
  ],
};

const view = (raw: string | null, now = AT + 60_000) =>
  createTableau(createMachines({ readFile: () => raw, now: () => now }))();

describe("what the block is told", () => {
  it("the house's machines only, the read one with its tableau and the house's verdicts", async () => {
    const v = await view(JSON.stringify(FILE));
    expect(v.ronde).toBe("ok");
    expect(v.config).toBe("ok");
    expect(v.stale).toBe(false);
    expect(v.machines).toEqual([
      {
        name: "maison",
        read: "ok",
        tableau: FILE.machines[0]?.tableau,
        alerts: [backup("maison"), backup("maison-purge-tickets", "malade")],
      },
      { name: "maison-bis", read: "injoignable" },
    ]);
  });

  it("a tableau recited where the house is not declared: shown all the same", () => {
    const v = tableauView({
      ronde: "ok",
      at: AT,
      stale: false,
      config: "ok",
      machines: [
        {
          name: "vps",
          read: "ok",
          bulletin: measures,
          declared: [],
          backups: null,
          tableau: { judgment: "illisible", at: null, numbers: null },
        },
      ],
    });
    expect(v.machines).toEqual([
      {
        name: "vps",
        read: "ok",
        tableau: { judgment: "illisible", at: null, numbers: null },
        alerts: null,
      },
    ]);
  });

  it.each(["illisible", "absent"] as const)(
    "parc.local.toml %s: said as such, never as « no machine of the house »",
    async (config) => {
      const raw = JSON.stringify({ at: AT, config, machines: [] });
      expect(await view(raw)).toEqual({ ronde: "ok", config, at: AT, stale: false, machines: [] });
    },
  );

  it("a ronde four passes late: marked stale, never told as fresh", async () => {
    expect((await view(JSON.stringify(FILE), AT + RONDE_STALE_MS + 1)).stale).toBe(true);
  });

  it.each([
    ["not written yet", null, "absente"],
    ["out of shape", "{}", "illisible"],
    [
      "a stale tableau that kept its numbers",
      JSON.stringify(FILE).replace(
        '"judgment":"sain","at":1794678700000',
        '"judgment":"perime","at":1794678700000',
      ),
      "illisible",
    ],
  ])("%s: no machine, said as such", async (_what, raw, ronde) => {
    expect(await view(raw)).toEqual({
      ronde,
      config: "absent",
      at: null,
      stale: false,
      machines: [],
    });
  });

  it("a reader that throws: unreadable, never an error page", async () => {
    const v = await createTableau(async () => {
      throw new Error("EACCES");
    })();
    expect(v).toMatchObject({ ronde: "illisible", machines: [] });
  });
});

describe("the route", () => {
  const app = (tableau?: () => Promise<TableauView>) =>
    createApp({
      readAfter: async () => [],
      guard: defaultGuardConfig(TOKEN),
      proposals,
      log: () => {},
      ...(tableau === undefined ? {} : { tableau }),
    });
  const PAGE = { host: "127.0.0.1:8787", authorization: `Bearer ${TOKEN}` };
  const fine = async (): Promise<TableauView> => ({
    ronde: "absente",
    config: "absent",
    at: null,
    stale: false,
    machines: [],
  });

  it("with the token: the view, as JSON", async () => {
    const r = await app(fine).request("/api/maison/tableau", { headers: PAGE });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      ronde: "absente",
      config: "absent",
      at: null,
      stale: false,
      machines: [],
    });
  });

  it.each([
    ["no token", { host: PAGE.host }],
    ["a wrong token", { host: PAGE.host, authorization: "Bearer nope" }],
  ])("%s: refused, nothing read", async (_what, headers) => {
    let read = 0;
    const r = await app(async () => {
      read++;
      return fine();
    }).request("/api/maison/tableau", { headers });
    expect(r.status).toBe(401);
    expect(read).toBe(0);
  });

  it("not wired: says so", async () => {
    const r = await app().request("/api/maison/tableau", { headers: PAGE });
    expect(r.status).toBe(503);
  });
});
