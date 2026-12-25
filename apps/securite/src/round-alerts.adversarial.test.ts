// What the round must not lose nor repeat (ADR-0054): a serious finding still
// open after three days is recalled once — not on Mondays, not when I took it
// in hand, not twice, and not missed after days with the Mac shut; a long
// report leaves in several messages, and only what was named is told; a review
// that did not leave is sent again.
import type { Observation } from "@cenacle/securite";
import { describe, expect, it } from "vitest";
import { runRound } from "./round.ts";
import { finding, world } from "./test-world.ts";

type World = ReturnType<typeof world>;
const go = async (w: World, ...when: string[]) => {
  for (const t of when) {
    w.at(t);
    await runRound(w.deps);
  }
};
const recalls = (w: World) => w.sent.filter((s) => s.text.includes("⏰ Toujours pas réglé"));
/** Every morning, 7:30, over these days of October 2026 (the 12th and 19th are Mondays). */
const mornings = (...days: number[]) =>
  days.map((d) => `2026-10-${String(d).padStart(2, "0")}T07:30:00`);

describe("the reminder", () => {
  it("high, first seen on Tuesday: recalled on Friday, once, with its button", async () => {
    const w = world([finding("sip_off", "eleve")]);
    await go(w, "2026-10-13T06:00:00", "2026-10-13T06:15:00", ...mornings(13, 14, 15));
    expect(recalls(w)).toHaveLength(0);
    await go(w, ...mornings(16), "2026-10-16T07:45:00", ...mornings(17, 18));
    expect(recalls(w)).toHaveLength(1);
    expect(recalls(w)[0]?.buttons).toEqual([1]);
    expect(recalls(w)[0]?.text).toMatch(/0 nouveau\(x\).*1 rappel\(s\)/);
  });

  it("a medium backup or purge is recalled; any other medium finding is not", async () => {
    const purge: Observation = {
      ...finding("sauvegarde", "moyen"),
      occurrence: "maison-purge-tickets",
      params: { source: "maison-purge-tickets" },
    };
    const w = world([purge, finding("firewall_off", "moyen")]);
    await go(w, "2026-10-13T06:00:00", "2026-10-13T06:15:00", ...mornings(13, 14, 15, 16, 17));
    expect(recalls(w)).toHaveLength(1);
    expect(recalls(w)[0]?.buttons).toEqual([1]);
  });

  it("taken in hand: no reminder, I answered already", async () => {
    const w = world([finding("sip_off", "eleve")]);
    await go(w, "2026-10-13T06:00:00", "2026-10-13T06:15:00", ...mornings(13));
    const row = w.store.rows[0];
    if (row === undefined) throw new Error("no finding");
    w.store.rows[0] = { ...row, status: "pris_en_charge", decidedAt: row.firstSeen };
    await go(w, ...mornings(14, 15, 16, 17));
    expect(recalls(w)).toHaveLength(0);
  });

  it("due on a Monday: the review names it, no reminder besides", async () => {
    const w = world([finding("sip_off", "eleve")]);
    await go(w, "2026-10-09T06:00:00", "2026-10-09T06:15:00", ...mornings(9, 10, 11, 12, 13, 14));
    const review = w.sent.filter((s) => s.text.includes("Bilan sécurité"));
    // Due on Monday the 12th at 6:00.
    expect(review).toHaveLength(1);
    expect(review[0]?.text).toContain("sip_off");
    expect(recalls(w)).toHaveLength(0);
  });

  it("the Mac shut from the 14th to the 17th: recalled by the first report after", async () => {
    const w = world([finding("sip_off", "eleve")]);
    await go(w, "2026-10-13T06:00:00", "2026-10-13T06:15:00", ...mornings(13), ...mornings(18));
    expect(recalls(w)).toHaveLength(1);
  });

  it("the message did not leave: recalled next round, and once", async () => {
    const w = world([finding("sip_off", "eleve")]);
    await go(w, "2026-10-13T06:00:00", "2026-10-13T06:15:00", ...mornings(13, 14, 15));
    w.failing(true);
    w.at("2026-10-16T07:30:00");
    await expect(runRound(w.deps)).rejects.toThrow(/Telegram/);
    w.failing(false);
    await go(w, "2026-10-16T07:45:00", ...mornings(17));
    expect(recalls(w)).toHaveLength(1);
  });

  it("told for the first time by this very report: not recalled in the same breath", async () => {
    const w = world([finding("sip_off", "eleve")]);
    await go(w, "2026-10-13T06:00:00");
    // Seen once, then again four days later: opened by the report itself.
    await go(w, ...mornings(17));
    expect(w.sent).toHaveLength(1);
    expect(recalls(w)).toHaveLength(0);
  });
});

describe("a long report", () => {
  const flood = Array.from({ length: 30 }, (_, i) => ({
    ...finding("firewall_off", "moyen"),
    occurrence: String(i),
    title: `Constat ${i} ${"t".repeat(200)}`,
  }));

  it("leaves in several messages; each finding is named once, its button with it", async () => {
    const w = world(flood);
    await go(w, "2026-10-13T06:00:00", "2026-10-13T06:15:00", ...mornings(13, 14));
    expect(w.sent.length).toBeGreaterThan(1);
    const buttons = w.sent.flatMap((s) => [...s.buttons]);
    expect([...buttons].sort((a, b) => a - b)).toEqual(flood.map((_, i) => i + 1));
    for (const s of w.sent) for (const id of s.buttons) expect(s.text).toContain(`n°${id},`);
  });

  it("the second message fails: the first is not said again, the rest is", async () => {
    const w = world(flood);
    await go(w, "2026-10-13T06:00:00", "2026-10-13T06:15:00");
    const { send } = w.deps;
    let sends = 0;
    w.at("2026-10-13T07:30:00");
    await expect(
      runRound({
        ...w.deps,
        send: async (text, buttons) => {
          sends += 1;
          if (sends === 2) throw new Error("Telegram unreachable");
          return send(text, buttons);
        },
      }),
    ).rejects.toThrow(/Telegram/);
    await go(w, "2026-10-13T07:45:00", ...mornings(14));
    const buttons = w.sent.flatMap((s) => [...s.buttons]);
    expect(new Set(buttons).size).toBe(buttons.length);
    expect(buttons).toHaveLength(flood.length);
  });

  it("more than fits in the last message: the rest is not told, and comes next", async () => {
    const huge = Array.from({ length: 150 }, (_, i) => ({
      ...finding("firewall_off", "moyen"),
      occurrence: String(i),
      title: `Constat ${i} ${"t".repeat(250)}`,
    }));
    const w = world(huge);
    await go(w, "2026-10-13T06:00:00", "2026-10-13T06:15:00", ...mornings(13));
    expect(w.sent.at(-1)?.text).toMatch(/\+ \d+ autre\(s\)/);
    expect(w.store.rows.filter((r) => r.so).length).toBeLessThan(150);
    await go(w, ...mornings(14, 15, 16, 17));
    expect(w.store.rows.every((r) => r.so)).toBe(true);
  });
});

describe("the Monday review", () => {
  it("did not leave: sent again next round, then not any more", async () => {
    const w = world([]);
    w.failing(true);
    w.at("2026-10-12T07:30:00");
    await expect(runRound(w.deps)).rejects.toThrow(/Telegram/);
    w.failing(false);
    await go(w, "2026-10-12T07:45:00", "2026-10-12T08:00:00");
    expect(w.sent.filter((s) => s.text.includes("Bilan sécurité"))).toHaveLength(1);
  });
});
