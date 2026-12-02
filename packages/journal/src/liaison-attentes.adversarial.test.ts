// What waits for me in the house (ADR-0050), in the real database: each
// reading replaces the last, an item no longer reported is erased and is new
// again if it comes back, an item is announced once, and the table refuses
// what does not have the contract's form.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { type Attente, createLiaisonAttentes } from "./liaison-attentes.ts";
import { appConnection } from "./test-db.ts";

const sql = appConnection();
afterAll(async () => {
  await sql.end();
});
const attentes = createLiaisonAttentes(sql);
const DEPUIS = new Date("2026-12-01T14:49:32Z");
const T = (n: number) => new Date(Date.UTC(2026, 11, 1, 18, n));
const ticket = (n: string, statut = "in_review"): Attente => ({
  nature: "ticket",
  ticket: n,
  ref: null,
  statut,
  depuis: DEPUIS,
});
const question = (ref: string, t: string | null = "GNA-31"): Attente => ({
  nature: "question",
  ticket: t,
  ref,
  statut: "pending",
  depuis: DEPUIS,
});

beforeEach(async () => {
  await attentes.replace([], T(0));
});

describe("each reading replaces the last", () => {
  it("upserted, and an item no longer reported is erased", async () => {
    await attentes.replace([ticket("GNA-1"), ticket("GNA-2")], T(1));
    await attentes.replace([ticket("GNA-2", "todo")], T(2));
    const all = await attentes.all();
    expect(all.map((a) => [a.ticket, a.statut])).toEqual([["GNA-2", "todo"]]);
    expect(all[0]?.luLe).toEqual(T(2));
  });

  it("the same ticket under two natures, or two questions on one ticket, are distinct", async () => {
    const coince: Attente = { ...ticket("GNA-31"), nature: "coince", statut: "blocked" };
    await attentes.replace(
      [ticket("GNA-31"), coince, question("aaaa0001"), question("aaaa0002")],
      T(1),
    );
    expect(await attentes.all()).toHaveLength(4);
  });

  it("a reading refused half-way leaves the last one whole", async () => {
    await attentes.replace([ticket("GNA-4")], T(1));
    await expect(
      attentes.replace([ticket("GNA-5"), ticket("pas un ticket")], T(2)),
    ).rejects.toBeDefined();
    expect((await attentes.all()).map((a) => a.ticket)).toEqual(["GNA-4"]);
  });
});

describe("an item is announced once, and again if it comes back", () => {
  it("new at first sight; announced, not new any more", async () => {
    expect(await attentes.replace([ticket("GNA-10")], T(1))).toEqual([ticket("GNA-10")]);
    expect(await attentes.markAnnounced(ticket("GNA-10"), T(1))).toBe(true);
    expect(await attentes.markAnnounced(ticket("GNA-10"), T(1))).toBe(false);
    expect(await attentes.replace([ticket("GNA-10", "todo")], T(2))).toEqual([]);
  });

  it("gone, then back: new again", async () => {
    await attentes.replace([ticket("GNA-11")], T(1));
    await attentes.markAnnounced(ticket("GNA-11"), T(1));
    await attentes.replace([], T(2));
    expect(await attentes.replace([ticket("GNA-11")], T(3))).toHaveLength(1);
  });

  it("an item without ticket (an approval) is marked by its reference", async () => {
    const a: Attente = {
      nature: "approbation",
      ticket: null,
      ref: "3f2a9c1d",
      statut: "pending",
      depuis: DEPUIS,
    };
    await attentes.replace([a], T(1));
    expect(await attentes.markAnnounced({ ...a, ref: "3f2a9c1e" }, T(1))).toBe(false);
    expect(await attentes.markAnnounced(a, T(1))).toBe(true);
  });
});

describe("the table refuses what does not have the contract's form", () => {
  const refused = async (a: Attente) => {
    await expect(attentes.replace([a], T(1))).rejects.toBeDefined();
  };

  it("a malformed ticket, reference, status or nature", async () => {
    await refused(ticket("gna-1"));
    await refused(ticket("GNA-1; drop table liaison_attentes"));
    await refused(question("ZZZZ0001"));
    await refused(question("aaaa00011"));
    await refused({ ...ticket("GNA-20"), statut: "Done!" });
    await refused({ ...ticket("GNA-21"), nature: "titre" as Attente["nature"] });
  });

  it("an item that designates nothing", async () => {
    await refused({ ...ticket("GNA-22"), ticket: null });
  });
});
