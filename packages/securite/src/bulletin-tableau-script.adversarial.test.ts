// ADR-0053, point 10, on the house's side, for real in a throwaway Debian:
// the bulletin installed by install.sh --bulletin-seul (and its part), run
// as its account, reading the house's tableau through a folder 0750 it may
// only pass through (an ACL, --x), and the house's ticket purge (0755, 0644).
// The tableau read STRICTLY: any key, line or number out of its form, a
// link, a folder without passage — "illisible", and no number at all; an
// absent folder — nothing. The purge's motifs never recited; the store's
// three new motifs accepted. Skipped where Docker is absent (the CI).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseBulletin } from "./bulletin.ts";
import { TABLEAU_NUMBER_KEYS } from "./bulletin-tableau.ts";
import { b64, type Debian, docker, startDebian } from "./test-bulletin-debian.ts";

const DIR = "/var/lib/maison-tableau";
const PURGE = [
  "empreinte-changee",
  "table-inconnue",
  "cloture-sans-date",
  "piece-jointe",
  "base-echec",
  "bilan-illisible",
  "menage-echec",
  "fichiers-echec",
];

let box: Debian;
const sh = (command: string, user?: string) => box.sh(command, user);
const ok = (command: string) => {
  const r = sh(command);
  expect(r.code, r.out).toBe(0);
};

const INSTANT = 1_796_400_000;
/**
 * The house's writer's form (maison/tableau/calcul.py): each number its rank,
 * to show a swap; costs and runs raised by 1000, so that they hold together
 * (estime <= cout, inconnus and echecs <= runs), as the house writes them.
 */
const lines = (): string[] => [
  "tableau=1",
  "version=1",
  `instant=${INSTANT}`,
  ...TABLEAU_NUMBER_KEYS.map((k, i) => `${k}=${i + 1 + (/^(cout|runs)\./.test(k) ? 1000 : 0)}`),
  "fin=1",
];
const text = (l: string[]) => `${l.join("\n")}\n`;
/** The tableau as its writer leaves it: root's folder 0750, --x for the account, file 0644. */
const place = (content: string, acl = true) =>
  ok(
    `rm -rf ${DIR} && install -d -m 0750 ${DIR} ${acl ? `&& setfacl -m u:cenacle:--x ${DIR}` : ""} && echo ${b64(content)} | base64 -d > ${DIR}/.n && chmod 0644 ${DIR}/.n && mv -f ${DIR}/.n ${DIR}/tableau`,
  );
const recite = () => {
  const r = sh("/usr/local/bin/cenacle-bulletin", "cenacle");
  expect(r.code, r.out).toBe(0);
  return { text: r.out, bulletin: parseBulletin(r.out) };
};
const tableauLines = (t: string) => t.split("\n").filter((l) => l.startsWith("tableau."));
const swap = (key: string, value: string) =>
  lines().map((l) => (l.startsWith(`${key}=`) ? `${key}=${value}` : l));

beforeAll(() => {
  if (docker) box = startDebian("cenacle-tableau");
}, 600_000);
afterAll(() => box?.stop());

describe.skipIf(!docker)("the bulletin reads the house's tableau", () => {
  it("installed: the part root's and not executable, beside the bulletin's folder", () => {
    expect(
      sh("stat -c '%U:%G %a' /usr/local/lib/cenacle/cenacle-bulletin-verdicts").out.trim(),
    ).toBe("root:root 644");
  });

  it("read whole by its name, through a folder it cannot list: 58 lines, each number in place", () => {
    place(text(lines()));
    expect(sh(`ls ${DIR}`, "cenacle").code).not.toBe(0);
    const { text: out, bulletin } = recite();
    expect(bulletin.version).toBe(4);
    expect(tableauLines(out)).toHaveLength(58);
    expect(bulletin.tableau?.read).toBe("ok");
    if (bulletin.tableau?.read !== "ok") return;
    expect(bulletin.tableau.at).toBe(INSTANT * 1000);
    expect(bulletin.tableau.numbers.costs.s0).toEqual({
      cout: 1001,
      estime: 2,
      inconnus: 3,
      runs: 1004,
      echecs: 5,
    });
    expect(bulletin.tableau.numbers.tickets.fermes).toBe(57);
  });

  it("zeros and twelve digits: read as they are", () => {
    place(
      text(swap("cout.mois", "999999999999").map((l) => l.replace(/^(tickets\.autre)=.*/, "$1=0"))),
    );
    const t = recite().bulletin.tableau;
    expect(t?.read === "ok" && [t.numbers.costs.mois.cout, t.numbers.tickets.autre]).toEqual([
      999_999_999_999, 0,
    ]);
  });

  const ill = (l: string[]) => l;
  it.each([
    ["a key more", ill([...lines().slice(0, -1), "cout.s9=1", "fin=1"])],
    ["a key missing", ill(lines().filter((l) => !l.startsWith("echecs.s4=")))],
    ["a key twice", ill([...lines().slice(0, -1), "tickets.todo=3", "fin=1"])],
    ["the instant twice", ill([...lines().slice(0, -1), `instant=${INSTANT}`, "fin=1"])],
    ["no instant", ill(lines().filter((l) => !l.startsWith("instant=")))],
    ["a negative number", ill(swap("estime.s2", "-1"))],
    ["a decimal number", ill(swap("cout.s0", "12.5"))],
    ["thirteen digits", ill(swap("runs.mois", "1000000000000"))],
    ["a leading zero", ill(swap("runs.s3", "07"))],
    ["an empty value", ill(swap("tickets.blocked", ""))],
    ["a line after fin=1", ill([...lines(), "cout.s0=1"])],
    ["no fin=1", ill(lines().slice(0, -1))],
    ["version=2", ill(swap("version", "2"))],
    ["tableau=2", ill(swap("tableau", "2"))],
    ["its head out of order", ill([lines()[1] ?? "", lines()[0] ?? "", ...lines().slice(2)])],
    ["a carriage return", ill(swap("cout.s1", "5\r"))],
    ["a blank line", ill([...lines().slice(0, 5), "", ...lines().slice(5)])],
    ["an instant out of shape", ill(swap("instant", "0"))],
  ])("%s: illisible, and no number at all", (_what, l) => {
    place(text(l));
    const { text: out, bulletin } = recite();
    expect(tableauLines(out)).toEqual(["tableau.lecture=illisible"]);
    expect(bulletin.tableau).toEqual({ read: "illisible" });
  });

  it("the file a link: illisible, never followed", () => {
    place(text(lines()));
    ok(`echo ${b64(text(lines()))} | base64 -d > /tmp/forge && ln -sf /tmp/forge ${DIR}/tableau`);
    expect(tableauLines(recite().text)).toEqual(["tableau.lecture=illisible"]);
  });

  it("the folder a link: illisible, never followed", () => {
    place(text(lines()));
    ok(`mv ${DIR} /var/lib/vrai-tableau && ln -s /var/lib/vrai-tableau ${DIR}`);
    expect(tableauLines(recite().text)).toEqual(["tableau.lecture=illisible"]);
    ok(`rm -f ${DIR} && rm -rf /var/lib/vrai-tableau`);
  });

  it("a folder without passage for the account: illisible", () => {
    place(text(lines()), false);
    expect(tableauLines(recite().text)).toEqual(["tableau.lecture=illisible"]);
  });

  it("a file this account may not read: illisible", () => {
    place(text(lines()));
    ok(`chmod 0600 ${DIR}/tableau`);
    expect(tableauLines(recite().text)).toEqual(["tableau.lecture=illisible"]);
  });

  it("an absent folder, or a folder not yet written: nothing said", () => {
    ok(`rm -rf ${DIR}`);
    expect(tableauLines(recite().text)).toEqual([]);
    expect(recite().bulletin.tableau).toBeNull();
    ok(`install -d -m 0750 ${DIR} && setfacl -m u:cenacle:--x ${DIR}`);
    expect(tableauLines(recite().text)).toEqual([]);
    ok(`rm -rf ${DIR}`);
  });
});

describe.skipIf(!docker)("the house's ticket purge and its store's new motifs", () => {
  const verdict = (dir: string, motifs: string[]) =>
    ok(
      `rm -rf ${dir} && install -d -m 0755 ${dir} && echo ${b64(
        text([
          `verdict=${motifs.length ? "MALADE" : "SAIN"}`,
          `instant=${INSTANT}`,
          motifs.length ? `depuis=${INSTANT - 3600}` : "depuis=-",
          ...motifs.map((m) => `motif=${m}`),
          "fin=1",
        ]),
      )} | base64 -d > ${dir}/verdict && chmod 0644 ${dir}/verdict`,
    );
  const of = (source: string) =>
    recite().bulletin.backups?.filter((b) => b.source === source) ?? [];

  it("the purge SAIN: read, no motif", () => {
    verdict("/var/lib/maison-purge-tickets", []);
    expect(of("maison-purge-tickets")).toEqual([
      {
        source: "maison-purge-tickets",
        read: "ok",
        verdict: "SAIN",
        at: INSTANT * 1000,
        since: null,
        motifs: 0,
      },
    ]);
  });

  it("the purge MALADE with its eight motifs: counted, never recited", () => {
    verdict("/var/lib/maison-purge-tickets", PURGE);
    const { text: out, bulletin } = recite();
    expect(bulletin.backups?.find((b) => b.source === "maison-purge-tickets")).toMatchObject({
      verdict: "MALADE",
      motifs: 8,
    });
    for (const m of PURGE) expect(out).not.toContain(m);
  });

  it.each([
    ["a motif of another source", ["decisions-recule"]],
    ["a motif unknown", ["disque-plein"]],
  ])("the purge with %s: illisible", (_what, motifs) => {
    verdict("/var/lib/maison-purge-tickets", motifs);
    expect(of("maison-purge-tickets")).toEqual([
      { source: "maison-purge-tickets", read: "illisible" },
    ]);
  });

  it.each(["purges-rompue", "purges-recule", "purge-en-retard"])(
    "the store's new motif « %s »: accepted, MALADE, never recited",
    (motif) => {
      verdict("/var/lib/maison-magasin", [motif]);
      const { text: out, bulletin } = recite();
      expect(bulletin.backups?.find((b) => b.source === "maison-magasin")).toMatchObject({
        read: "ok",
        verdict: "MALADE",
        motifs: 1,
      });
      expect(out).not.toContain(motif);
    },
  );

  it("its part missing: no bulletin at all, never one without its verdicts", () => {
    ok("mv /usr/local/lib/cenacle/cenacle-bulletin-verdicts /root/part");
    const r = sh("/usr/local/bin/cenacle-bulletin", "cenacle");
    ok("mv /root/part /usr/local/lib/cenacle/cenacle-bulletin-verdicts");
    expect(r.code).not.toBe(0);
    expect(r.out).not.toContain("bulletin=1");
  });
});
