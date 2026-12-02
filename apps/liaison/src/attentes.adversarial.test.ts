// What waits for me in the house (ADR-0050), pass after pass, on a clock of
// its own: each item announced once (again if it comes back, later if Telegram
// was away); `attentes` read every 5 minutes only; a watch silent for 30
// minutes said once, its return once, never after a mere gap; the 9 h reminder
// once a day, never from a stale reading, never empty. No link, no host.
import type { Attente, AttenteLue } from "@cenacle/journal";
import { beforeEach, describe, expect, it } from "vitest";
import { type AttentesDeps, veillerAttentes } from "./attentes.ts";
import { cleAttente } from "./attentes-reponse.ts";
import type { Appel } from "./ssh.ts";

interface Ev {
  type: string;
  payload: Record<string, string | number | boolean>;
  at: Date;
}

let now: Date;
let events: Ev[];
let sent: string[];
let telegramDown: boolean;
let lectures: number;
let reponse: () => Appel;
let table: Map<string, { a: Attente; luLe: Date; annoncee: boolean }>;

const item = (ticket: string, joursAvant = 0, nature: Attente["nature"] = "ticket") => ({
  nature,
  ticket,
  ref: null,
  statut: "in_review",
  depuis: new Date(now.getTime() - joursAvant * 86_400_000 - 60_000).toISOString(),
});
const bonne = (items: unknown[]) => () => ({
  code: 0,
  out: `${JSON.stringify({ ok: true, lu: now.toISOString(), attentes: items })}\n`,
});
const refus = (categorie: string) => () => ({
  code: 1,
  out: `${JSON.stringify({ ok: false, categorie, motif: "x" })}\n`,
});

const deps: AttentesDeps = {
  attentes: {
    replace: async (list, luLe) => {
      const next = new Map<string, { a: Attente; luLe: Date; annoncee: boolean }>();
      for (const a of list) {
        next.set(cleAttente(a), { a, luLe, annoncee: table.get(cleAttente(a))?.annoncee ?? false });
      }
      table = next;
      return [...next.values()].filter((e) => !e.annoncee).map((e) => e.a);
    },
    markAnnounced: async (a) => {
      const e = table.get(cleAttente(a));
      if (e === undefined || e.annoncee) return false;
      e.annoncee = true;
      return true;
    },
    all: async (): Promise<AttenteLue[]> =>
      [...table.values()].map((e) => ({
        ...e.a,
        luLe: e.luLe,
        annonceeLe: e.annoncee ? now : null,
      })),
  },
  lire: async () => {
    lectures++;
    return reponse();
  },
  dernier: async (type, payload = {}) => {
    const match = events.filter(
      (e) => e.type === type && Object.entries(payload).every(([k, v]) => e.payload[k] === v),
    );
    return match.at(-1)?.at ?? null;
  },
  journal: { append: async (e) => void events.push({ ...e, at: now }) },
  send: async (t) => {
    if (telegramDown) throw new Error("Telegram injoignable");
    sent.push(t);
  },
  now: () => now,
};

const passe = () => veillerAttentes(deps);
const minutes = async (n: number) => {
  for (let i = 0; i < n; i++) {
    now = new Date(now.getTime() + 60_000);
    await passe();
  }
};

beforeEach(() => {
  now = new Date("2026-12-01T06:00:00Z"); // 7 h in Paris: before the reminder
  events = [];
  sent = [];
  telegramDown = false;
  lectures = 0;
  table = new Map();
  reponse = bonne([]);
});

describe("an item is announced once", () => {
  it("at first sight, then never again while it stays", async () => {
    reponse = bonne([item("GNA-79")]);
    await passe();
    await minutes(20);
    expect(sent).toEqual([expect.stringContaining("GNA-79 t'attend — ticket à toi (in_review)")]);
  });

  it("gone, then back: announced again", async () => {
    reponse = bonne([item("GNA-79")]);
    await passe();
    reponse = bonne([]);
    await minutes(5);
    reponse = bonne([item("GNA-79")]);
    await minutes(5);
    expect(sent.filter((m) => m.includes("GNA-79"))).toHaveLength(2);
  });

  it("Telegram away: not marked, announced at the next reading", async () => {
    reponse = bonne([item("GNA-79")]);
    telegramDown = true;
    await passe();
    expect(sent).toEqual([]);
    telegramDown = false;
    await minutes(5);
    expect(sent).toHaveLength(1);
  });

  it("no link, no host, no title in any message", async () => {
    reponse = bonne([item("GNA-79"), { ...item("GNA-31", 0, "question"), ref: "2225e165" }]);
    await passe();
    expect(sent.join("\n")).not.toMatch(/https?:|ts\.net|maison\.|<|>/);
  });
});

describe("`attentes` is read every 5 minutes", () => {
  it("one reading in five passes a minute apart", async () => {
    await passe();
    await minutes(4);
    expect(lectures).toBe(1);
    await minutes(1);
    expect(lectures).toBe(2);
  });
});

describe("a silence never means that nothing waits", () => {
  it("silent for 30 minutes: said once, with its category; back: said once", async () => {
    reponse = refus("base");
    await passe();
    await minutes(29);
    expect(sent).toEqual([]);
    await minutes(1);
    expect(sent).toEqual([expect.stringMatching(/ne répond plus depuis 30 min \(base\)/)]);
    await minutes(120);
    expect(sent).toHaveLength(1);
    reponse = bonne([]);
    await minutes(5);
    expect(sent.at(-1)).toBe("✅ Maison : la veille répond de nouveau.");
    await minutes(60);
    expect(sent).toHaveLength(2);
  });

  it("a stale reading is no good reading", async () => {
    reponse = () => ({
      code: 0,
      out: `${JSON.stringify({ ok: true, lu: new Date(now.getTime() - 20 * 60_000).toISOString(), attentes: [] })}\n`,
    });
    await passe();
    await minutes(30);
    expect(sent).toEqual([expect.stringContaining("(perimee)")]);
  });

  it("a gap (switch off, Mac asleep) starts the count again", async () => {
    await passe();
    now = new Date(now.getTime() + 3 * 3_600_000);
    reponse = refus("transport");
    await passe();
    expect(sent).toEqual([]);
    await minutes(29);
    expect(sent).toEqual([]);
    await minutes(1);
    expect(sent).toHaveLength(1);
  });

  it("Telegram away at the silence: said at the next pass, once", async () => {
    reponse = refus("veille");
    await passe();
    telegramDown = true;
    await minutes(31);
    telegramDown = false;
    await minutes(3);
    expect(sent.filter((m) => m.includes("ne répond plus"))).toHaveLength(1);
  });
});

describe("the 9 h reminder (Paris)", () => {
  const aNeufHeures = () => {
    now = new Date("2026-12-01T07:59:00Z"); // 8:59 in Paris
  };

  it("not before 9 h; at 9 h, once, with what waited more than 24 h", async () => {
    aNeufHeures();
    reponse = bonne([item("GNA-12", 3), item("GNA-79")]);
    await passe();
    expect(sent.some((m) => m.startsWith("📋"))).toBe(false);
    await minutes(1);
    const rappels = sent.filter((m) => m.startsWith("📋"));
    expect(rappels).toEqual([expect.stringContaining("1 chose t'attend depuis plus de 24 h")]);
    expect(rappels[0]).toContain("GNA-12");
    expect(rappels[0]).not.toContain("GNA-79");
    await minutes(120);
    expect(sent.filter((m) => m.startsWith("📋"))).toHaveLength(1);
  });

  it("the next day, again", async () => {
    aNeufHeures();
    reponse = bonne([item("GNA-12", 3)]);
    await minutes(2);
    now = new Date("2026-12-02T07:59:00Z");
    reponse = bonne([item("GNA-12", 4)]);
    await minutes(2);
    expect(sent.filter((m) => m.startsWith("📋"))).toHaveLength(2);
  });

  it("never from a stale reading; caught up the same day once fresh", async () => {
    now = new Date("2026-12-01T07:30:00Z"); // 8:30 in Paris: the last good reading
    reponse = bonne([item("GNA-12", 3)]);
    await passe();
    reponse = refus("base");
    await minutes(54); // 9:24, the last good reading is 54 minutes old
    expect(sent.some((m) => m.startsWith("📋"))).toBe(false);
    reponse = bonne([item("GNA-12", 3)]);
    await minutes(10);
    expect(sent.filter((m) => m.startsWith("📋"))).toHaveLength(1);
  });

  it("nothing old: nothing sent", async () => {
    aNeufHeures();
    reponse = bonne([item("GNA-79")]);
    await minutes(3);
    expect(sent.some((m) => m.startsWith("📋"))).toBe(false);
  });

  it("at most 20 lines, then how many more", async () => {
    aNeufHeures();
    reponse = bonne(Array.from({ length: 23 }, (_, i) => item(`GNA-${i + 1}`, 2)));
    await minutes(2);
    const rappel = sent.find((m) => m.startsWith("📋")) ?? "";
    expect(rappel.split("\n").filter((l) => l.startsWith("•"))).toHaveLength(20);
    expect(rappel).toContain("… et 3 de plus.");
  });
});
