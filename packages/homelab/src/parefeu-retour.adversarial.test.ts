// ADR-0052: never shut out. The automatic return of poser-parefeu — no
// confirmation, and the state before comes back alone: no table, or the
// version before, never nothing — and a confirmed pose that stays. Then
// eprouver-parefeu.sh, from the other VPS ("dehors"): closed where it can
// judge, ECHEC when port 22 answers, "nothing to judge" when the witness
// cannot even ping — never "closed". Real nft, real network namespaces
// (test-parefeu.ts). Skipped without Docker.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Box, docker } from "./test-homelab.ts";
import {
  calls,
  enabled,
  existing,
  ouverts,
  P,
  poser,
  reaches,
  reset,
  startFirewallBox,
  TAILNET,
  table,
  V4,
  V6,
} from "./test-parefeu.ts";

let box: Box;
beforeAll(() => {
  if (docker) box = startFirewallBox();
}, 600_000);
afterAll(() => box?.stop());

const V = "/var/lib/parefeu-cenacle";
const wait = (seconds: number) => box.sh(`sleep ${seconds}`);
const traces = (prefix: string) =>
  box.sh(`ls -d ${V}/${prefix}-* 2>/dev/null`).out.split("\n").filter(Boolean);
const rules = (text: string) => text.replace(/counter packets \d+ bytes \d+/g, "counter");

describe.skipIf(!docker)("the automatic return", { timeout: 60_000 }, () => {
  it("no confirmation: the firewall goes, alone, and port 22 answers again", () => {
    reset(box);
    // The second connection — the confirmation — fails, as a cut path would.
    const r = poser(box, "PAREFEU_DELAI=2 FAUX_SSH_RATE=2");
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/pas de confirmation : l'etat d'avant revient seul/);
    expect(table(box)).toMatch(/policy drop;/);
    expect(reaches(box, "dehors", V4, 22)).toBe(false);
    // While it waits, nothing is written for boot: a reboot now would come
    // back to the state before, not to an unconfirmed firewall.
    expect(
      existing(
        box,
        "/etc/parefeu-cenacle/parefeu.nft",
        "/etc/systemd/system/parefeu-cenacle.service",
      ),
    ).toEqual([]);
    expect(enabled(box)).toBe(false);

    wait(4);
    expect(table(box)).toBe("");
    expect(reaches(box, "dehors", V4, 22)).toBe(true);
    expect(reaches(box, "dehors", V6, 22)).toBe(true);
    expect(enabled(box)).toBe(false);
    const gone = [
      "/etc/parefeu-cenacle/parefeu.nft",
      "/etc/systemd/system/parefeu-cenacle.service",
      `${V}/en-attente`,
    ];
    expect(existing(box, ...gone)).toEqual([]);
    expect(traces("retour")).toHaveLength(1);
    // The list of ports is mine: the return leaves it.
    expect(existing(box, "/etc/parefeu-cenacle/ouverts.nft")).toHaveLength(1);
  });

  it("brings back the version before, not nothing", () => {
    reset(box);
    expect(poser(box).code).toBe(0);
    const before = rules(table(box));
    ouverts(box, "add element inet cenacle_parefeu tcp_ouverts { 80, 443, 8443 }");
    box.sh("rm -f /tmp/n-ssh");
    const r = poser(box, "PAREFEU_DELAI=2 FAUX_SSH_RATE=2");
    expect(r.code).toBe(1);
    expect(reaches(box, "dehors", V4, 8443)).toBe(true);

    wait(4);
    expect(rules(table(box))).toBe(before);
    expect(reaches(box, "dehors", V4, 8443)).toBe(false);
    expect(reaches(box, "dehors", V4, 443)).toBe(true);
    expect(reaches(box, "dehors", V4, 22)).toBe(false);
    expect(enabled(box)).toBe(true);
    expect(existing(box, "/etc/systemd/system/parefeu-cenacle.service")).toHaveLength(1);
  });

  it("a unit that does not come back at boot: no confirmation, the return comes", () => {
    reset(box);
    const r = poser(box, "PAREFEU_DELAI=2 FAUX_PAS_ACTIVE=1");
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/l'unite n'est pas activee/);
    expect(r.err).toMatch(/pas de confirmation/);
    wait(4);
    expect(table(box)).toBe("");
    expect(traces("retour")).toHaveLength(1);
    // What the confirmation had written for boot is taken back too.
    expect(
      existing(
        box,
        "/etc/parefeu-cenacle/parefeu.nft",
        "/etc/systemd/system/parefeu-cenacle.service",
      ),
    ).toEqual([]);
  });

  it("the return waits for a confirmation under way, then sees it", () => {
    reset(box);
    expect(poser(box, "PAREFEU_DELAI=2 FAUX_SSH_RATE=2").code).toBe(1);
    // A confirmation that holds the lock past the delay, then confirms.
    box.sh(
      `setsid -f flock ${V}/verrou bash -c 'sleep 4; touch ${V}/en-attente/confirme' </dev/null >/dev/null 2>&1`,
    );
    wait(6);
    expect(table(box)).toMatch(/policy drop;/);
    expect(traces("retour")).toEqual([]);
  });

  it("a table before that cannot come back: the table goes — open rather than shut out", () => {
    reset(box);
    expect(poser(box).code).toBe(0);
    box.sh("rm -f /tmp/n-ssh");
    expect(poser(box, "PAREFEU_DELAI=3 FAUX_SSH_RATE=2").code).toBe(1);
    box.sh(`echo 'ceci nest pas du nft' >> ${V}/en-attente/table.nft`);
    wait(5);
    expect(table(box)).toBe("");
    expect(reaches(box, "dehors", V4, 22)).toBe(true);
    expect(box.sh(`ls ${V}/retour-*/table-d-avant-non-remise`).code).toBe(0);
  });

  it("a confirmed pose stays when the delay is over", () => {
    reset(box);
    const r = poser(box, "PAREFEU_DELAI=2");
    expect(r.code, r.out + r.err).toBe(0);
    expect(r.out).toMatch(/pose confirmee/);
    wait(4);
    expect(table(box)).toMatch(/policy drop;/);
    expect(reaches(box, "dehors", V4, 22)).toBe(false);
    expect(existing(box, `${V}/en-attente`)).toEqual([]);
    expect(traces("avant")).toHaveLength(1);
    expect(traces("retour")).toEqual([]);
  });

  it("the timer is armed before the pose, never after", () => {
    reset(box);
    expect(poser(box).code).toBe(0);
    const order = calls(box).split("\n");
    const armed = order.findIndex((l) => l.startsWith("systemd-run"));
    const on = order.findIndex((l) => l.startsWith("systemctl enable"));
    expect(armed).toBeGreaterThanOrEqual(0);
    expect(armed).toBeLessThan(on);
    expect(order[armed]).toMatch(/--unit=parefeu-cenacle-retour --on-active=300s/);
  });

  it("the confirmation opens a new connection, never a shared one", () => {
    reset(box);
    expect(poser(box).code).toBe(0);
    const ssh = box.sh("grep '^ssh ' /tmp/appels-ssh").out.split("\n").filter(Boolean);
    expect(ssh).toHaveLength(2);
    expect(ssh[0]).not.toMatch(/ControlPath/);
    // A shared connection would pass even if the firewall cut the path.
    expect(ssh[1]).toMatch(/-o ControlMaster=no -o ControlPath=none /);
  });

  it("a timer that cannot be armed: nothing posed", () => {
    reset(box);
    const r = poser(box, "FAUX_RUN_ECHEC=1");
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/le retour automatique ne s'arme pas.*rien n'est pose/);
    expect(table(box)).toBe("");
    expect(existing(box, `${V}/en-attente`, "/etc/parefeu-cenacle/parefeu.nft")).toEqual([]);
  });

  it("nft refusing the new firewall: nothing posed, no timer armed", () => {
    reset(box);
    const broken = `rm -rf /tmp/p && cp -r ${P} /tmp/p && sed -i 's/policy drop;/policy jamais;/' /tmp/p/parefeu.nft`;
    const r = poser(box, "", broken, "/tmp/p/poser-parefeu");
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/nft refuse le nouveau pare-feu/);
    expect(table(box)).toBe("");
    expect(calls(box)).not.toMatch(/systemd-run/);
    expect(existing(box, `${V}/en-attente`)).toEqual([]);
  });
});

describe.skipIf(!docker)("eprouver-parefeu.sh, from the other VPS", { timeout: 60_000 }, () => {
  const eprouver = (args = "root@vps-exemple root@temoin", env = "") =>
    box.sh(`rm -f /tmp/n-ssh; ${env} PATH=/fake:$PATH bash ${P}/eprouver-parefeu.sh ${args}`);

  it("after the pose: closed on both public addresses, the tailnet left out", () => {
    reset(box);
    expect(poser(box).code).toBe(0);
    const r = eprouver();
    expect(r.code, r.out + r.err).toBe(0);
    expect(r.out).toContain(`ok     ${V4} : le VPS repond au ping, pas son port 22`);
    expect(r.out).toContain(`ok     ${V6} : le VPS repond au ping, pas son port 22`);
    expect(r.out + r.err).not.toContain(TAILNET);
  });

  it("without the firewall: ECHEC on each address, port 22 answers", () => {
    reset(box);
    const r = eprouver();
    expect(r.code).toBe(1);
    expect(r.err).toContain(`${V4} : le port 22 repond depuis Internet`);
    expect(r.err).toContain(`${V6} : le port 22 repond depuis Internet`);
  });

  it("one address judged, the other not: never 'closed' for all", () => {
    reset(box);
    expect(poser(box).code).toBe(0);
    // A witness without IPv6, as is common.
    box.sh("ip -n dehors -6 addr del 2001:db8::2/64 dev eth0-d");
    const r = eprouver();
    expect(r.code).toBe(3);
    expect(r.out).toContain(`ok     ${V4} : le VPS repond au ping, pas son port 22`);
    expect(r.out).toMatch(/NON JUGE sur 1/);
    expect(r.out).not.toMatch(/Ferme a Internet/);
  });

  it("a witness that cannot even ping: nothing to judge, never 'closed'", () => {
    reset(box);
    expect(poser(box).code).toBe(0);
    box.sh("ip -n dehors link set eth0-d down");
    const r = eprouver();
    expect(r.code).toBe(3);
    expect(r.out).not.toMatch(/ok .*pas son port 22/);
    expect(r.out).toMatch(/rien a juger/);
  });

  it("the VPS not answering over the tailnet: ECHEC, not 'closed'", () => {
    reset(box);
    const r = eprouver(undefined, "FAUX_SSH_RATE=1");
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/le VPS ne repond pas par le tailnet/);
  });

  it("the witness not answering: ECHEC, not 'closed'", () => {
    reset(box);
    expect(poser(box).code).toBe(0);
    const r = eprouver(undefined, "FAUX_SSH_RATE=2");
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/le temoin ne repond pas/);
  });

  it.each([
    ["no argument", ""],
    ["one argument", "root@vps-exemple"],
    ["the same machine twice", "root@vps-exemple autre@vps-exemple"],
    ["an option for an account", "-oProxyCommand=x root@temoin"],
  ])("refuses %s, before any connection", (_what, args) => {
    reset(box);
    const r = eprouver(args);
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/usage : eprouver-parefeu\.sh/);
    expect(box.sh("cat /tmp/appels-ssh 2>/dev/null").out).toBe("");
  });
});
