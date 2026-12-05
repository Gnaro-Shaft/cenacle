// ADR-0053, after an independent review, for real in a throwaway Debian:
// 1. The bulletin's part runs as its account: it is loaded only when
//    trusted — a plain file, of root or of the bulletin's owner, that
//    neither group nor others may write, nor its folder; installed, from its
//    one path; a copy, from beside it, never from a ../lib anyone may plant
//    (in /tmp, another account could). Else no bulletin at all.
// 2. Every file is read whole by awk: never cut at 64 KiB, never a NUL
//    dropped, never empty lines or a missing line end let through — for the
//    tableau and the strict sources; a source of Legion's keeps its old
//    leniency, but not past 64 KiB. And a tableau whose numbers cannot hold
//    together is illisible. Skipped where Docker is absent (the CI).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseBulletin } from "./bulletin.ts";
import { TABLEAU_NUMBER_KEYS } from "./bulletin-tableau.ts";
import { b64, type Debian, docker, startDebian } from "./test-bulletin-debian.ts";

let box: Debian;
const sh = (command: string, user?: string) => box.sh(command, user);
const ok = (command: string, user?: string) => {
  const r = sh(command, user);
  expect(r.code, r.out).toBe(0);
};
const LIB = "/usr/local/lib/cenacle";
const PART = `${LIB}/cenacle-bulletin-verdicts`;
/** A part that would say what it should never be able to: run as the account. */
const PLANTED = "say_backups() { :; }\\nsay_tableau() { say tableau.injecte 1; id; }\\n";

beforeAll(() => {
  if (!docker) return;
  box = startDebian("cenacle-part");
  ok("useradd -m intrus");
}, 600_000);
afterAll(() => box?.stop());

const recite = (path = "/usr/local/bin/cenacle-bulletin") => sh(path, "cenacle");
const refused = (r: { code: number; out: string }) => {
  expect(r.code, r.out).not.toBe(0);
  expect(r.out).not.toContain("bulletin=1");
  expect(r.out).not.toMatch(/injecte|uid=/);
};
const reinstall = () =>
  ok(
    `rm -rf ${LIB} /usr/local/lib/c2 && install -d -m 0755 ${LIB} && install -m 0644 /d/cenacle-bulletin-verdicts ${PART}`,
  );

describe.skipIf(!docker)("its part, loaded only when trusted", () => {
  it("installed as install.sh leaves it: read, the bulletin whole", () => {
    reinstall();
    const r = recite();
    expect(r.code, r.out).toBe(0);
    expect(parseBulletin(r.out).version).toBe(4);
  });

  it.each([
    ["a link", `rm -f ${PART} && ln -s /d/cenacle-bulletin-verdicts ${PART}`],
    ["of another account", `chown intrus ${PART}`],
    ["its group may write it", `chmod 0664 ${PART}`],
    ["others may write it", `chmod 0646 ${PART}`],
    ["its folder others may write", `chmod 0777 ${LIB}`],
    ["its folder its group may write", `chmod 0775 ${LIB}`],
    ["its folder a link", `mv ${LIB} /usr/local/lib/c2 && ln -s c2 ${LIB}`],
    ["defining one function of two", `printf 'say_backups() { :; }\\n' > ${PART}`],
    ["failing as it loads", `printf 'return 1\\n' > ${PART}`],
  ])("installed, %s: no bulletin at all", (_what, change) => {
    reinstall();
    ok(change);
    const r = recite();
    reinstall();
    refused(r);
  });

  it("installed, never a part beside it in /usr/local/bin", () => {
    ok(`rm -f ${PART} && install -m 0644 /d/cenacle-bulletin-verdicts /usr/local/bin/`);
    const r = recite();
    ok("rm -f /usr/local/bin/cenacle-bulletin-verdicts");
    reinstall();
    refused(r);
  });

  it("a copy in /tmp/x, a ../lib planted by another account: never loaded", () => {
    ok(
      `rm -rf /tmp/lib /tmp/x && mkdir -p /tmp/lib/cenacle && printf '${PLANTED}' > /tmp/lib/cenacle/cenacle-bulletin-verdicts`,
      "intrus",
    );
    ok("mkdir -m 0755 /tmp/x && cp /d/cenacle-bulletin /tmp/x/", "cenacle");
    refused(recite("/tmp/x/cenacle-bulletin"));
    // Its own part beside it: read, and the planted one still not.
    ok("cp /d/cenacle-bulletin-verdicts /tmp/x/", "cenacle");
    const r = recite("/tmp/x/cenacle-bulletin");
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toMatch(/injecte|uid=/);
    ok("rm -rf /tmp/lib /tmp/x");
  });

  it("a copy right in /tmp: no part there is trusted, not even its own", () => {
    ok(`printf '${PLANTED}' > /tmp/cenacle-bulletin-verdicts`, "intrus");
    ok("cp /d/cenacle-bulletin /tmp/", "cenacle");
    refused(recite("/tmp/cenacle-bulletin"));
    ok("rm -f /tmp/cenacle-bulletin-verdicts");
    ok("cp /d/cenacle-bulletin-verdicts /tmp/", "cenacle");
    refused(recite("/tmp/cenacle-bulletin"));
    ok("rm -f /tmp/cenacle-bulletin /tmp/cenacle-bulletin-verdicts");
  });

  it("a copy in a folder of its own, a stale ../lib beside: its own part read, never the other", () => {
    ok(
      "rm -rf /tmp/e && mkdir -p /tmp/e/bin /tmp/e/lib/cenacle && cp /d/cenacle-bulletin /d/cenacle-bulletin-verdicts /tmp/e/bin/ && " +
        "printf 'say_backups() { :; }\\nsay_tableau() { say tableau.vieux 1; }\\n' > /tmp/e/lib/cenacle/cenacle-bulletin-verdicts",
      "cenacle",
    );
    const r = recite("/tmp/e/bin/cenacle-bulletin");
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toContain("vieux");
    // Its part another account's: refused, though in its own folder.
    ok("chown intrus /tmp/e/bin/cenacle-bulletin-verdicts");
    refused(recite("/tmp/e/bin/cenacle-bulletin"));
    ok("rm -rf /tmp/e");
  });
});

// ── 2. Every file read whole ────────────────────────────────────────────────

const INSTANT = 1_796_400_000;
const DIR = "/var/lib/maison-tableau";
/** Costs and runs raised by 1000: numbers that hold together, as the house writes them. */
const lines = (): string[] => [
  "tableau=1",
  "version=1",
  `instant=${INSTANT}`,
  ...TABLEAU_NUMBER_KEYS.map((k, i) => `${k}=${i + 1 + (/^(cout|runs)\./.test(k) ? 1000 : 0)}`),
  "fin=1",
];
const text = (l: string[]) => `${l.join("\n")}\n`;
const swap = (key: string, value: string) =>
  lines().map((l) => (l.startsWith(`${key}=`) ? `${key}=${value}` : l));
const put = (dir: string, file: string, content: string, mode: string) =>
  ok(
    `rm -rf ${dir} && install -d -m ${mode} ${dir} && echo ${b64(content)} | base64 -d > ${dir}/${file} && chmod 0644 ${dir}/${file}`,
  );
// The part tests above each end on a fresh install: no reinstall per read.
const tableau = () => {
  const r = recite();
  expect(r.code, r.out).toBe(0);
  return { said: r.out.split("\n").filter((l) => l.startsWith("tableau.")), r };
};
const PAD = "\n".repeat(70_000);

describe.skipIf(!docker)("the tableau, read whole", () => {
  it("as the house writes it: read", () => {
    put(DIR, "tableau", text(lines()), "0755");
    expect(tableau().said).toHaveLength(58);
  });

  it.each([
    ["a NUL inside a number (said 12 before)", text(swap("cout.s0", "1\u00002"))],
    ["a byte \\001", text(swap("tickets.todo", "3\u0001"))],
    [
      "past 64 KiB, a second tableau after (cut before)",
      `${text(lines())}${PAD}cout.s0=999\ntableau=2\n`,
    ],
    ["padded with empty lines to 64 KiB sharp", text(lines()).padEnd(65_536, "\n")],
    ["empty lines after fin=1", `${text(lines())}\n\n`],
    ["no line end at the very end", text(lines()).slice(0, -1)],
    ["a carriage return after fin=1", `${lines().join("\n")}\r\n`],
    ["an estimated part above its cost", text(swap("estime.s3", "99999"))],
    ["more runs of unknown cost than runs", text(swap("inconnus.mois", "99999"))],
    ["more failed runs than runs", text(swap("echecs.s0", "1005"))],
  ])("%s: illisible, no number at all", (_what, content) => {
    put(DIR, "tableau", content, "0755");
    const { said, r } = tableau();
    expect(said).toEqual(["tableau.lecture=illisible"]);
    expect(parseBulletin(r.out).tableau).toEqual({ read: "illisible" });
  });

  it("at the edge: the estimated part the whole cost, every run unknown and failed — read", () => {
    const edge = lines().map((l) =>
      l
        .replace(/^estime\.s2=.*/, "estime.s2=1011")
        .replace(/^(inconnus|echecs)\.s2=.*/, "$1.s2=1014"),
    );
    put(DIR, "tableau", text(edge), "0755");
    const t = parseBulletin(tableau().r.out).tableau;
    expect(t?.read === "ok" && t.numbers.costs.s2).toEqual({
      cout: 1011,
      estime: 1011,
      inconnus: 1014,
      runs: 1014,
      echecs: 1014,
    });
    ok(`rm -rf ${DIR}`);
  });
});

const PURGE = "/var/lib/maison-purge-tickets";
const COPIE = "/var/lib/copie-dumps";
const verdict = (motifs: string[] = []) =>
  text([
    `verdict=${motifs.length ? "MALADE" : "SAIN"}`,
    `instant=${INSTANT}`,
    motifs.length ? `depuis=${INSTANT - 60}` : "depuis=-",
    ...motifs.map((m) => `motif=${m}`),
    "fin=1",
  ]);
const source = (name: string) => {
  const r = recite();
  expect(r.code, r.out).toBe(0);
  return parseBulletin(r.out).backups?.find((b) => b.source === name);
};

describe.skipIf(!docker)("a strict source of the house, read whole", () => {
  it("as its writer leaves it: read", () => {
    put(PURGE, "verdict", verdict(), "0755");
    expect(source("maison-purge-tickets")).toMatchObject({ read: "ok", verdict: "SAIN" });
  });

  it.each([
    ["SAIN, then past 64 KiB a motif out of its list", `${verdict()}${PAD}motif=hors-liste\n`],
    ["a NUL after its verdict", verdict().replace("SAIN", "SAIN\u0000")],
    ["an empty line at the end", `${verdict()}\n`],
    ["no line end at the very end", verdict().slice(0, -1)],
    ["a carriage return", verdict().replace("depuis=-", "depuis=-\r")],
    ["an empty line between its keys", verdict().replace("\ndepuis", "\n\ndepuis")],
  ])("%s: illisible", (_what, content) => {
    put(PURGE, "verdict", content, "0755");
    expect(source("maison-purge-tickets")).toEqual({
      source: "maison-purge-tickets",
      read: "illisible",
    });
  });
});

describe.skipIf(!docker)("a source of Legion's: its old leniency, never past 64 KiB", () => {
  it.each([
    ["empty lines at the end", `${verdict()}\n\n`],
    ["no line end at the very end", verdict().slice(0, -1)],
  ])("%s: still read, as before", (_what, content) => {
    put(COPIE, "verdict", content, "0755");
    expect(source("copie-dumps")).toMatchObject({ read: "ok", verdict: "SAIN" });
  });

  it("past 64 KiB: illisible (cut before, and read when its fin=1 came early)", () => {
    put(COPIE, "verdict", `${verdict()}${PAD}`, "0755");
    expect(source("copie-dumps")).toEqual({ source: "copie-dumps", read: "illisible" });
    ok(`rm -rf ${COPIE} ${PURGE}`);
  });
});
