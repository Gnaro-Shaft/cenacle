// ADR-0052: the VPS firewall, on the real nft, in a throwaway Debian with real
// network namespaces (test-parefeu.ts). What the posed firewall really lets
// through, in IPv4 and IPv6; the others' tables, and their bans, left alone; a
// second pose that doubles nothing; every refusal of poser-parefeu, before
// anything is posed. The automatic return and the trial from the other VPS
// live in parefeu-retour.adversarial.test.ts. Skipped without Docker.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Box, docker, ROOT } from "./test-homelab.ts";
import {
  calls,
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

const source = (name: string) => readFileSync(join(ROOT, "deploy/homelab/parefeu", name), "utf8");
const code = (text: string) =>
  text
    .split("\n")
    .filter((l) => !l.trim().startsWith("#"))
    .join("\n");
/** The rules, counters set aside: what a second pose must not change. */
const rules = (text: string) => text.replace(/counter packets \d+ bytes \d+/g, "counter");

describe("the files themselves", () => {
  it("never empty the whole ruleset: fail2ban's and Tailscale's rules would go", () => {
    expect(code(source("parefeu.nft"))).not.toMatch(/flush/);
    expect(code(source("parefeu-cenacle-retour"))).not.toMatch(/flush/);
    expect(code(source("parefeu.nft"))).toMatch(/policy drop;/);
  });

  it("the unit comes after nftables.service, before the network, and stopping it opens nothing", () => {
    const unit = source("parefeu-cenacle.service");
    expect(unit).toMatch(/^After=nftables\.service$/m);
    expect(unit).toMatch(/^Before=network-pre\.target/m);
    expect(unit).not.toMatch(/^ExecStop/m);
  });

  it("the example never opens tcp/22", () => {
    expect(code(source("ouverts.exemple.nft"))).not.toMatch(/tcp_ouverts \{[^}]*\b22\b/);
  });
});

describe.skipIf(!docker)(
  "what the posed firewall lets through, on real packets",
  { timeout: 60_000 },
  () => {
    beforeAll(() => {
      reset(box);
      const r = poser(box);
      expect(r.code, r.out + r.err).toBe(0);
    }, 60_000);

    it.each([[V4], [V6]])("from Internet, port 22 of %s: closed", (address) => {
      expect(reaches(box, "dehors", address, 22)).toBe(false);
    });

    it("from the tailnet, port 22: open", () => {
      expect(reaches(box, "tailnet", TAILNET, 22)).toBe(true);
    });

    it.each([
      [V4, 80],
      [V4, 443],
      [V6, 80],
      [V6, 443],
    ])("from Internet, %s port %i, in ouverts.nft: open", (address, port) => {
      expect(reaches(box, "dehors", address, port)).toBe(true);
    });

    it.each([[V4], [V6]])(
      "from Internet, a listening port that is not in the list, on %s: closed",
      (address) => {
        expect(reaches(box, "dehors", address, 8443)).toBe(false);
      },
    );

    it("ping still answers, in IPv4 and IPv6 — IPv6 cannot work without ICMPv6", () => {
      expect(box.sh(`ip netns exec dehors ping -c 1 -W 2 ${V4}`).code).toBe(0);
      expect(box.sh(`ip netns exec dehors ping -c 1 -W 2 ${V6}`).code).toBe(0);
    });

    it("the refusals are counted, never with an address", () => {
      const t = table(box);
      expect(t).toMatch(/counter packets [1-9]\d* bytes \d+ comment "refus"/);
      expect(t).not.toMatch(/192\.0\.2\.2|2001:db8::2/);
    });
  },
);

describe.skipIf(!docker)("a pose next to fail2ban and Tailscale", { timeout: 60_000 }, () => {
  it("leaves the others' tables alone, and their bans still hold", () => {
    reset(box);
    const other = box.sh(`nft -f - <<'X'
table inet f2b-table {
  set addr-set-sshd { type ipv4_addr; elements = { 192.0.2.2 }; }
  chain f2b-chain {
    type filter hook input priority filter - 1;
    tcp dport 443 ip saddr @addr-set-sshd drop
  }
}
X`);
    expect(other.code, other.err).toBe(0);
    const r = poser(box);
    expect(r.code, r.out + r.err).toBe(0);
    expect(box.sh("nft list table inet f2b-table").out).toMatch(/192\.0\.2\.2/);
    // Their drop is final: an accept in our table does not undo it.
    expect(reaches(box, "dehors", V4, 443)).toBe(false);
    expect(reaches(box, "dehors", V6, 443)).toBe(true);
  });

  it("a second pose doubles nothing", () => {
    reset(box);
    expect(poser(box).code).toBe(0);
    const once = rules(table(box));
    expect(once).toMatch(/policy drop;/);
    const r = poser(box);
    expect(r.code, r.out + r.err).toBe(0);
    expect(rules(table(box))).toBe(once);
  });

  it("warns when udp/68 is missing: a VPS on DHCP would lose its address", () => {
    reset(box);
    ouverts(box, "add element inet cenacle_parefeu udp_ouverts { 41641 }");
    const r = poser(box);
    expect(r.code, r.out + r.err).toBe(0);
    expect(r.out).toMatch(/ATTENTION .*udp\/68 n'est pas ouvert/);
    reset(box);
    expect(poser(box).out).not.toMatch(/udp\/68/);
  });

  it("a comment after a list is no port", () => {
    reset(box);
    ouverts(box, "add element inet cenacle_parefeu tcp_ouverts { 443 } # 22 un jour ?");
    const r = poser(box);
    expect(r.code, r.out + r.err).toBe(0);
    expect(reaches(box, "dehors", V4, 22)).toBe(false);
    expect(reaches(box, "dehors", V4, 443)).toBe(true);
  });
});

describe.skipIf(!docker)(
  "poser-parefeu refuses, before anything is posed",
  { timeout: 60_000 },
  () => {
    /** Nothing posed, no timer, no copy left, and port 22 still open as before. */
    function nothingPosed(pending = false) {
      expect(table(box)).toBe("");
      expect(calls(box)).not.toMatch(/systemd-run|enable/);
      const left = [
        "/etc/parefeu-cenacle/parefeu.nft",
        "/etc/systemd/system/parefeu-cenacle.service",
      ];
      left.push("/root/parefeu.nft.cenacle", "/root/parefeu-cenacle-retour.cenacle");
      if (!pending) left.push("/var/lib/parefeu-cenacle/en-attente");
      expect(existing(box, ...left)).toEqual([]);
      expect(reaches(box, "dehors", V4, 22)).toBe(true);
    }

    it.each([
      ["no argument", ""],
      ["two arguments", "root@a root@b"],
      ["an option for an account", "-oProxyCommand=x"],
      ["a VPS without an account", "vps-exemple"],
    ])("refuses %s, before any connection", (_what, args) => {
      reset(box);
      const r = poser(box, "", "true", `${P}/poser-parefeu`, args);
      expect(r.code).toBe(2);
      expect(r.err).toMatch(/usage : poser-parefeu <compte@vps>/);
      expect(box.sh("cat /tmp/appels-ssh 2>/dev/null").out).toBe("");
    });

    it.each([["0"], ["abc"], ["10000"]])("refuses a delay of %s seconds", (delay) => {
      reset(box);
      const r = poser(box, `PAREFEU_DELAI=${delay}`);
      expect(r.code).toBe(2);
      expect(r.err).toMatch(/PAREFEU_DELAI/);
    });

    it.each([
      [
        "a session over the public address",
        "FAUX_CONNEXION='198.51.100.7 50000 192.0.2.1 22'",
        "true",
        /n'arrive pas par le tailnet/,
      ],
      [
        "a session without SSH_CONNECTION",
        "FAUX_CONNEXION=''",
        "true",
        /n'arrive pas par le tailnet/,
      ],
      [
        "an address just outside the tailnet",
        "FAUX_CONNEXION='1.2.3.4 5 100.128.0.1 22'",
        "true",
        /n'arrive pas par le tailnet/,
      ],
      [
        "no tailscale0",
        "",
        "ip link set tailscale0 down && ip link set tailscale0 name ts-cache",
        /pas d'interface tailscale0/,
      ],
      ["Docker on the VPS", "", "touch /run/docker.sock", /Docker est sur ce VPS/],
      ["no ouverts.nft", "", "rm /etc/parefeu-cenacle/ouverts.nft", /ouverts\.nft absent/],
      [
        "an ouverts.nft that is a link",
        "",
        "cd /etc/parefeu-cenacle && mv ouverts.nft o && ln -s o ouverts.nft",
        /absent/,
      ],
      [
        "an ouverts.nft others may write",
        "",
        "chmod 666 /etc/parefeu-cenacle/ouverts.nft",
        /ecrit par lui seul/,
      ],
      [
        "an ouverts.nft that is not root's",
        "",
        "chown nobody /etc/parefeu-cenacle/ouverts.nft",
        /doit etre a root/,
      ],
      ["a directory others may write", "", "chmod 777 /etc/parefeu-cenacle", /ecrit par lui seul/],
      ["copies swapped for a link", "FAUX_LIEN=1", "true", /n'est pas un fichier de root/],
    ])("%s", (_what, env, setup, said) => {
      reset(box);
      const r = poser(box, env, setup);
      expect(r.code, r.out + r.err).toBe(1);
      expect(r.err).toMatch(said);
      nothingPosed();
    });

    it("a pose already waiting for its confirmation", () => {
      reset(box);
      const r = poser(box, "", "mkdir -p /var/lib/parefeu-cenacle/en-attente");
      expect(r.code).toBe(1);
      expect(r.err).toMatch(/attend deja sa confirmation/);
      nothingPosed(true);
    });

    it.each([
      ["tcp/22 alone", "add element inet cenacle_parefeu tcp_ouverts { 22 }", /ouvre tcp\/22/],
      [
        "tcp/22 among others, without spaces",
        "add element inet cenacle_parefeu tcp_ouverts {80,443,22}",
        /ouvre tcp\/22/,
      ],
      // nft reads a leading zero as octal: 026 is 22, 0x16 too.
      [
        "tcp/22 written 026, octal",
        "add element inet cenacle_parefeu tcp_ouverts { 443, 026 }",
        /pas une liste/,
      ],
      [
        "tcp/22 written 0x16",
        "add element inet cenacle_parefeu tcp_ouverts { 0x16 }",
        /pas une liste/,
      ],
      [
        "a harmless 080, refused all the same",
        "add element inet cenacle_parefeu tcp_ouverts { 080 }",
        /pas une liste/,
      ],
      ["the whole ruleset emptied", "flush ruleset", /pas une liste de ports/],
      [
        "a rule that opens everything",
        "add rule inet cenacle_parefeu entree accept",
        /pas une liste de ports/,
      ],
      [
        "a list hiding a second command",
        "add element inet cenacle_parefeu tcp_ouverts { 443 }; flush ruleset",
        /pas une liste/,
      ],
      [
        "a list for another table",
        "add element inet filter tcp_ouverts { 443 }",
        /pas une liste de ports/,
      ],
      [
        "a range",
        "add element inet cenacle_parefeu tcp_ouverts { 1-65535 }",
        /pas une liste de ports/,
      ],
      [
        "an empty list",
        "add element inet cenacle_parefeu tcp_ouverts { }",
        /pas une liste de ports/,
      ],
      ["port 0", "add element inet cenacle_parefeu udp_ouverts { 0 }", /pas une liste de ports/],
      ["port 70000", "add element inet cenacle_parefeu udp_ouverts { 70000 }", /hors de 1 a 65535/],
    ])("an ouverts.nft with %s", (_what, body, said) => {
      reset(box);
      ouverts(box, body);
      const r = poser(box);
      expect(r.code, r.out + r.err).toBe(1);
      expect(r.err).toMatch(said);
      nothingPosed();
    });
  },
);
