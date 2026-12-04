// ADR-0051, on the house's side, for real in a throwaway Debian: the bulletin
// installed by install.sh --bulletin-seul, run as its account, reading the
// house's nightly backup and the guard of its decision store — folders 0755,
// files 0644, no sudo, no ACL. Read STRICTLY: a motif out of its source's
// closed list, a line forged under a motif, a key unknown, SAIN with a motif
// or MALADE without one, a link — "illisible", never a verdict. Never a
// motif's text recited. And what it must not change: Legion's sources keep
// their tolerance of a motif over several lines. Skipped where Docker is
// absent (the CI).
import { execFileSync, spawnSync } from "node:child_process";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseBulletin } from "./bulletin.ts";

const BASE = process.env.CENACLE_TEST_DEBIAN_IMAGE ?? "debian:stable-slim";
const IMAGE = "cenacle-test-bulletin-seul:2";
const DEPLOY = join(import.meta.dirname, "..", "..", "..", "deploy", "serveurs");
const BACKUP = [
  "identifiants-echec",
  "base-echec",
  "fichiers-echec",
  "menage-echec",
  "controle-echec",
];
const STORE = [
  "service-arrete",
  "service-illisible",
  "journal-absent",
  "journal-illisible",
  "decisions-rompue",
  "baux-rompue",
  "decisions-recule",
  "baux-recule",
  "etat-illisible",
];

const docker = (() => {
  try {
    execFileSync("docker", ["image", "inspect", BASE], { stdio: "ignore", timeout: 15_000 });
    return true;
  } catch {
    return false;
  }
})();

const name = `cenacle-maison-sources-${process.pid}-${Math.random().toString(16).slice(2, 8)}`;
/** bash -c in the container, as root unless `user` is given. */
const sh = (command: string, user?: string) => {
  const args = ["exec", ...(user ? ["-u", user] : []), name, "bash", "-c", command];
  const run = spawnSync("docker", args, { encoding: "utf8", timeout: 60_000 });
  return { code: run.status ?? -1, out: `${run.stdout ?? ""}${run.stderr ?? ""}` };
};
const b64 = (s: string) => Buffer.from(s).toString("base64");
type Source = "maison-sauvegarde" | "maison-magasin";
const SOURCES = ["maison-sauvegarde", "maison-magasin"] as const;
/** Its writer: root for the backup, the store's own account for the guard. */
const OWNER: Record<Source, string> = { "maison-sauvegarde": "root", "maison-magasin": "magasin" };
const MOTIFS: Record<Source, string[]> = { "maison-sauvegarde": BACKUP, "maison-magasin": STORE };
/** A verdict placed as its writer leaves it: 0755 folder, 0644 file, by renaming. */
const place = (source: Source, text: string) => {
  const dir = `/var/lib/${source}`;
  const o = OWNER[source];
  const r = sh(
    `rm -rf ${dir} && install -d -m 0755 -o ${o} -g ${o} ${dir} && echo ${b64(text)} | base64 -d > ${dir}/.v && chown ${o}:${o} ${dir}/.v && chmod 0644 ${dir}/.v && mv -f ${dir}/.v ${dir}/verdict`,
  );
  expect(r.code, r.out).toBe(0);
};
/** The real bulletin, as its account; the whole bulletin read by the Mac's reader. */
const recite = () => {
  const r = sh("/usr/local/bin/cenacle-bulletin", "cenacle");
  expect(r.code, r.out).toBe(0);
  return { text: r.out, backups: parseBulletin(r.out).backups ?? [] };
};
const of = (source: Source) => recite().backups.filter((b) => b.source === source);
const unreadable = (source: Source) => [{ source, read: "illisible" }];
const v = (...lines: string[]) => `${lines.join("\n")}\n`;
const SAIN = v("verdict=SAIN", "instant=1796400000", "depuis=-", "fin=1");
const ill = (...motifs: string[]) =>
  v(
    "verdict=MALADE",
    "instant=1796400000",
    "depuis=1796200000",
    ...motifs.map((m) => `motif=${m}`),
    "fin=1",
  );

beforeAll(() => {
  if (!docker) return;
  const dockerfile = [
    "ARG BASE",
    "FROM $BASE",
    "RUN apt-get update && apt-get install -y --no-install-recommends sudo acl needrestart && rm -rf /var/lib/apt/lists/*",
  ].join("\n");
  execFileSync("docker", ["build", "-q", "--build-arg", `BASE=${BASE}`, "-t", IMAGE, "-"], {
    input: dockerfile,
    stdio: ["pipe", "ignore", "inherit"],
  });
  const run = ["run", "-d", "--network", "none", "--name", name, "-v", `${DEPLOY}:/d:ro`];
  execFileSync("docker", [...run, IMAGE, "sleep", "infinity"], { stdio: "ignore" });
  const install = sh("/d/install.sh --bulletin-seul && useradd --system magasin");
  if (install.code !== 0) throw new Error(install.out);
}, 600_000);
afterAll(() => {
  if (docker) spawnSync("docker", ["rm", "-f", name], { stdio: "ignore" });
});

describe.skipIf(!docker)("the bulletin reads the house's backup and store", () => {
  it.each(SOURCES)("%s SAIN: read, healthy since nothing, no motif", (source) => {
    place(source, SAIN);
    expect(of(source)).toEqual([
      { source, read: "ok", verdict: "SAIN", at: 1_796_400_000_000, since: null, motifs: 0 },
    ]);
  });

  it.each(SOURCES)("%s MALADE with every motif of its list: counted, never recited", (source) => {
    place(source, ill(...MOTIFS[source]));
    const { text, backups } = recite();
    expect(backups.filter((b) => b.source === source)).toEqual([
      {
        source,
        read: "ok",
        verdict: "MALADE",
        at: 1_796_400_000_000,
        since: 1_796_200_000_000,
        motifs: MOTIFS[source].length,
      },
    ]);
    for (const m of MOTIFS[source]) expect(text).not.toContain(m);
  });

  it("the start of the illness is recited as the house keeps it", () => {
    place("maison-sauvegarde", ill("base-echec").replace("1796200000", "1790000000"));
    expect(of("maison-sauvegarde")[0]).toMatchObject({ since: 1_790_000_000_000 });
  });

  it("both at once, beside each other: read, and the whole bulletin stays small", () => {
    place("maison-sauvegarde", SAIN);
    place("maison-magasin", ill("decisions-recule"));
    const { text, backups } = recite();
    expect(backups.map((b) => [b.source, b.read === "ok" ? b.verdict : b.read])).toEqual([
      ["maison-sauvegarde", "SAIN"],
      ["maison-magasin", "MALADE"],
    ]);
    expect(Buffer.byteLength(text)).toBeLessThan(16 * 1024);
  });

  it.each([
    ["a motif of the right form, but unknown", ill("disque-plein")],
    ["a motif of the other source", ill("base-echec")],
    ["a motif in capitals", ill("Baux-recule")],
    ["a motif with a trailing space", ill("baux-recule ")],
    ["an empty motif", ill("")],
    ["an error's text as a motif", ill("journal illisible: /var/lib/x 10.0.0.1")],
    ["a line forged under a motif", ill("baux-recule").replace("fin=1", "texte libre\nfin=1")],
    ["a key forged under a motif", ill("baux-recule").replace("fin=1", "hote=ailleurs\nfin=1")],
    ["a key it does not know", SAIN.replace("fin=1", "chemin=/var/lib/x\nfin=1")],
    ["a key of Legion's sources", SAIN.replace("fin=1", "gardes=3\nfin=1")],
    ["SAIN with a motif", SAIN.replace("fin=1", "motif=baux-recule\nfin=1")],
    ["MALADE without a motif", ill()],
    ["two verdicts", SAIN.replace("fin=1", "verdict=MALADE\nfin=1")],
    ["no end", SAIN.replace("fin=1\n", "")],
    ["a line after the end", `${SAIN}verdict=SAIN\n`],
    ["ill after its instant", ill("baux-recule").replace("1796200000", "1796400001")],
    ["an ISO instant", SAIN.replace("1796400000", "2026-12-04T04:30:00+00:00")],
  ])("%s: illisible, never a verdict", (_what, text) => {
    place("maison-magasin", text);
    expect(of("maison-magasin")).toEqual(unreadable("maison-magasin"));
  });

  it.each([
    ["a motif of the store", ill("decisions-rompue")],
    ["a line forged under a motif", ill("base-echec").replace("fin=1", "texte libre\nfin=1")],
    ["SAIN with a motif", SAIN.replace("fin=1", "motif=base-echec\nfin=1")],
  ])("the backup, %s: illisible too", (_what, text) => {
    place("maison-sauvegarde", text);
    expect(of("maison-sauvegarde")).toEqual(unreadable("maison-sauvegarde"));
  });

  it("the verdict a link to another file: never followed", () => {
    place("maison-magasin", SAIN);
    sh("echo verdict=SAIN > /tmp/ailleurs && ln -sf /tmp/ailleurs /var/lib/maison-magasin/verdict");
    expect(of("maison-magasin")).toEqual(unreadable("maison-magasin"));
  });

  it("the folder a link: never followed", () => {
    place("maison-sauvegarde", SAIN);
    sh("mv /var/lib/maison-sauvegarde /var/lib/ailleurs");
    sh("ln -s /var/lib/ailleurs /var/lib/maison-sauvegarde");
    expect(of("maison-sauvegarde")).toEqual(unreadable("maison-sauvegarde"));
    sh("rm -rf /var/lib/maison-sauvegarde /var/lib/ailleurs");
  });

  it("the folder closed to the account: illisible, never absent", () => {
    place("maison-magasin", SAIN);
    sh("chmod 0700 /var/lib/maison-magasin");
    expect(of("maison-magasin")).toEqual(unreadable("maison-magasin"));
  });

  it("the folder there, no verdict in it: nothing recited — the ronde says it missing", () => {
    place("maison-magasin", SAIN);
    sh("rm -f /var/lib/maison-magasin/verdict");
    expect(of("maison-magasin")).toEqual([]);
  });

  it("no folder at all: nothing recited", () => {
    sh("rm -rf /var/lib/maison-sauvegarde /var/lib/maison-magasin");
    expect(recite().text).not.toMatch(/sauvegarde\.maison-(sauvegarde|magasin)\./);
  });

  it("Legion's sources keep their tolerance: a motif over two lines still read", () => {
    const quoted = ill("rsync: connexion refusée").replace("fin=1", "  suite du message\nfin=1");
    const dir = "/var/lib/copie-dumps";
    sh(`install -d -m 0755 ${dir} && echo ${b64(quoted)} | base64 -d > ${dir}/verdict`);
    sh(`chmod 0644 ${dir}/verdict`);
    const { text, backups } = recite();
    expect(backups.find((b) => b.source === "copie-dumps")).toMatchObject({
      read: "ok",
      verdict: "MALADE",
      motifs: 1,
    });
    expect(text).not.toContain("rsync");
    sh(`rm -rf ${dir}`);
  });

  it("read as the account, never through sudo", () => {
    // Read by the bulletin's part (ADR-0053), where install.sh puts it.
    const script = sh("cat /usr/local/lib/cenacle/cenacle-bulletin-verdicts").out;
    const lines = script.split("\n").filter((l) => /maison-(sauvegarde|magasin)/.test(l));
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.some((l) => /\bsudo\b/.test(l))).toBe(false);
  });
});
