// ADR-0047, precision of 25/12: Myriade's nightly purge, a tenth source. On
// the Mac's side: its facts, its finding of medium severity, 36 hours sharp.
// On the server's side, for real in a throwaway Debian (skipped where Docker
// is absent, the CI): the bulletin reads its verdict STRICTLY — each of its
// fourteen motifs counted and never recited, anything else "illisible", never
// a SAIN by default.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Bulletin, parseBulletin } from "./bulletin.ts";
import { type BackupState, SOURCE_FACTS } from "./bulletin-backups.ts";
import { fixFor } from "./catalogue.ts";
import { classifyMotif, VERDICT_MOTIF } from "./parse-legion.ts";
import { BACKUP_STALE_MS, backupMotifs } from "./ronde-backups.ts";
import { b64, type Debian, docker, startDebian } from "./test-bulletin-debian.ts";

const SOURCE = "myriade-purge";
const DIR = `/var/lib/${SOURCE}`;
const INSTANT = 1_798_100_000;
/** As Myriade writes them (its controle_purge.py): a word more there needs one more here. */
const MOTIFS = [
  "purge-echec",
  "base-echec",
  "table-inconnue",
  "espace-inconnu",
  "conversations-echues",
  "fils-orphelins",
  "initiatives-echues",
  "propositions-echues",
  "masques-echus",
  "ecritures-echues",
  "taches-echues",
  "delegations-echues",
  "faits-echus",
  "preferences-echues",
];

describe("Myriade's purge, on the Mac", () => {
  it("its facts: nightly, medium, its own name, read without sudo", () => {
    expect(SOURCE_FACTS[SOURCE]).toEqual({
      path: `${DIR}/verdict`,
      read: `cat ${DIR}/verdict`,
      name: "purge de Myriade",
      rhythm: "nightly",
      severity: "moyen",
    });
    const fix = fixFor(
      { type: "sauvegarde", target: "vm-m", occurrence: SOURCE },
      { host: "vm-m", source: SOURCE },
    );
    expect(fix.command).toBe(`cat ${DIR}/verdict`);
  });

  it.each(["MALADE", "illisible", "sans verdict", "sans verdict depuis 36 h"])(
    "« %s »: its own title, medium — never taken for its backup, myriade-base",
    (words) => {
      const motif = `sauvegarde ${SOURCE} ${words}`;
      expect(motif).toMatch(VERDICT_MOTIF);
      expect(classifyMotif("vm-m", motif)).toEqual([
        expect.objectContaining({
          type: "sauvegarde",
          occurrence: SOURCE,
          severity: "moyen",
          title: `vm-m : purge de Myriade ${words}`,
        }),
      ]);
      expect(classifyMotif("vm-m", `sauvegarde myriade-base ${words}`)).toEqual([
        expect.objectContaining({ occurrence: "myriade-base", severity: "eleve" }),
      ]);
    },
  );

  it("36 hours sharp healthy, a second more stale; ill is ill; absent is said", () => {
    const now = INSTANT * 1000;
    const of = (...backups: BackupState[]) =>
      backupMotifs({ version: 4, at: now, backups } as unknown as Bulletin, [SOURCE]);
    const state = (age: number, verdict: "SAIN" | "MALADE"): BackupState => ({
      source: SOURCE,
      read: "ok",
      verdict,
      at: now - age,
      since: verdict === "SAIN" ? null : now - age,
      motifs: verdict === "SAIN" ? 0 : 1,
    });
    expect(of(state(BACKUP_STALE_MS, "SAIN"))).toEqual([]);
    expect(of(state(BACKUP_STALE_MS + 1000, "SAIN"))).toEqual([
      ["MALADE", `sauvegarde ${SOURCE} sans verdict depuis 36 h`],
    ]);
    expect(of(state(0, "MALADE"))).toEqual([["MALADE", `sauvegarde ${SOURCE} MALADE`]]);
    expect(of({ source: SOURCE, read: "illisible" })).toEqual([
      ["MALADE", `sauvegarde ${SOURCE} illisible`],
    ]);
    expect(of()).toEqual([["MALADE", `sauvegarde ${SOURCE} sans verdict`]]);
  });

  it("the script's closed list is this one, word for word", () => {
    const part = readFileSync(
      join(import.meta.dirname, "../../../deploy/serveurs/cenacle-bulletin-verdicts"),
      "utf8",
    );
    const list = /backup myriade-purge "" "" "" \\\n\s+"([^"]+)"/.exec(part)?.[1];
    expect(list?.split(",")).toEqual(MOTIFS);
  });
});

const verdict = (motifs: string[] = []) =>
  `${[
    `verdict=${motifs.length ? "MALADE" : "SAIN"}`,
    `instant=${INSTANT}`,
    motifs.length ? `depuis=${INSTANT - 3600}` : "depuis=-",
    ...motifs.map((m) => `motif=${m}`),
    "fin=1",
  ].join("\n")}\n`;

describe.skipIf(!docker)("Myriade's purge, read by the bulletin", () => {
  let box: Debian;
  beforeAll(() => {
    box = startDebian("cenacle-myriade-purge");
  }, 600_000);
  afterAll(() => box?.stop());

  const ok = (command: string) => {
    const r = box.sh(command);
    expect(r.code, r.out).toBe(0);
  };
  const place = (content: string, mode = "0644") =>
    ok(
      `rm -rf ${DIR} && install -d -m 0755 ${DIR} && echo ${b64(content)} | base64 -d > ${DIR}/verdict && chmod ${mode} ${DIR}/verdict`,
    );
  const recite = () => {
    const r = box.sh("/usr/local/bin/cenacle-bulletin", "cenacle");
    expect(r.code, r.out).toBe(0);
    const states = parseBulletin(r.out).backups?.filter((b) => b.source === SOURCE);
    return { out: r.out, state: states?.[0], count: states?.length };
  };

  it("no folder: nothing said — the ronde will say « sans verdict »", () => {
    ok(`rm -rf ${DIR}`);
    expect(recite().count).toBe(0);
  });

  it("SAIN: read, no motif", () => {
    place(verdict());
    expect(recite().state).toEqual({
      source: SOURCE,
      read: "ok",
      verdict: "SAIN",
      at: INSTANT * 1000,
      since: null,
      motifs: 0,
    });
  });

  it("MALADE with its fourteen motifs: counted, never recited", () => {
    place(verdict(MOTIFS));
    const { out, state } = recite();
    expect(state).toMatchObject({ read: "ok", verdict: "MALADE", motifs: 14 });
    for (const m of MOTIFS) expect(out).not.toContain(m);
  });

  it.each([
    ["a motif of the house's purge", verdict(["piece-jointe"])],
    ["a count beside a motif", verdict(["taches-echues 3"])],
    ["SAIN with a motif", verdict(["base-echec"]).replace("MALADE", "SAIN")],
    ["MALADE without one", verdict().replace("SAIN", "MALADE")],
    ["cut before its end", verdict().replace("fin=1\n", "")],
    ["a key it does not know", verdict().replace("fin=1", "restes=0\nfin=1")],
    ["empty", ""],
  ])("%s: illisible", (_what, content) => {
    place(content);
    expect(recite().state).toEqual({ source: SOURCE, read: "illisible" });
  });

  it("closed to the account, or a link: illisible", () => {
    place(verdict(), "0600");
    expect(recite().state).toEqual({ source: SOURCE, read: "illisible" });
    place(verdict());
    ok(`mv ${DIR}/verdict /tmp/v && ln -s /tmp/v ${DIR}/verdict`);
    expect(recite().state).toEqual({ source: SOURCE, read: "illisible" });
  });
});
