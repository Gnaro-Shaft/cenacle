// « Ce qui t'attend » on the page (ADR-0050): a watch off or unreadable shows
// nothing; a silent one says so before its last list; a failed reading says
// its category and its age; an item is said by its number, its nature and its
// status — and whatever odd value comes, it is shown as text, never as markup.
import { describe, expect, it } from "vitest";
import { depuis, etatAttentes, ligneAttente } from "./attentes-rules.ts";
import type { AttentesView, AttenteView } from "./liaison-api.ts";

const NOW = Date.parse("2026-12-01T17:30:00Z");
const base: AttentesView = {
  interrupteur: "actif",
  lecture: { le: "2026-12-01T17:27:00Z", issue: "lu", categorie: null },
  muette: false,
  elements: [],
};
const e = (over: Partial<AttenteView> = {}): AttenteView => ({
  nature: "ticket",
  ticket: "GNA-79",
  ref: null,
  statut: "in_review",
  depuis: "2026-12-01T14:49:32Z",
  annoncee: true,
  ...over,
});

describe("how the watch is doing", () => {
  it("read: its age, the items shown", () => {
    expect(etatAttentes(base, NOW)).toEqual({
      ton: "normal",
      texte: "Ce qui t'attend : lu il y a 3 min.",
      montrer: true,
    });
  });

  it.each(["coupe", "illisible"] as const)("%s: nothing shown", (interrupteur) => {
    const r = etatAttentes({ ...base, interrupteur, muette: true }, NOW);
    expect([r.ton, r.montrer]).toEqual(["verrou", false]);
  });

  it("silent: said first, even with a reading that looks fine", () => {
    const r = etatAttentes({ ...base, muette: true }, NOW);
    expect(r.ton).toBe("alerte");
    expect(r.texte).toContain("un silence ne veut pas dire que rien ne t'attend");
  });

  it("never read: nothing shown as if it were empty", () => {
    expect(etatAttentes({ ...base, lecture: null }, NOW)).toMatchObject({
      ton: "alerte",
      montrer: false,
    });
  });

  it("a failed reading: its category and age", () => {
    const r = etatAttentes(
      { ...base, lecture: { le: "2026-12-01T15:30:00Z", issue: "echec", categorie: "base" } },
      NOW,
    );
    expect(r).toMatchObject({
      ton: "alerte",
      texte: expect.stringContaining("(base), il y a 2 h"),
    });
  });
});

describe("how an item is said", () => {
  it("number, nature, status, age", () => {
    expect(ligneAttente(e(), NOW)).toBe("GNA-79 — ticket à toi (in_review), il y a 2 h");
  });

  it("a question by its number and reference; an approval by its reference", () => {
    expect(ligneAttente(e({ nature: "question", ticket: "GNA-31", ref: "2225e165" }), NOW)).toMatch(
      /^GNA-31 \(réf\. 2225e165\) — question d'un agent/,
    );
    expect(ligneAttente(e({ nature: "approbation", ticket: null, ref: "3f2a9c1d" }), NOW)).toMatch(
      /^réf\. 3f2a9c1d — approbation/,
    );
  });

  it("an unknown nature is shown as it came, as text", () => {
    const odd = e({ nature: "<b>x</b>" as AttenteView["nature"] });
    expect(ligneAttente(odd, NOW)).toContain("<b>x</b>");
  });

  it.each([
    ["2026-12-01T17:29:40Z", "à l'instant"],
    ["2026-12-01T17:00:00Z", "il y a 30 min"],
    ["2026-11-30T17:30:00Z", "il y a 24 h"],
    ["2026-11-26T17:30:00Z", "il y a 5 j"],
    ["2026-12-01T18:00:00Z", "à l'instant"],
  ])("%s is %s", (iso, attendu) => {
    expect(depuis(iso, NOW)).toBe(attendu);
  });
});
