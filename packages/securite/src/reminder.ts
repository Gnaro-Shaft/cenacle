/**
 * The one reminder (ADR-0054): a serious finding still open three days after
 * it was first seen is said once more, with the morning report. So is a backup
 * or a purge that fails, whatever its severity: it loses a little each night.
 * Never a second time — the Monday review names everything still open.
 *
 * No memory of its own: due between the last report and this one, so exactly
 * one report carries it — even after days with the Mac shut, and again if the
 * message did not leave (no report is journaled then).
 */
import type { Severity } from "./types.ts";

export const REMIND_AFTER_DAYS = 3;
const REMIND_AFTER_MS = REMIND_AFTER_DAYS * 24 * 3_600_000;

const LASTING: readonly string[] = ["sauvegarde"];

export function reminderDue(
  f: {
    readonly type: string;
    readonly severity: Severity;
    readonly status: string;
    readonly firstSeen: Date;
  },
  now: Date,
  lastReport: Date | null,
): boolean {
  // Taken in hand, accepted or refused: I answered already.
  if (f.status !== "ouvert") return false;
  const serious = f.severity === "critique" || f.severity === "eleve";
  if (!serious && !LASTING.includes(f.type)) return false;
  const due = f.firstSeen.getTime() + REMIND_AFTER_MS;
  return due <= now.getTime() && (lastReport === null || due > lastReport.getTime());
}
