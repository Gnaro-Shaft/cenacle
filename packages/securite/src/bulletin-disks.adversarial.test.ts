// ADR-0047 (a second machine only looked at): the data volume mounted on
// /srv/donnees, for real in a throwaway Debian — the installed bulletin, run
// as its account, with a `df` whose answer is chosen here (a container has no
// second disk to fill). What it must never do: miss that volume, take a
// neighbour for it, recite a mount that is not on its closed list, or say a
// disk it could not read. Then the whole way to the finding: a full data
// volume is named, and serious. Skipped where Docker is absent (the CI).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseBulletin } from "./bulletin.ts";
import { judge, type MachineExpectation } from "./ronde-rules.ts";
import { b64, type Debian, docker, startDebian } from "./test-bulletin-debian.ts";

let box: Debian;
beforeAll(() => {
  if (docker) box = startDebian("cenacle-disques");
}, 600_000);
afterAll(() => box?.stop());

const HEAD = "Filesystem 1024-blocks Used Available Capacity Mounted on";
const ROOT = "/dev/sda1 65842432 8556372 54560536 14% /";
const data = (percent: string, mount = "/srv/donnees", blocks = "16386940") =>
  `/dev/mapper/donnees ${blocks} 706632 14825884 ${percent} ${mount}`;

/** The installed bulletin, as its account, with that answer of df. */
const recite = (...lines: string[]) => {
  const df = `#!/bin/sh\nprintf %s ${b64(`${[HEAD, ...lines].join("\n")}\n`)} | base64 -d\n`;
  const r = box.sh(
    `install -d -m 0755 /faux && echo ${b64(df)} | base64 -d > /faux/df && chmod 0755 /faux/df`,
  );
  expect(r.code, r.out).toBe(0);
  const run = box.sh("PATH=/faux:$PATH /usr/local/bin/cenacle-bulletin", "cenacle");
  expect(run.code, run.out).toBe(0);
  return parseBulletin(run.out);
};
const mounts = (...lines: string[]) => recite(...lines).disks.map((d) => d.mount);

describe.skipIf(!docker)("the data volume, /srv/donnees", () => {
  it("recited beside the root, with its own numbers", () => {
    expect(recite(ROOT, data("5%")).disks).toEqual([
      { mount: "/", percent: 14, kilobytes: 65842432 },
      { mount: "/srv/donnees", percent: 5, kilobytes: 16386940 },
    ]);
  });

  it("not mounted: not said, and the root still is", () => {
    expect(mounts(ROOT)).toEqual(["/"]);
  });

  it.each([
    "/srv/donnees2",
    "/srv/donnees/interne",
    "/srv/donnees/..",
    "/srv/donnees bis",
    "/srv/autre",
    "/mnt/srv/donnees",
    "/SRV/DONNEES",
  ])("a neighbour is not taken for it, nor recited: %s", (mount) => {
    expect(mounts(ROOT, data("99%", mount))).toEqual(["/"]);
  });

  it.each([
    ["no percentage", data("-")],
    ["no size", data("5%", "/srv/donnees", "-")],
    ["a percentage out of shape", data("5,2%")],
  ])("%s: not said, never said as 0", (_, line) => {
    expect(mounts(ROOT, line)).toEqual(["/"]);
  });

  const expected: MachineExpectation = {
    hostname: null,
    ports: [],
    diskWarn: 80,
    diskAlert: 90,
    backups: [],
  };
  it.each([
    ["79%", null, null],
    ["80%", "SOUFFRANT", "disque /srv/donnees occupe a 80 %"],
    ["90%", "MALADE", "disque /srv/donnees occupe a 90 %"],
    ["100%", "MALADE", "disque /srv/donnees occupe a 100 %"],
  ])("filled at %s: judged on its own, the root healthy", (percent, state, motif) => {
    const b = recite(ROOT, data(percent));
    const verdict = judge("vps-b", b, expected, b.at);
    const said = verdict.motifs.filter((m) => m.startsWith("disque "));
    expect(said).toEqual(motif === null ? [] : [motif]);
    if (state === "MALADE") expect(verdict.state).toBe("MALADE");
    else expect(verdict.state).toBe("SOUFFRANT"); // ports and host name undeclared here
  });
});
