// The security agent (J6, ADR-0025): checks, the finding lifecycle, the
// closed catalogue of fixes, the CTO's comment and the messages.

export { type Bulletin, BulletinError, MAX_BULLETIN, parseBulletin } from "./bulletin.ts";
export {
  BACKUP_SOURCES,
  type BackupSource,
  type BackupState,
} from "./bulletin-backups.ts";
export type { BulletinHealth, ListeningPort, PortScope } from "./bulletin-health.ts";
export {
  type PeriodCosts,
  parseTableau,
  TABLEAU_FIELDS,
  TABLEAU_PERIODS,
  TABLEAU_TICKETS,
  type TableauField,
  type TableauNumbers,
  type TableauPeriod,
  type TableauState,
  type TableauTicket,
} from "./bulletin-tableau.ts";
export {
  BULLETIN_DAYS,
  BULLETIN_FEEDS,
  BulletinConfigError,
  type BulletinItem,
  type BulletinKind,
  bulletinCheck,
  bulletinObservations,
  CERTFR_HOST,
  matchSoftware,
  parseBulletinSoftware,
  recognizedLinks,
} from "./bulletins.ts";
export {
  ANSWER,
  type Button,
  type ButtonAction,
  keyboard,
  MAX_BUTTON_DATA,
  MAX_BUTTON_ROWS,
  opKeyboard,
  type PrAction,
  type Pressed,
  type PrPressed,
  parseOpPressed,
  parsePressed,
  parsePrPressed,
  prKeyboard,
  withoutFinding,
} from "./buttons.ts";
export {
  isQuiet,
  LOCAL_CHECKS,
  localDay,
  NETWORK_EVERY_MS,
  networkDue,
  REPORT_AT,
  REPORT_ONLY_TYPES,
  reportDue,
  reportSentToday,
  speaksAtOnce,
  urgentNow,
} from "./cadence.ts";
export {
  CATALOGUE_TYPES,
  type Fix,
  fixFor,
  preparedFix,
  UnknownFindingError,
} from "./catalogue.ts";
export { buildCommentPrompt, COMMENT_SYSTEM_PROMPT, cleanComment } from "./comment.ts";
export {
  DELEGABLE,
  DELEGABLE_LABEL,
  type Delegable,
  type Delegation,
  DelegationConfigError,
  type DelegationState,
  delegableFix,
  delegationState,
  failures,
  parseDelegations,
  type TrustRecord,
} from "./delegations.ts";
export { type HeldBack, heldBackRules, isHeldBack } from "./held-back.ts";
export {
  LIAISON_CONFIG_FILE,
  LIAISON_CONFIG_PROBLEMS,
  LIAISON_SWITCH_FILE,
  LiaisonConfigError,
  type LiaisonConfigProblem,
  type LiaisonPorte,
  type LiaisonRedactionConfig,
  type LiaisonSwitch,
  parseAttentesSwitch,
  parseLiaisonDossiers,
  parseLiaisonPorte,
  parseLiaisonRedaction,
  parseLiaisonSwitch,
} from "./liaison-config.ts";
export {
  type ActiveFinding,
  type ActiveStatus,
  DEBOUNCE_MINUTES,
  EXPIRE_ON_ABSENCE,
  type Plan,
  reconcile,
  type SeenObservation,
} from "./lifecycle.ts";
export {
  formatRecap,
  type LastRestart,
  NOTHING_TO_DO,
  parseMaintenanceSwitch,
  RECAP_AT,
  type Recap,
  type RecapFinding,
  type RecapInput,
  type RecapMachine,
  type RecapStep,
  recapDue,
  SPARED_VALID_MS,
} from "./maintenance.ts";
export {
  formatOperatorState,
  OPERATOR_SILENCE_MS,
  OPERATOR_STATE_PATH,
  type OperatorConfig,
  type OperatorState,
  operatorObservations,
  parseOperatorState,
} from "./operator-state.ts";
export {
  asServer,
  PARK_FILE,
  type ParkConfig,
  ParkConfigError,
  type ParkMachine,
  parseParkMachines,
} from "./park-machines.ts";
export { MAX_LEAKS, parseGitleaks } from "./parse-gitleaks.ts";
export {
  classifyMotif,
  type LegionState,
  type LegionView,
  legionView,
  parseLegionVerdict,
  readVerdict,
} from "./parse-legion.ts";
export {
  parseFileVault,
  parseFirewall,
  parseGatekeeper,
  parseSip,
  parseSoftwareUpdate,
  parseTailscale,
  plainOutput,
} from "./parse-mac.ts";
export { advisoryText, NPM_NAME, parseNpmAudit, parseNpmOutdated, SEMVER } from "./parse-npm.ts";
export {
  confirmPlanKeyboard,
  PLAN_ANSWER,
  PLAN_MAX_MACHINES,
  type PlanMachine,
  type PlanPressed,
  type PlanStepView,
  parsePlanPressed,
  planKeyboard,
  planMachines,
  planPrompt,
} from "./plan-buttons.ts";
export {
  PR_VIEW_FIELDS,
  type PrStatus,
  type PrView,
  parsePrStatus,
  parsePrView,
} from "./pr-status.ts";
export {
  MAX_PROJECTS,
  npmCheck,
  PROJECT_NAME,
  PROJECTS_CHECK,
  type Project,
  ProjectsConfigError,
  parseProjectNpmAudit,
  parseProjects,
  secretsCheck,
} from "./projects.ts";
export { REMIND_AFTER_DAYS, reminderDue } from "./reminder.ts";
export {
  type AcceptedFinding,
  AI_NOTICE,
  formatDaily,
  formatWeekly,
  type ReportFinding,
  type TrustLine,
} from "./report.ts";
export { MAX_PAGES, type Page, TELEGRAM_MAX } from "./report-pages.ts";
export {
  BACKUP_FUTURE_MS,
  BACKUP_JUDGMENTS,
  BACKUP_STALE_MS,
  BACKUP_WORDS,
  BACKUPS_NOT_RECITED,
  type BackupJudgment,
  backupJudgments,
  backupMotifs,
  type JudgedBackup,
} from "./ronde-backups.ts";
export {
  type BulletinMeasures,
  MAX_BULLETINS_FILE,
  type MachineRead,
  type MachineUnread,
  measuresOnly,
  parseRondeBulletins,
  RONDE_BULLETINS_PATH,
  type RondeBulletins,
  RondeBulletinsError,
  rondeBulletinsText,
} from "./ronde-bulletins.ts";
export { type FileBackup, fileBackups } from "./ronde-bulletins-backups.ts";
export {
  failureVerdict,
  type HostVerdict,
  judge,
  type MachineExpectation,
  type RondeFailure,
  type RondeState,
  worstState,
} from "./ronde-rules.ts";
export {
  CENACLE_STALE_MS,
  freshSourceVerdict,
  parseRondeSource,
  RONDE_SOURCES,
  type RondeSource,
  type SourceFacts,
} from "./ronde-source.ts";
export {
  expectsTableau,
  type FileTableau,
  judgeTableau,
  TABLEAU_FUTURE_MS,
  TABLEAU_JUDGMENTS,
  TABLEAU_STALE_MS,
  type TableauJudgment,
} from "./ronde-tableau.ts";
export { type NamedVerdict, RONDE_VERDICT_PATH, verdictText } from "./ronde-verdict.ts";
export {
  answerOf,
  EXIT,
  hostAnswered,
  hostState,
  motifCount,
  motifPresent,
  outcomeOf,
  parseServerSwitch,
  parseServers,
  type RunAnswer,
  type RunOutcome,
  SERVER_CATALOGUE,
  SERVERS_CONFIG_PROBLEMS,
  type Server,
  type ServerActionName,
  type ServersConfig,
  ServersConfigError,
  type ServersConfigProblem,
  SPARED,
  serverActionFor,
  sparedOf,
  sshArgs,
  verdictInstant,
} from "./servers.ts";
export {
  CheckOutputError,
  type CheckResult,
  type FindingKey,
  keyOf,
  type Observation,
  SEVERITIES,
  SEVERITY_LABEL,
  type Severity,
} from "./types.ts";
