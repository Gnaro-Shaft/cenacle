// Shared by the bulletin's tests of version 4 (ADR-0053): a throwaway Debian
// with sudo, acl and needrestart (what install.sh --bulletin-seul needs),
// deploy/serveurs mounted read-only at /d, no network. Its awk is mawk, as on
// the servers. Skipped where Docker or the base image is absent (the CI).
import { execFileSync, spawnSync } from "node:child_process";
import { join } from "node:path";

const BASE = process.env.CENACLE_TEST_DEBIAN_IMAGE ?? "debian:stable-slim";
const IMAGE = "cenacle-test-bulletin-seul:2";
const DEPLOY = join(import.meta.dirname, "..", "..", "..", "deploy", "serveurs");

/** Docker and the base image already here (never on the CI): else the tests are skipped. */
export const docker = (() => {
  try {
    execFileSync("docker", ["image", "inspect", BASE], { stdio: "ignore", timeout: 15_000 });
    return true;
  } catch {
    return false;
  }
})();

/** Bytes for bash, whatever they hold (a NUL included): decoded by base64 -d. */
export const b64 = (s: string) => Buffer.from(s).toString("base64");

export interface Debian {
  /** bash -c in the container, as root or as `user`; stdout and stderr together. */
  sh(command: string, user?: string): { code: number; out: string };
  stop(): void;
}

/** The container, the image built once; install.sh --bulletin-seul run in it. */
export function startDebian(prefix: string): Debian {
  const dockerfile = [
    "ARG BASE",
    "FROM $BASE",
    "RUN apt-get update && apt-get install -y --no-install-recommends sudo acl needrestart && rm -rf /var/lib/apt/lists/*",
  ].join("\n");
  execFileSync("docker", ["build", "-q", "--build-arg", `BASE=${BASE}`, "-t", IMAGE, "-"], {
    input: dockerfile,
    stdio: ["pipe", "ignore", "inherit"],
  });
  const name = `${prefix}-${process.pid}-${Math.random().toString(16).slice(2, 8)}`;
  const run = ["run", "-d", "--network", "none", "--name", name, "-v", `${DEPLOY}:/d:ro`];
  execFileSync("docker", [...run, IMAGE, "sleep", "infinity"], { stdio: "ignore" });
  const sh = (command: string, user?: string) => {
    const args = ["exec", ...(user ? ["-u", user] : []), name, "bash", "-c", command];
    const r = spawnSync("docker", args, { encoding: "utf8", timeout: 60_000 });
    return { code: r.status ?? -1, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
  };
  const installed = sh("/d/install.sh --bulletin-seul");
  if (installed.code !== 0) throw new Error(installed.out);
  return { sh, stop: () => spawnSync("docker", ["rm", "-f", name], { stdio: "ignore" }) };
}
