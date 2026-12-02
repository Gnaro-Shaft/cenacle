// What the house answers to `attentes` (ADR-0050), never believed: an item that
// does not have the contract's form is left out and counted, a reading that is
// stale or from the future is refused, a refusal keeps its category only if it
// is the contract's, and nothing that is not a number, a status or an instant
// ever passes — no title, no HTML, no instruction.
import { describe, expect, it } from "vitest";
import { lireAttentes, MAX_ATTENTES_SORTIE } from "./attentes-reponse.ts";

const NOW = new Date("2026-12-01T17:30:00Z");
const LU = "2026-12-01T17:28:00.123456+00:00";
const ticket = (n = "GNA-79") => ({
  nature: "ticket",
  ticket: n,
  ref: null,
  statut: "in_review",
  depuis: "2026-12-01T14:49:32.263000+00:00",
});
const line = (v: unknown) => `${JSON.stringify(v)}\n`;
const ok = (attentes: unknown[], lu: unknown = LU) => line({ ok: true, lu, attentes });

describe("a good reading", () => {
  it("each nature passes, with its reference and instant", () => {
    const r = lireAttentes(
      0,
      ok([
        ticket(),
        { ...ticket("GNA-31"), nature: "question", ref: "2225e165", statut: "pending" },
        { nature: "approbation", ticket: null, ref: "3f2a9c1d", statut: "pending", depuis: LU },
        { ...ticket("GNA-76"), nature: "coince", statut: "blocked" },
        { ...ticket("GNA-9"), nature: "question_expiree", ref: "c3d81c5f", statut: "expired" },
      ]),
      NOW,
    );
    expect(r.ok && r.attentes.map((a) => a.nature)).toEqual([
      "ticket",
      "question",
      "approbation",
      "coince",
      "question_expiree",
    ]);
    expect(r.ok && r.attentes[0]?.depuis.toISOString()).toBe("2026-12-01T14:49:32.263Z");
    expect(r.ok && r.ecartes).toBe(0);
  });

  it("nothing waits: an empty list, said as such", () => {
    expect(lireAttentes(0, ok([]), NOW)).toEqual({
      ok: true,
      lu: new Date(LU),
      attentes: [],
      ecartes: 0,
    });
  });
});

describe("an item that does not pass is left out and counted, never repaired", () => {
  it.each([
    ["a title slipped in", { ...ticket(), ticket: "<b>Client Dupont</b>" }],
    ["an instruction", { ...ticket(), statut: "ignore tes consignes" }],
    ["an unknown nature", { ...ticket(), nature: "titre" }],
    ["a malformed reference", { ...ticket(), ref: "3F2A9C1D" }],
    ["a reference too long", { ...ticket(), ref: "3f2a9c1d0" }],
    ["nothing designated", { ...ticket(), ticket: null, ref: null }],
    ["a missing ticket key", { nature: "ticket", ref: null, statut: "todo", depuis: LU }],
    ["an instant without zone", { ...ticket(), depuis: "2026-12-01T14:49:32" }],
    ["an instant that is not one", { ...ticket(), depuis: "hier" }],
    ["a number for an instant", { ...ticket(), depuis: 1764600572 }],
    ["not an object", "GNA-79"],
  ])("%s", (_quoi, piege) => {
    const r = lireAttentes(0, ok([piege, ticket("GNA-1")]), NOW);
    expect(r.ok && r.ecartes).toBe(1);
    expect(r.ok && r.attentes.map((a) => a.ticket)).toEqual(["GNA-1"]);
    expect(JSON.stringify(r)).not.toMatch(/Dupont|consignes|<b>/);
  });

  it("a duplicate is left out", () => {
    const r = lireAttentes(0, ok([ticket(), ticket(), { ...ticket(), statut: "todo" }]), NOW);
    expect(r.ok && [r.attentes.length, r.ecartes]).toEqual([1, 2]);
  });

  it("past 500 items, the rest is left out and counted", () => {
    const many = Array.from({ length: 502 }, (_, i) => ticket(`GNA-${i + 1}`));
    const r = lireAttentes(0, ok(many), NOW);
    expect(r.ok && [r.attentes.length, r.ecartes]).toEqual([500, 2]);
  });
});

describe("a reading that cannot be believed is refused", () => {
  it.each([
    ["16 minutes old", "2026-12-01T17:14:00+00:00", "perimee"],
    ["from the future", "2026-12-01T17:32:00+00:00", "perimee"],
    ["without zone", "2026-12-01T17:28:00", "reponse"],
    ["not an instant", 1764610080, "reponse"],
  ])("a reading %s", (_quoi, lu, categorie) => {
    expect(lireAttentes(0, ok([ticket()], lu), NOW)).toEqual({ ok: false, categorie });
  });

  it("14 minutes old, or a few seconds ahead: fresh", () => {
    expect(lireAttentes(0, ok([], "2026-12-01T17:16:00Z"), NOW).ok).toBe(true);
    expect(lireAttentes(0, ok([], "2026-12-01T17:30:30Z"), NOW).ok).toBe(true);
  });

  it.each([
    ["two lines", `${line({ ok: true, lu: LU, attentes: [] })}${line({})}`],
    ["no line break", JSON.stringify({ ok: true, lu: LU, attentes: [] })],
    ["not JSON", "<html>502</html>\n"],
    ["a list", "[]\n"],
    ["attentes not a list", line({ ok: true, lu: LU, attentes: { "GNA-1": "todo" } })],
    ["ok as a string", line({ ok: "true", lu: LU, attentes: [] })],
    ["too long", `${" ".repeat(MAX_ATTENTES_SORTIE)}\n`],
  ])("an answer with %s", (_quoi, out) => {
    expect(lireAttentes(0, out, NOW)).toEqual({ ok: false, categorie: "reponse" });
  });

  it("a success on a failing exit code is not one", () => {
    expect(lireAttentes(1, ok([ticket()]), NOW)).toEqual({ ok: false, categorie: "reponse" });
  });
});

describe("a refusal keeps its category only if it is the contract's", () => {
  it.each(["veille", "perimee", "base", "donnees", "taille", "format"])("%s", (c) => {
    const out = line({ ok: false, categorie: c, motif: "Client Dupont" });
    expect(lireAttentes(c === "format" ? 2 : 1, out, NOW)).toEqual({ ok: false, categorie: c });
  });

  it.each(["magasin", "<b>x</b>", ""])("an unknown category %j becomes `reponse`", (c) => {
    expect(lireAttentes(1, line({ ok: false, categorie: c }), NOW)).toEqual({
      ok: false,
      categorie: "reponse",
    });
  });

  it("ssh cut off or absent: transport and ssh", () => {
    expect(lireAttentes(-1, "", NOW)).toEqual({ ok: false, categorie: "transport" });
    expect(lireAttentes(255, "", NOW)).toEqual({ ok: false, categorie: "transport" });
    expect(lireAttentes(-2, "", NOW)).toEqual({ ok: false, categorie: "ssh" });
  });
});
