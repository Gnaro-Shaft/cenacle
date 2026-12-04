// Shared by the firewall's tests (ADR-0052): the throwaway Debian of
// test-homelab.ts, with real network namespaces — "dehors" stands for
// Internet, "tailnet" for the tailnet, behind an interface named tailscale0 —
// a listener on ports 22, 80, 443 and 8443 in IPv4 and IPv6, and fakes for
// ssh, scp, sudo, systemctl and systemd-run (no systemd in the box: the
// return's timer is a sleep). Never a real address: 192.0.2.0/24,
// 2001:db8::/32, 100.64.0.0/10.
import { expect } from "vitest";
import { type Box, buildImage, q, startBox } from "./test-homelab.ts";

export const P = "/d/homelab/parefeu";
export const V4 = "192.0.2.1";
export const V6 = "2001:db8::1";
export const TAILNET = "100.64.0.1";

const FAKES: Record<string, string> = {
  // The remote command runs here, as root, in "dehors" for the witness. Its
  // SSH_CONNECTION says the tailnet, unless FAUX_CONNEXION says otherwise;
  // the FAUX_SSH_RATE-th call fails, as a cut path would.
  ssh: `echo "ssh $*" >> /tmp/appels-ssh
n=$(( $(cat /tmp/n-ssh 2>/dev/null || echo 0) + 1 )); echo $n > /tmp/n-ssh
[ "$n" = "\${FAUX_SSH_RATE:-0}" ] && exit 255
hote=""; while [ $# -gt 1 ]; do case "$1" in -o) shift 2 ;; -*) shift ;; *) hote="\${hote:-$1}"; shift ;; esac; done
export SSH_CONNECTION="\${FAUX_CONNEXION-100.64.0.9 50000 100.64.0.1 22}"
case "$hote" in *temoin*) exec ip netns exec dehors bash -c "$1" ;; *) exec bash -c "$1" ;; esac`,
  scp: `echo "scp $*" >> /tmp/appels-ssh
files=(); for a in "$@"; do [ "\${a#-}" = "$a" ] && files+=("$a"); done
dest="\${files[-1]#*:}"; unset 'files[-1]'; [ "\${dest#/}" = "$dest" ] && dest="$HOME/$dest"
cp "\${files[@]}" "$dest"
# Another account swapping the copy for a link, before root installs it.
[ -n "\${FAUX_LIEN:-}" ] && rm -f "$dest" && ln -s /etc/shadow "$dest"; true`,
  sudo: `[ "$1" = -n ] && shift; exec "$@"`,
  systemctl: `echo "systemctl $*" >> /tmp/appels
case "$1" in
  enable) touch "/tmp/active-$2" ;;
  disable) rm -f "/tmp/active-$2" ;;
  is-enabled) [ -z "\${FAUX_PAS_ACTIVE:-}" ] && [ -e "/tmp/active-$2" ] ;;
  stop) [ "$2" != parefeu-cenacle-retour.timer ] || pkill -f "faux-minuteu[r]" || true ;;
esac`,
  "systemd-run": `echo "systemd-run $*" >> /tmp/appels
[ -z "\${FAUX_RUN_ECHEC:-}" ] || exit 1
d=""; while [ $# -gt 0 ]; do case "$1" in --on-active=*) d="\${1#*=}"; d="\${d%s}"; shift ;; --*) shift ;; *) break ;; esac; done
setsid -f bash -c '# faux-minuteur
sleep "$0"; exec "$@"' "$d" "$@" </dev/null >/dev/null 2>&1`,
};

const LISTENER = `import socket, sys, threading
def serve(port):
    s = socket.socket(socket.AF_INET6, socket.SOCK_STREAM)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
    s.bind(("::", port))
    s.listen()
    while True:
        c, _ = s.accept()
        c.close()
for p in sys.argv[1:]:
    threading.Thread(target=serve, args=(int(p),)).start()`;

const NETWORK = `set -e
ip netns add dehors; ip netns add tailnet
ip link add eth0 type veth peer name eth0-d netns dehors
ip addr add ${V4}/24 dev eth0; ip -6 addr add ${V6}/64 dev eth0 nodad; ip link set eth0 up
ip -n dehors link set lo up; ip -n dehors addr add 192.0.2.2/24 dev eth0-d
ip -n dehors -6 addr add 2001:db8::2/64 dev eth0-d nodad; ip -n dehors link set eth0-d up
ip link add tailscale0 type veth peer name ts-t netns tailnet
ip addr add ${TAILNET}/24 dev tailscale0; ip link set tailscale0 up
ip -n tailnet link set lo up; ip -n tailnet addr add 100.64.0.2/24 dev ts-t; ip -n tailnet link set ts-t up
printf '%s\\n' ${q(LISTENER)} > /tmp/ecoute.py
setsid -f python3 /tmp/ecoute.py 22 80 443 8443 </dev/null >/dev/null 2>&1
sleep 1`;

/** The box, its two networks, the listener and the fakes. */
export function startFirewallBox(): Box {
  buildImage();
  const box = startBox({ network: true });
  for (const [name, body] of Object.entries(FAKES)) {
    box.sh(`mkdir -p /fake && printf '%s\\n' ${q(`#!/bin/bash\n${body}`)} > /fake/${name}`);
  }
  box.sh("chmod 755 /fake/*");
  const r = box.sh(NETWORK);
  expect(r.code, r.err).toBe(0);
  return box;
}

/** Nothing posed, the example's ports, every link up, no trace of an earlier test. */
export function reset(box: Box): void {
  // The pattern never matches this very command line, which carries it too.
  box.sh(`pkill -f "faux-minuteu[r]"; nft delete table inet cenacle_parefeu 2>/dev/null; nft delete table inet f2b-table 2>/dev/null
    rm -rf /etc/parefeu-cenacle /var/lib/parefeu-cenacle /etc/systemd/system/parefeu-cenacle.service /run/docker.sock
    rm -f /tmp/appels /tmp/appels-ssh /tmp/n-ssh /tmp/active-* /root/*.cenacle
    mkdir -p /etc/systemd/system && mkdir -m 755 /etc/parefeu-cenacle
    install -m 644 ${P}/ouverts.exemple.nft /etc/parefeu-cenacle/ouverts.nft
    if ip link show ts-cache >/dev/null 2>&1; then ip link set ts-cache name tailscale0; ip link set tailscale0 up; fi
    ip -n dehors link set eth0-d up; ip -n dehors -6 addr add 2001:db8::2/64 dev eth0-d nodad 2>/dev/null; true`);
}

/** poser-parefeu, after an optional shell setup, with env assignments before it. */
export const poser = (
  box: Box,
  env = "",
  setup = "true",
  script = `${P}/poser-parefeu`,
  args = "root@vps-exemple",
) => box.sh(`${setup}; ${env} PATH=/fake:$PATH bash ${script} ${args}`);

/** ouverts.nft rewritten, root's and 0644. */
export const ouverts = (box: Box, body: string) =>
  box.sh(
    `printf '%s\\n' ${q(body)} > /etc/parefeu-cenacle/ouverts.nft && chmod 644 /etc/parefeu-cenacle/ouverts.nft`,
  );

/** Can `from` open a TCP connection to address:port? */
export const reaches = (box: Box, from: "dehors" | "tailnet", address: string, port: number) =>
  box.sh(
    `ip netns exec ${from} timeout 2 bash -c 'exec 3<>"/dev/tcp/$0/$1"' ${address} ${port} 2>/dev/null`,
  ).code === 0;

/** The table as loaded, or "" without it. */
export const table = (box: Box) => box.sh("nft -n list table inet cenacle_parefeu 2>/dev/null").out;

/** What the fakes of systemctl and systemd-run were asked. */
export const calls = (box: Box) => box.sh("cat /tmp/appels 2>/dev/null").out;

/** Is the unit enabled, for the fake systemctl? */
export const enabled = (box: Box) =>
  box.sh("[ -e /tmp/active-parefeu-cenacle.service ]").code === 0;

/** Which of these paths exist. */
export const existing = (box: Box, ...paths: string[]) =>
  box
    .sh(`for f in ${paths.join(" ")}; do [ -e "$f" ] && echo "$f"; done; true`)
    .out.split("\n")
    .filter(Boolean);
