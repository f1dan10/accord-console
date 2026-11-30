import React, { useState, useEffect, useCallback } from "react";
import {
  authConfigured, currentUser, onAuthChange, signIn, signUp, signOut,
  confirmSignUp, resendCode, forgotPassword, resetPassword,
} from "./auth.js";
import { api, API_CONFIGURED } from "./api.js";
import { setActiveGame, getActiveGame } from "./storage.js";
import { normalizeCartridge, designRules, readCartridgeFile, summarize, blankCartridge, scheduleKind, GAME_MODES, modeOf } from "./cartridge.js";
import {
  S, loadEngine, TEAMS, N_TEAMS, DELEG, MEDIATORS, MATRIX, ISSUES, PRIORITY_W, MAX_SCORE,
  RED_LINE_MODE, TERM_FIELDS, EMPTY_TERMS, DEAL_W_PCT, CRED_W_PCT, MAX_LIVE_DRAFTS, AI_CFG, AI_DEFAULTS,
  issueWeight, issueWeightFor, maxScoreFor, noDealPct, crossedRedLines, complete, shortLabel,
  scoreTerms, dealPct, blendedPct, termsLabel,
  remainingOf, endorserList, pendingList, leadingProposal,
  AI_CAPS_ALL, aiCapsFor, idealTerms, aiValue, aiReserve, concessionCost, composeAiDraft, worstIssueFor, aiDecide,
} from "./engine.js";
import { channelsFor, appendMsg, newMsg, unreadCount, latestOther, tableKey, dmKey, CHAT_MAX_LEN } from "./chat.js";
import ScenarioEditor from "./ScenarioEditor.jsx";
import ScenarioChat from "./ScenarioChat.jsx";
import { clearChat } from "./builder.js";
import { FONT, MONO } from "./theme.js";

/* ============================================================
   PYRSIS ACCORD CONSOLE — engine v1.5 (scenario-agnostic) · the build that ran at Brown, 28 Sep 2026 · cartridge slot holds a runnable template
   Refactored from Nuclear Diplomacy / Islamabad Accord v4.

   v1.1: AI-PLAYED SEATS. Any delegation can be toggled HUMAN or
   AI per session from the facilitator console (Seat Control).
   An AI seat uses the SAME rank matrix, the same scoring, and the
   same actions a human in that seat would have: it tables and
   amends drafts, endorses, objects on the record, and files
   communiqués during press windows (which are statement-scored exactly
   like human filings). AI seats act only while the facilitator
   console (FL-CONTROL) is open — it is the host that runs them.
   Optional per-delegation config: defaultControl: "ai" | "human"
   (initial toggle state only; the facilitator's choice governs).


   v1.6 — MIT play test build (Nov 2026).
     · Ranked scoring: a delegation's last choice now earns 0 (was weight / n),
       matching the Brown build. rankPoints() in cartridge.js.
     · Cartridges may give rankings per delegation (delegations[].row) instead
       of a top-level matrix, and moods without we/wl/wp (graded evenly).
     · Automatic schedule: cartridge schedule.items fire injects, press windows,
       timed announcements and facilitator notes from the clock.

   v1.5 — Brown / MIT build (Sep 2026). New, each switchable by cartridge:
     · Session pause / resume: locks team consoles, suspends clock and press
       window, resumes with the same remaining time (multi-session play).
     · Start a new game from a JSON export (professor dashboard). Lands paused.
     · Priority issue per delegation (cartridge `priority`, scoring.priorityWeight).
     · Per-delegation no-deal value (cartridge `noDealPct`) replaces
       universal collapse-to-zero.
     · Hard red lines (cartridge `redLines`): a delegation cannot endorse a
       package containing one; AI seats value such packages below reserve.
     · Two-audience model: hidden international mood (grades filings) and a
       visible per-delegation domestic audience with GM-set domestic moods.
     · statement relevance (0–3) from the grader scales credibility gain and
       sentiment routing for on-/off-subject filings.
     · Typography and controls rebuilt to Pyrsis House Typography v9:
       Ideal Sans body, Decimal for labels/figures, Gotham display, Operator
       Mono machine voice; raised-fill controls with gold reserved for the
       selected state; the Screen carries no affordance signals.
   v1.4 — Stage 1 post-Singapore revision (Sep 2026). Fixes to observed
   defects; no negotiation mechanics changed.
     · Communiqué file button always pressable; names what is missing;
       live readiness checklist above it.
     · Universal button feedback: pressed state, disabled treatment, busy lock.
     · Audio unlocked on first gesture (chimes were silent on some devices).
     · Teams may withdraw their own draft.
     · Draft cap defaults to 4 when the cartridge leaves maxLiveDrafts null.
     · Inject IDs (W1…) shown on the console to match run sheets.
     · Console: credibility override, endorsement override (GM-logged),
       per-seat AI capability toggles, full-session JSON export.
     · Act-as-delegation failsafe: GM may table/amend/file for any team;
       every substituted action is logged as GM-attributed.
     · AI seats: reservation floor raised 0.40→0.60 (was endorsing ~90% of
       packages in the final quarter); actions filtered by capability.
     · Mood shifts are first-class wire events: red card on wire and
       projector, full-screen acknowledgment on every phone, projector
       panel flashes on change, pulse pinned to team view during windows.
     · Proposal alerts: chime + toast when another team tables/amends/
       withdraws.

   ALL scenario content lives in the SCENARIO block below.
   To run a different scenario, replace everything between
   the BEGIN/END SCENARIO CONFIG markers with the contents of
   another *.scenario.js file (drop the `export default` line).

   Engine mechanics (do not edit per scenario):
   - Proposal / endorsement / unanimous adoption / collapse
   - Amendment policy: "clear" or "reconfirm" (pending endorsements)
   - Public diplomacy: press windows, statement auto-scoring (hidden,
     mood-weighted), credibility, sentiment, calibration exemplars
   - Inject library + custom injects + mood control
   - Inject acknowledgement interstitial (configurable)
   - GM chat, announcements, audio cues, toasts
   - Scenario Integrity panel (design-rule checks) in facilitator
   ============================================================ */

/* ================= BEGIN SCENARIO CONFIG ================= */
/* ---------------------------------------------------------------------------
   EMPTY CARTRIDGE SLOT — TEMPLATE
   Everything scenario-specific lives between the BEGIN/END markers. To build a
   game, replace this block with a scenario file's contents (see
   istanbul_scenario.js / singapore_scenario.js for complete examples).
   The template below is deliberately minimal so the console runs as-is:
   two delegations, two issues, one mood, one inject.

   Fields read by engine v1.5 (all optional unless marked):
     meta.id (required, unique storage prefix), meta.title, meta.gateTagline,
       meta.projectorSubtitle, meta.clockLabel, meta.deadlineMinutes,
       meta.adoptedBanner, meta.collapseBanner, meta.collapseNote
     delegations[] (required): id, name, flag, mediator, ministry{wire,title,speaker},
       access (plain code, authoring builds only) or accessHash (release builds),
       viewAccess / viewHash (optional observer code),
       priority (issue id counted at scoring.priorityWeight),
       noDealPct (0–100 value of no agreement),
       redLines { issueId: [optionIdx, ...] },
       domestic { label, dispatch, moods { key: text } }
     facilitatorCode / facilitatorHash, projectorCode / projectorHash, designerHash
     scoring: dealWeight, credWeight, mediatorClosureShare, startCred, priorityWeight
     issues[] (required): id, label, short, type ("ranked"), options[], pillOptions[]
     matrixB64 (required): base64 JSON { delegationId: { issueId: [rank of option 1..n] } }
     publicDiplomacy: enabled, scoringContext, pressRoomTag, postures[],
       windows { total, minutes, missedPenalty }, hideInternationalMood,
       baseline, posturePenalty, revision { seconds, factor },
       moods { KEY: { dispatch, we, wl, wp, favored[], penalized[] } }, defaultMood
     injects[]: id, tag, title, body, reaction, mood (optional mood shift)
     synthesis: enabled, pairs[]
     mechanics: amendmentPolicy, injectAckRequired, maxLiveDrafts, redLineMode
   --------------------------------------------------------------------------- */
const TEMPLATE_RANKS = {
  Alpha: { i1: [1, 2, 3], i2: [3, 2, 1] },
  Beta:  { i1: [3, 2, 1], i2: [1, 2, 3] },
};
const _b64 = (o) => (typeof btoa === "function" ? btoa : (s) => Buffer.from(s).toString("base64"))(JSON.stringify(o));
const SCENARIO = {
  meta: {
    id: "tmpl01",
    brand: { a: "pyrsis", b: "" },
    title: "TEMPLATE SCENARIO",
    projectorSubtitle: "TEMPLATE SCENARIO · REPLACE THIS CARTRIDGE",
    gateTagline: "TEMPLATE SCENARIO",
    clockLabel: "TIME TO CLOSE",
    deadlineMinutes: 30,
    adoptedBanner: "✦ AGREEMENT ADOPTED ✦",
    collapseBanner: "✦ NO AGREEMENT ✦",
    collapseNote: "The session closed without an agreement.",
  },
  mode: "accord",
  delegations: [
    { id: "Alpha", name: "Alpha", flag: "🅰️", mediator: false, access: "ALPHA-0001",
      ministry: { wire: "ALPHA — FOREIGN MINISTRY", title: "Foreign Ministry", speaker: "The Foreign Ministry of Alpha" },
      priority: "i1", noDealPct: 30, redLines: {},
      domestic: { label: "Alpha public", dispatch: "Baseline domestic mood text.", moods: {} } },
    { id: "Beta", name: "Beta", flag: "🅱️", mediator: false, access: "BETA-0001",
      ministry: { wire: "BETA — FOREIGN MINISTRY", title: "Foreign Ministry", speaker: "The Foreign Ministry of Beta" },
      priority: "i2", noDealPct: 30, redLines: {},
      domestic: { label: "Beta public", dispatch: "Baseline domestic mood text.", moods: {} } },
  ],
  facilitatorCode: "TMPL-CONTROL",
  projectorCode: "TMPL-SCREEN",
  scoring: { dealWeight: 0.8, credWeight: 0.2, mediatorClosureShare: 0.5, startCred: 50, priorityWeight: 2 },
  issues: [
    { id: "i1", label: "ISSUE ONE", short: "Issue one", type: "ranked",
      options: ["First option", "Second option", "Third option"], pillOptions: ["First", "Second", "Third"] },
    { id: "i2", label: "ISSUE TWO", short: "Issue two", type: "ranked",
      options: ["First option", "Second option", "Third option"], pillOptions: ["First", "Second", "Third"] },
  ],
  matrixB64: _b64(TEMPLATE_RANKS),
  publicDiplomacy: {
    enabled: true,
    scoringContext: "a template negotiation simulation",
    pressRoomTag: "PRESS ROOM",
    postures: ["Reassure", "Pressure", "Defend", "Condemn", "Signal flexibility"],
    windows: { total: 2, minutes: 6, missedPenalty: 4 },
    hideInternationalMood: false,
    baseline: 0.40, posturePenalty: 2,
    revision: { seconds: 90, factor: 1.0 },
    moods: { NEUTRAL: { dispatch: "Public attention is steady.", we: 1.0, wl: 1.0, wp: 1.0, favored: [], penalized: [] } },
    defaultMood: "NEUTRAL",
  },
  injects: [
    { id: "W1", tag: "WIRE", title: "Talks open", body: "The talks have opened.", reaction: "Coverage is limited so far." },
  ],
  synthesis: { enabled: false, pairs: [] },
  mechanics: { amendmentPolicy: "reconfirm", injectAckRequired: true, maxLiveDrafts: 4, redLineMode: "hard" },
};
/* ================= END SCENARIO CONFIG ================= */

/* ============ ENGINE — nothing below is scenario-specific ============ */

const GOLD = "#F8BB04";
const LIGHTGOLD = "#FDE7B6";
const CHARCOAL = "#25292a";
const DEEP = "#191d1e";
const PAPER = "#FAF7F0";
const RED = "#C1442E";
const GREEN = "#367C60";        // v9: resolved/positive on light grounds (4.66:1)
const GREEN_DARK = "#46A07C";   // v9: resolved/positive on dark grounds (4.60:1)
const PLATE = "#FFFDF8";        // v9: resting control surface

let FLAGS;
let MINISTRY;
/* Sign-in is by account (auth.js); delegation access codes in older cartridges
   (access / accessHash / viewAccess / facilitatorCode / projectorCode …) are
   ignored. The designer key is still checked against its salted SHA-256 hash,
   so reading the source does not reveal it. */
const CODE_SALT = "pyrsis-accord-1";
async function codeHash(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(CODE_SALT + s.trim().toUpperCase()));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
/* Designer view: scoring detail is shown only in a browser where the designer
   key was entered once (professor dashboard, Settings). The flag is per browser. */
let DESIGNER_HASH;
async function readDesigner() {
  try { const r = await window.storage.get("pz-designer", false); return !!(r && r.value === "1"); } catch { return false; }
}


/* ---- Public diplomacy (from config) ---- */
let PD;
/* v1.5 — Two-audience model. The international mood (PD.moods) grades every
   filing and, when PD.hideInternationalMood is true, its dispatch is shown only
   on the GM console: players must infer it from the wire and from how rivals'
   statements are received. Each delegation also has a visible domestic
   audience (cartridge delegation.domestic: { label, dispatch, moods }) shown
   only to that delegation. The GM sets each delegation's domestic mood key
   (pub.domestic[team]); the label/description is what the team reads. */
let HIDE_INTL_MOOD;
const domesticOf = (team) => (DELEG[team] && DELEG[team].domestic) || null;
const domesticMoodText = (team, key) => { const d = domesticOf(team); if (!d) return ""; return (key && d.moods && d.moods[key]) || d.dispatch; };
let POSTURES;
let MOODS;
let DEFAULT_MOOD;
let TOTAL_WINDOWS;
let WINDOW_MINUTES;
let MISSED_FILING_PENALTY;

function computeNet(sx, posture, moodKey) {
  const m = MOODS[moodKey] || MOODS[DEFAULT_MOOD];
  if (sx.ad_hominem) return { net: -10, backfire: true };
  const maxRaw = 5 * (m.we + m.wl + m.wp);
  const raw = sx.e * m.we + sx.l * m.wl + sx.p * m.wp;
  /* v1.5 — baseline and posture penalty are cartridge-tunable (publicDiplomacy.baseline,
     publicDiplomacy.posturePenalty). Defaults reproduce v1.4 (0.45 / 3). */
  let net = Math.round((raw / maxRaw - (PD.baseline ?? 0.45)) * 20);
  if (m.favored.includes(posture)) net += 2;
  if (m.penalized.includes(posture)) net -= (PD.posturePenalty ?? 3);
  if (sx.e <= 1 && sx.l <= 1 && sx.p <= 1) net = Math.min(net, -5);
  if (net > 0) net = Math.round(net * relFactor(sx));   // v1.5: off-subject praise/attack earns less
  net = Math.max(-10, Math.min(10, net));
  return { net, backfire: net <= -5 };
}
function explainNet(sx, posture, moodKey) {
  const m = MOODS[moodKey] || MOODS[DEFAULT_MOOD];
  const steps = [];
  if (sx.ad_hominem) {
    return { net: -10, steps: [["Ad hominem / trolling detected", "automatic floor", -10]], weights: m };
  }
  const maxRaw = 5 * (m.we + m.wl + m.wp);
  const raw = sx.e * m.we + sx.l * m.wl + sx.p * m.wp;
  const base = Math.round((raw / maxRaw - 0.45) * 20);
  steps.push([`${RUBRIC_LABELS[0]} ${sx.e}/5 \u00d7 weight ${m.we}`, "", +(sx.e * m.we).toFixed(2)]);
  steps.push([`${RUBRIC_LABELS[1]} ${sx.l}/5 \u00d7 weight ${m.wl}`, "", +(sx.l * m.wl).toFixed(2)]);
  steps.push([`${RUBRIC_LABELS[2]} ${sx.p}/5 \u00d7 weight ${m.wp}`, "", +(sx.p * m.wp).toFixed(2)]);
  steps.push([`Weighted total ${raw.toFixed(2)} of max ${maxRaw.toFixed(2)}`, `(ratio \u2212 0.45) \u00d7 20`, base]);
  let net = base;
  if (m.favored.includes(posture)) { net += 2; steps.push([`Posture "${posture}" favored by this mood`, "bonus", +2]); }
  if (m.penalized.includes(posture)) { net -= 3; steps.push([`Posture "${posture}" mismatched to this mood`, "penalty", -3]); }
  if (sx.e <= 1 && sx.l <= 1 && sx.p <= 1) {
    const capped = Math.min(net, -5);
    if (capped !== net) steps.push(["All three dimensions \u2264 1", "quality-floor backfire, capped at \u22125", capped - net]);
    net = capped;
  }
  const clamped = Math.max(-10, Math.min(10, net));
  if (clamped !== net) steps.push(["Clamped to \u00b110", "", clamped - net]);
  return { net: clamped, steps, weights: m };
}
/* v1.5 — Press read. A short newsroom reaction assembled from the scores the
   grader already returned. It describes observable properties of the text (was
   a source named, was there an argument, did it engage its subject, did the tone
   fit the room) and never names the rubric or the mood. Deterministic; no API call. */
function pressRead(sx, posture, moodKey, subjectLabel) {
  const m = MOODS[moodKey] || MOODS[DEFAULT_MOOD];
  if (sx.ad_hominem) return "Correspondents fixed on the personal attack and reported nothing else. The statement was quoted as an example of the tone at the conference.";
  const lines = [];
  const rel = sx.rel == null ? 3 : sx.rel;
  if (rel <= 1) lines.push(`Readers could not tell what the statement had to say about ${subjectLabel}; it was reported as a restatement of the ministry's own position.`);
  else if (rel === 2) lines.push(`The statement was reported as addressing ${subjectLabel} only in general terms.`);
  if (sx.e <= 1) lines.push("No source or authority was cited, so the claims ran unattributed.");
  else if (sx.e >= 4) lines.push("The named authority was picked up and quoted alongside the statement.");
  if (sx.l <= 1) lines.push("Commentators described it as assertion rather than argument.");
  else if (sx.l >= 4) lines.push("The reasoning was reported intact: editors could follow what would follow from what.");
  if (sx.p >= 4) lines.push("One concrete image from the text led several bulletins.");
  else if (sx.p <= 1 && m.wp >= 1.2) lines.push("The public was looking for something to feel and found stock phrasing.");
  if (m.penalized.includes(posture)) lines.push(`A ${posture.toLowerCase()} tone struck the press pool as out of step with the moment.`);
  else if (m.favored.includes(posture)) lines.push(`The ${posture.toLowerCase()} tone suited the moment.`);
  if (!lines.length) lines.push("A competent statement; nothing in it was singled out either way.");
  return lines.slice(0, 3).join(" ");
}
function receptionLabel(net) {
  if (net >= 6) return "The press pool is visibly impressed.";
  if (net >= 2) return "A solid reception in the press room.";
  if (net >= -1) return "The statement lands flat.";
  if (net >= -4) return "A poor reception; commentators are unkind.";
  return "The statement backfires — the press pool reacts with derision.";
}

/* SCORING RUBRIC — PLACEHOLDER.
   The production rubric is proprietary to Pyrsis and is not included in this file.
   It is inserted into release builds from a private file. The placeholder keeps the
   grader working end to end: three dimensions, each scored 0–5, plus relevance 0–3. */
const RUBRIC_TEXT = "DIMENSION A (placeholder): 0-5, how well the statement is supported.\nDIMENSION B (placeholder): 0-5, how well the statement is argued.\nDIMENSION C (placeholder): 0-5, how well the statement resonates with its audience.";
/* Claude calls go through our backend (Lambda -> Amazon Bedrock); the model is
   chosen server-side. They go through api(), like every other call, so each one
   carries the signed-in user's token: /ai requires it, and api() also refreshes
   an expiring token mid-game rather than letting a long session start failing. */
const RUBRIC_LABELS = ["Dimension A", "Dimension B", "Dimension C"];
async function scoreCommunique({ team, posture, subjectLabel, text, moodKey, exemplars }) {
  if (!API_CONFIGURED) throw new Error("ai-not-configured");
  const exBlock = exemplars && exemplars.length
    ? `\n\nCALIBRATION EXAMPLES \u2014 these were graded by the head facilitator. Match this standard exactly.\n` +
      exemplars.map((x, i) =>
        `Example ${i + 1}: "${x.text}"\nGraded: e=${x.e}, l=${x.l}, p=${x.p}, ad_hominem=${x.ad ? "true" : "false"}` +
        (x.note ? `\nReason: ${x.note}` : "")).join("\n\n")
    : "";
  const prompt = `You are the press-pool scoring engine for ${PD.scoringContext}. Score this official communiqué on three rhetorical dimensions, each an integer 0-5.

${RUBRIC_TEXT}

Context: Issuing party: ${team}. Declared posture: ${posture}. Subject: ${subjectLabel}. Current global public mood: ${moodKey}.

Communiqué text:
"""${text}"""${exBlock}

Respond ONLY with a JSON object, no preamble, no markdown fences: {"e": n, "l": n, "p": n, "ad_hominem": bool, "relevance": n}`;
  const data = await api("POST", "/ai", { prompt, max_tokens: 1000 });
  const txt = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
  const clean = txt.replace(/```json|```/g, "").trim();
  const parsed = JSON.parse(clean);
  return {
    e: Math.max(0, Math.min(5, parsed.e | 0)),
    l: Math.max(0, Math.min(5, parsed.l | 0)),
    p: Math.max(0, Math.min(5, parsed.p | 0)),
    ad_hominem: !!parsed.ad_hominem,
    rel: parsed.relevance == null ? 3 : Math.max(0, Math.min(3, parsed.relevance | 0)),
  };
}
/* v1.5 — Relevance. Off-subject filings earn less and move the target less.
   relFactor: 0→0.25, 1→0.5, 2→0.8, 3→1.0. Applied to net credibility change and
   to sentiment routing. Cartridge may disable with publicDiplomacy.relevance: false. */
let REL_ON;
const relFactor = (sx) => (!REL_ON || sx.rel == null) ? 1 : [0.25, 0.5, 0.8, 1.0][sx.rel];

let INJECT_LIB;

/* Scenario integrity checks: designRules() in cartridge.js. */
let INTEGRITY;

/* ---- Storage (keys prefixed by scenario id) ---- */
let P;
const gmKey = (team) => `${P}-gm-${team}`;
/* v1.5 — The pinned announcement is the latest real announcement (not a GM log
   line, not after a clear marker) that has not expired. Default life 10 min. */
function liveAnnouncement(ann, now) {
  if (!ann || !ann.length) return null;
  let last = null;
  for (const a of ann) { if (a.clear) last = null; else if (!a.gm && a.text) last = a; }
  if (!last) return null;
  if (last.ttlMs != null && now > last.ts + last.ttlMs) return null;
  return last;
}
let K;

/* Seat control: per-session map { teamId: "human" | "ai" }.
   Initial state from optional config defaultControl; facilitator toggles govern. */
let DEFAULT_AI;

/* A hanging storage bridge must never wedge the UI: every storage call
   races a timeout, and callers fall back gracefully. */
function withTimeout(p, ms = 5000) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("storage-timeout")), ms))]);
}

/* ============ CONSOLIDATED STORAGE DOCUMENT ============
   Artifact storage is RATE-LIMITED, and the platform guidance is to
   batch related data into single keys. Polling 9 separate keys every
   few seconds (the v4 layout) trips the limiter, which then breaks
   sync for every client at once. All shared game state therefore
   lives in ONE document under `${P}-doc`; sGet/sSet keep their old
   signatures as a virtual-key layer over it, so game logic is
   unchanged while a full poll costs one request instead of nine.

   - Reads are cached ~1.5s and deduped in flight: a burst of sGets
     (a pull, a host tick) costs one physical get.
   - Writes are read-fresh → mutate → write, serialized per client. */
let DOC_KEY;
const DOC_CACHE_MS = 1500;
const WRITE_PROTECT_MS = 8000; // keys we wrote this recently are immune to stale-read reversion
let docCache = { ts: 0, data: null };
let authoritativeDoc = null;   // in-memory doc threaded through THIS client's writes
let localWrites = {};          // key -> ts of our last local write (propagation guard)
let docInflight = null;
let docWriteChain = Promise.resolve();
/* Opening a different game drops everything cached for the previous one.
   docGen tags each read/write with the game it started in, so a request still
   in flight for the old game can neither land in the cache nor be written
   into the new game's document. */
let docGen = 0;
function resetDocState() {
  docGen += 1;
  docCache = { ts: 0, data: null };
  authoritativeDoc = null;
  localWrites = {};
  docInflight = null;
  docWriteChain = Promise.resolve();
}

/* Physical read, folded into the authoritative doc. Other clients' changes
   are adopted, EXCEPT keys we ourselves wrote within WRITE_PROTECT_MS —
   those we keep, so storage propagation lag can never revert our own recent
   write (the seat-toggle-revert bug). After the window, physical wins, so
   legitimate changes by other clients still come through. */
async function readDoc(force) {
  if (!force && docCache.data && Date.now() - docCache.ts < DOC_CACHE_MS) return docCache.data;
  if (!force && docInflight) return docInflight;
  const gen = docGen;
  const p = (async () => {
    try {
      const r = await withTimeout(window.storage.get(DOC_KEY, true));
      if (gen !== docGen) return {};
      const physical = r ? JSON.parse(r.value) : {};
      const now = Date.now();
      const merged = { ...physical };
      for (const k of Object.keys(localWrites)) {
        if (now - localWrites[k] < WRITE_PROTECT_MS && authoritativeDoc && authoritativeDoc[k] !== undefined) {
          merged[k] = authoritativeDoc[k];
        }
      }
      authoritativeDoc = merged;
      docCache = { ts: now, data: merged };
    } catch {
      if (gen !== docGen) return {};
      if (!docCache.data) docCache = { ts: Date.now(), data: authoritativeDoc || {} };
      if (!authoritativeDoc) authoritativeDoc = docCache.data;
    } finally { if (gen === docGen) docInflight = null; }
    return docCache.data;
  })();
  if (!force) docInflight = p;
  return p;
}
/* Serialized writes that thread through authoritativeDoc IN MEMORY — no
   physical re-read between our own writes, so two writes from this client
   (e.g. a seat toggle and an AI-host draft) can never clobber each other. */
function writeDoc(mutate) {
  const gen = docGen;
  const job = docWriteChain.then(async () => {
    if (gen !== docGen) return false;
    /* Always refresh from physical before mutating. writeDoc rebuilds the WHOLE
       document, so a stale base silently drops another client's recent change to
       a different key (team endorses; facilitator opens a press window one second
       later from a stale base; the endorsement vanishes). The forced read costs
       one get per write and is merged under WRITE_PROTECT_MS, so our own recent
       writes are still preserved. */
    await readDoc(true);
    if (gen !== docGen) return false;
    const base = authoritativeDoc || {};
    const next = mutate({ ...base });
    const now = Date.now();
    for (const k of Object.keys(next)) if (next[k] !== base[k]) localWrites[k] = now;
    for (const k of Object.keys(base)) if (!(k in next)) localWrites[k] = now;
    authoritativeDoc = next;
    docCache = { ts: now, data: next };
    try {
      await withTimeout(window.storage.set(DOC_KEY, JSON.stringify(next), true));
      return true;
    } catch { return false; }
  });
  docWriteChain = job.catch(() => {});
  return job;
}
async function sGet(key, fallback) {
  const d = await readDoc(false);
  return d[key] !== undefined ? d[key] : fallback;
}
async function sGetFresh(key, fallback) {
  const d = await readDoc(true);
  return d[key] !== undefined ? d[key] : fallback;
}
async function sSet(key, val) {
  return writeDoc((d) => { d[key] = val; return d; });
}
async function sUpdate(key, fallback, mutate, verify) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const cur = await sGetFresh(key, fallback);
    const next = mutate(cur);
    await sSet(key, next);
    await new Promise((r) => setTimeout(r, 250 + Math.random() * 400));
    const check = await sGetFresh(key, fallback);
    if (verify(check)) return check;
  }
  return null;
}

/* Full clock for the open game: the scenario's deadline, unless the professor
   chose another length when creating the game (setup.minutes). Reassigned by
   setGameDeadline() before a game's room mounts; AI pacing and Reset follow it. */
let DEFAULT_CLOCK;
function setGameDeadline(minutes) {
  const m = Number(minutes) > 0 ? Number(minutes) : S.meta.deadlineMinutes;
  DEFAULT_CLOCK = { running: false, remainingMs: m * 60 * 1000, endsAt: null };
}
const deadlineMinutes = () => Math.round(DEFAULT_CLOCK.remainingMs / 60000);
/* v1.5 — Draft ordering everywhere a list of drafts is shown: the draft closest to
   adoption first, the newest breaking ties. A badge says how far each is from adoption. */
function orderDrafts(live, endo) {
  return [...live].sort((a, b) => {
    const na = endorserList(endo, a.id).length, nb = endorserList(endo, b.id).length;
    return nb - na || b.ts - a.ts;
  });
}
function draftBadge(p, endo, newestId) {
  const n = endorserList(endo, p.id).length;
  const need = N_TEAMS - 1;
  if (n >= need) return { text: "ADOPTED", color: GOLD };
  if (n === need - 1) return { text: "ONE SHORT OF ADOPTION", color: RED };
  if (n > 0) return { text: `LEADING · ${n}/${need} endorsed`, color: GREEN };
  return { text: p.id === newestId ? "NEW · no endorsements yet" : "no endorsements yet", color: "#6b6b6b" };
}
/* A session export (Facilitator → Export) as a fresh game document. Lands
   paused, clock stopped, so the professor resumes when the class is ready.
   Only the parts present in the file are carried over. */
function docFromExport(rec) {
  if (!rec || typeof rec !== "object") throw new Error("That file isn't a session export.");
  if (rec.scenario !== S.meta.id) throw new Error(`That export is for scenario "${rec.scenario}", not "${S.meta.id}".`);
  const d = {};
  const c = rec.clock || DEFAULT_CLOCK;
  d[K.clock] = { running: false, endsAt: null, remainingMs: c.running && c.endsAt ? Math.max(0, c.endsAt - Date.now()) : (c.remainingMs ?? DEFAULT_CLOCK.remainingMs) };
  if (rec.props) d[K.props] = rec.props;
  if (rec.endo) d[K.endo] = rec.endo;
  if (rec.injects) d[K.injects] = rec.injects;
  if (rec.comms) d[K.comms] = rec.comms;
  if (rec.ann) d[K.ann] = rec.ann;
  if (rec.seats) d[K.ai] = rec.seats;
  if (rec.pub) d[K.pub] = { ...rec.pub, window: { ...rec.pub.window, endsAt: null } };
  d[K.flags] = { ...DEFAULT_FLAGS, ...(rec.flags || {}), paused: true, pausedAt: Date.now(), winRemMs: null };
  return d;
}
const DEFAULT_FLAGS = { adoptedId: null, revealed: false, collapsed: false, paused: false, pausedAt: null, winRemMs: null };
/* v1.5 — Session pause. flags.paused locks every team view behind a holding
   screen and refuses all player ops; the clock and any open press window are
   suspended and resume with the same remaining time. Built for multi-session
   classroom play (game runs across several class meetings). */
async function assertNotPaused() {
  const f = await sGet(K.flags, DEFAULT_FLAGS);
  if (f.paused) throw Object.assign(new Error("paused"), { friendly: "The session is paused by the facilitator." });
}
let DEFAULT_PUB;

async function probeStorage() {
  /* A game's document is the only shared key, and a paused game or an
     unassigned student may not write it, so reading it is the probe. */
  if (!getActiveGame()) return false;
  try { await withTimeout(window.storage.get(DOC_KEY, true)); return true; } catch { return false; }
}
function useShared(pollMs = 4000) {
  const [sync, setSync] = useState("checking");
  const [clock, setClock] = useState(DEFAULT_CLOCK);
  const [props, setProps] = useState([]);
  const [endo, setEndo] = useState({});
  const [injects, setInjects] = useState([]);
  const [flags, setFlags] = useState(DEFAULT_FLAGS);
  const [pub, setPub] = useState(DEFAULT_PUB);
  const [comms, setComms] = useState([]);
  const [ann, setAnn] = useState([]);
  const [aiCtl, setAiCtl] = useState(DEFAULT_AI);

  const pull = useCallback(async () => {
    const [c, p, e, i, f, pb, cm, an, ac] = await Promise.all([
      sGet(K.clock, DEFAULT_CLOCK), sGet(K.props, []), sGet(K.endo, {}),
      sGet(K.injects, []), sGet(K.flags, DEFAULT_FLAGS),
      sGet(K.pub, DEFAULT_PUB), sGet(K.comms, []), sGet(K.ann, []), sGet(K.ai, DEFAULT_AI),
    ]);
    setClock(c); setProps(p); setEndo(e); setInjects(i); setFlags(f); setPub(pb); setComms(cm); setAnn(an); setAiCtl({ ...DEFAULT_AI, ...ac });
  }, []);

  useEffect(() => {
    pull();
    const t = setInterval(pull, pollMs);
    const onVis = () => { if (document.visibilityState === "visible") pull(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    let misses = 0;
    const doProbe = async () => {
      const ok = await probeStorage();
      if (ok) { misses = 0; setSync("ok"); return; }
      misses += 1;
      /* One miss is almost always transient; only a second consecutive
         failure is reported, so the room never sees a spurious red. */
      if (misses >= 2) setSync("fail");
    };
    doProbe();
    const t2 = setInterval(doProbe, 30000);
    return () => { clearInterval(t); clearInterval(t2); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("focus", onVis); };
  }, [pull, pollMs]);

  return { clock, props, endo, injects, flags, pub, comms, ann, aiCtl, pull, sync };
}

function fmt(ms) {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}


/* ============ SHARED GAME OPS ============
   One code path for humans and AI seats. TeamView and the AI host
   both call these; an AI Iran and a human Iran make identical moves
   through identical machinery. */

async function opSubmitDraft(team, terms) {
  await assertNotPaused();
  const reconfirm = S.mechanics.amendmentPolicy === "reconfirm";
  let result = { ok: true };
  const now = Date.now();
  const id = `${team}-${now}`;
  /* One atomic mutation over props AND endorsements together, on the freshest
     in-chain doc — so a concurrent endorsement or another team's draft can't
     be lost by a stale-base overwrite. */
  await writeDoc((d) => {
    const cur = d[K.props] || [];
    const hadMine = cur.some((p) => p.team === team && p.active);
    if (!hadMine && MAX_LIVE_DRAFTS != null &&
        cur.filter((p) => p.active).length >= MAX_LIVE_DRAFTS) {
      result = { ok: false, reason: "table-full" };
      return d;
    }
    const cleaned = cur.map((p) => (p.team === team ? { ...p, active: false } : p));
    cleaned.push({ id, team, terms, ts: now, active: true });
    const e = { ...(d[K.endo] || {}) };
    const old = cur.find((p) => p.team === team && p.active);
    if (old) {
      if (reconfirm && e[old.id] && Object.keys(e[old.id]).length) {
        e[id] = Object.fromEntries(Object.keys(e[old.id]).map((t) => [t, { ts: now, pending: true }]));
      }
      delete e[old.id];
    }
    d[K.props] = cleaned;
    d[K.endo] = e;
    result = { ok: true, amended: hadMine, id };
    return d;
  });
  return result;
}

async function opWithdrawDraft(team) {
  await assertNotPaused();
  /* A team may pull its own live draft off the table. Endorsements on it are
     discarded. Never touches an adopted draft. */
  let result = { ok: false, reason: "none" };
  await writeDoc((d) => {
    const f = d[K.flags] || DEFAULT_FLAGS;
    const ps = d[K.props] || [];
    const mine = ps.find((p) => p.team === team && p.active);
    if (!mine) return d;
    if (f.adoptedId === mine.id) { result = { ok: false, reason: "adopted" }; return d; }
    d[K.props] = ps.map((p) => (p.id === mine.id ? { ...p, active: false, withdrawnTs: Date.now() } : p));
    const e = { ...(d[K.endo] || {}) }; delete e[mine.id]; d[K.endo] = e;
    result = { ok: true };
    return d;
  });
  return result;
}

async function opEndorse(team, pid, on, gmForce) {
  await assertNotPaused();
  if (on && RED_LINE_MODE === "hard" && !gmForce) {
    const ps = await sGet(K.props, []);
    const p = ps.find((x) => x.id === pid);
    const x = p ? crossedRedLines(team, p.terms) : [];
    if (x.length) throw Object.assign(new Error("redline"), { friendly: `Your capital will not sign this: it crosses your red line on ${x.join("; ")}.` });
  }
  /* Atomic over endo + flags: read-merge-write the endorsement and the
     adoption check in one mutation, so simultaneous endorsements from
     different seats can't clobber each other or miss adoption. */
  await writeDoc((d) => {
    const e = { ...(d[K.endo] || {}) };
    e[pid] = { ...(e[pid] || {}) };
    if (on) e[pid][team] = Date.now(); else delete e[pid][team];
    d[K.endo] = e;
    const ps = d[K.props] || [];
    const p = ps.find((x) => x.id === pid && x.active);
    const confirmed = Object.values(e[pid] || {}).filter((v) => typeof v === "number").length;
    if (p && confirmed >= N_TEAMS - 1) {
      const f = d[K.flags] || DEFAULT_FLAGS;
      if (!f.adoptedId) d[K.flags] = { ...f, adoptedId: pid };
    }
    return d;
  });
  return { ok: true };
}

/* v1.5 — Revision window. publicDiplomacy.revision = { seconds, factor }. After a
   filing is scored, the delegation has `seconds` to file a revised statement on
   the same window. The original's applied effects are reversed and the revision's
   applied (scaled by `factor`, 1.0 = full benefit). The original stays in the
   record, marked superseded. */
let REVISION;
async function opFileCommunique(team, { posture, subject, subjectLabel, text, moodKey, revisionOf }) {
  await assertNotPaused();
  const id = `CM-${team}-${Date.now()}`;
  const rec = { id, team, window: (await sGet(K.pub, DEFAULT_PUB)).window.n, posture, subject, subjectLabel, text, ts: Date.now(), scored: false, revisionOf: revisionOf || null };
  await sUpdate(K.comms, [],
    (cm) => (cm.some((c) => c.id === id) ? cm : [...cm, rec]),
    (cm) => cm.some((c) => c.id === id));
  let sx;
  try {
    const exemplars = await sGet(K.exemplars, []);
    sx = await scoreCommunique({ team, posture, subjectLabel, text, moodKey, exemplars });
  } catch (err) {
    /* Never lose a filing to a scoring failure — but say so. A neutral 2/2/2
       nets zero, so an unnoticed run of these leaves credibility flat all game
       and the public-diplomacy half of the scenario does nothing. `unscored`
       rides into the session export, so a debrief can tell these apart from
       statements Claude actually graded. */
    console.warn("[accord] statement scoring failed — applying neutral placeholder:", err);
    sx = { e: 2, l: 2, p: 2, ad_hominem: false, unscored: true };
  }
  const { net } = computeNet(sx, posture, moodKey);
  /* Atomic over pub (credibility + sentiment) AND comms scoring — computed
     inside the chain from the freshest values, so concurrent filings each
     apply their own delta instead of overwriting a stale cred/sentiment map. */
  const read = pressRead(sx, posture, moodKey, subjectLabel);
  await writeDoc((d) => {
    const p2 = d[K.pub] || DEFAULT_PUB;
    const cred = { ...p2.cred };
    const sentiment = { ...p2.sentiment };
    let cm = d[K.comms] || [];
    const factor = revisionOf && REVISION ? (REVISION.factor ?? 1) : 1;
    // Reverse the original's applied effects when this is a revision
    if (revisionOf) {
      const orig = cm.find((c) => c.id === revisionOf);
      if (orig && orig.applied && !orig.superseded) {
        cred[team] = Math.max(0, Math.min(100, (cred[team] ?? S.scoring.startCred) - orig.applied.cred));
        if (orig.applied.sentId != null) sentiment[orig.applied.sentId] = Math.max(0, Math.min(100, (sentiment[orig.applied.sentId] ?? 50) - orig.applied.sent));
        cm = cm.map((c) => (c.id === revisionOf ? { ...c, superseded: true } : c));
      }
    }
    const credDelta = Math.round(net * factor);
    cred[team] = Math.max(0, Math.min(100, (cred[team] ?? S.scoring.startCred) + credDelta));
    let sentId = null, sentShift = 0;
    if (subject && subject.type === "prop") {
      const cur = sentiment[subject.id] ?? 50;
      const weight = (cred[team] ?? S.scoring.startCred) / 100;
      sentShift = Math.round(net * factor * weight * relFactor(sx) * (subject.stance === "for" ? 1 : -1)); // v1.5: relevance scales routing
      sentiment[subject.id] = Math.max(0, Math.min(100, cur + sentShift)); sentId = subject.id;
    }
    d[K.pub] = { ...p2, cred, sentiment };
    const has = cm.some((c) => c.id === id);
    const base = has ? cm : [...cm, rec];
    d[K.comms] = base.map((c) => (c.id === id ? { ...c, scored: true, scoredAt: Date.now(), sx, net, read, applied: { cred: credDelta, sentId, sent: sentShift } } : c));
    return d;
  });
  return { ok: true, net };
}


/* ============ SCENARIO LOADING ============
   Every value above that is derived from the cartridge is a `let` assigned
   here. The built-in template is loaded at startup; GameEntry loads a game's
   own copy (game.scenario) before its room mounts, and the dashboard returns
   to the template. Engine code reads these values when it runs, so nothing
   else changes per scenario. Only one game is open per tab. */
let loadedScenarioKey = null;
/* key names the cartridge's source ("builtin", "game:<id>", a library entry
   and version), so polling the same game doesn't rebuild everything. */
function applyScenario(s, key) {
  if (key === loadedScenarioKey) return;
  loadedScenarioKey = key;
  loadEngine(normalizeCartridge(s));   // sets S, TEAMS, DELEG, ISSUES, MATRIX … (engine.js)
  FLAGS = Object.fromEntries(S.delegations.map((d) => [d.id, d.flag]));
  MINISTRY = Object.fromEntries(S.delegations.map((d) => [d.id, d.ministry]));
  DESIGNER_HASH = S.designerHash || null;
  PD = S.publicDiplomacy;
  HIDE_INTL_MOOD = !!PD.hideInternationalMood;
  POSTURES = PD.postures;
  MOODS = PD.moods;
  DEFAULT_MOOD = PD.defaultMood;
  TOTAL_WINDOWS = PD.windows.total;
  WINDOW_MINUTES = PD.windows.minutes;
  MISSED_FILING_PENALTY = PD.windows.missedPenalty;
  REL_ON = PD.relevance !== false;
  INJECT_LIB = S.injects;
  INTEGRITY = designRules(S);
  P = S.meta.id;
  K = {
    ann: `${P}-announce`,
    exemplars: `${P}-exemplars`,
    clock: `${P}-clock`,
    props: `${P}-proposals`,
    endo: `${P}-endorsements`,
    injects: `${P}-injects`,
    flags: `${P}-flags`,
    pub: `${P}-public`,
    comms: `${P}-communiques`,
    ai: `${P}-aicontrol`,
  };
  DEFAULT_AI = Object.fromEntries(
    S.delegations.map((d) => [d.id, d.defaultControl === "ai" ? "ai" : "human"])
  );
  DOC_KEY = `${P}-doc`;
  DEFAULT_CLOCK = { running: false, remainingMs: S.meta.deadlineMinutes * 60 * 1000, endsAt: null };
  DEFAULT_PUB = {
    mood: DEFAULT_MOOD,
    window: { n: 0, open: false, endsAt: null, penalized: [] },
    cred: Object.fromEntries(TEAMS.map((t) => [t, S.scoring.startCred])),
    sentiment: {},
    domestic: {},   // v1.5: { teamId: domesticMoodKey }
  };
  REVISION = PD.revision || null;
}
const BUILTIN = "builtin";
applyScenario(SCENARIO, BUILTIN);


/* AI communiqué text: in character via the same Claude API used for statement
   scoring, with a deterministic fallback so a network failure never
   silences a ministry. */
async function composeAiCommunique(team, { subject, posture, leadTeam, moodDispatch, worstIss, subjectLabel }) {
  const fallback = subject.type === "general"
    ? `${MINISTRY[team].speaker} reaffirms its commitment to a responsible outcome at this conference. Our delegation will judge every text by its substance, and we urge all parties to do the same.`
    : subject.stance === "for"
      ? `${MINISTRY[team].speaker} welcomes the ${leadTeam} text as a serious basis for agreement, and calls on all delegations to move from posturing to signature.`
      : `${MINISTRY[team].speaker} cannot accept the ${leadTeam} text as drafted${worstIss ? `, above all on ${worstIss.label.toLowerCase().replace(/\?$/, "")}` : ""}. A durable agreement will not be built on terms our public cannot defend.`;
  if (!API_CONFIGURED) return fallback;
  try {
    const prompt = `You write one official communiqué (max 380 characters, no quotation marks around it, no preamble) for ${MINISTRY[team].wire} in ${PD.scoringContext}. Posture: ${posture}. Subject: ${subjectLabel}. Current press climate: "${moodDispatch}". Speak in the institutional first-person plural of ${MINISTRY[team].speaker}. Be specific and rhetorically strong — cite a principle or fact, reason clearly, and match the public temperature. Output ONLY the statement text.`;
    const data = await api("POST", "/ai", { prompt, max_tokens: 300 });
    const txt = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join(" ").trim();
    return txt ? txt.slice(0, 400) : fallback;
  } catch (err) {
    console.warn("[accord] AI communiqué failed, using the written fallback:", err);
    return fallback;
  }
}

/* ---- Audio ---- */
let AUDIO_CTX = null;
function ensureAudio() {
  try {
    if (!AUDIO_CTX) AUDIO_CTX = new (window.AudioContext || window.webkitAudioContext)();
    if (AUDIO_CTX.state === "suspended") AUDIO_CTX.resume();
  } catch {}
}
function tone(freq, dur, delay = 0, vol = 0.09) {
  try {
    ensureAudio();
    if (!AUDIO_CTX) return;
    const o = AUDIO_CTX.createOscillator(), g = AUDIO_CTX.createGain();
    o.frequency.value = freq; g.gain.value = vol;
    o.connect(g); g.connect(AUDIO_CTX.destination);
    const t = AUDIO_CTX.currentTime + delay;
    o.start(t); o.stop(t + dur);
  } catch {}
}
const SOUNDS = {
  inject: () => tone(880, 0.18),
  comm: () => { tone(660, 0.12); tone(660, 0.12, 0.18); },
  windowOpen: () => { tone(523, 0.15); tone(784, 0.22, 0.17); },
  windowClose: () => { tone(784, 0.15); tone(523, 0.22, 0.17); },
  announce: () => { tone(587, 0.12); tone(740, 0.12, 0.14); tone(880, 0.2, 0.28); },
  gm: () => tone(1046, 0.14),
};

/* ---- Toasts ---- */
function useToasts() {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((text, color) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, color }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000);
  }, []);
  return [toasts, push];
}
const ToastStack = ({ toasts }) => (
  <div className="fixed top-2 left-2 right-2 z-50 space-y-2 pointer-events-none">
    {toasts.map((t) => (
      <div key={t.id} className="mx-auto max-w-md text-center px-4 py-2 rounded-lg font-bold text-sm"
        style={{ background: t.color || GOLD, color: t.color === RED ? "white" : CHARCOAL }}>
        {t.text}
      </div>
    ))}
  </div>
);


/* ---- Embedded house typography (Safari blocks local fonts; all faces must ship in-file) ---- */
/* Universal control feedback. Every <button> in the app gets a pressed state,
   an unambiguous disabled treatment, and a busy lock — so a tap is always
   acknowledged and a disabled control reads as unavailable at a glance.
   (Singapore post-mortem: players and the GM pressed repeatedly because
   nothing visibly responded.) */
const CONTROL_CSS = `
/* Global type and controls */
body { font-feature-settings: "tnum" 1, "lnum" 1; }
/* Controls, treatment H: raised fill, no outline; gold appears once per panel on the selected control. */
button { border: 0; transition: transform 80ms ease, filter 80ms ease, opacity 120ms ease, box-shadow 110ms ease, background 110ms ease; -webkit-tap-highlight-color: transparent;
  box-shadow: 0 1px 0 rgba(25,29,30,.16), 0 1px 3px rgba(25,29,30,.10); }
button:not(:disabled):hover { box-shadow: 0 2px 0 rgba(25,29,30,.18), 0 3px 7px rgba(25,29,30,.13); }
button:not(:disabled):active { transform: translateY(1px); filter: brightness(0.94); box-shadow: 0 1px 2px rgba(25,29,30,.12); }
button:focus-visible { outline: 2px solid #C1442E; outline-offset: 2px; }
.pz-screen button { box-shadow: none; }  /* the Screen carries no affordance signals */
.pz-btn { box-shadow: 0 1px 0 rgba(25,29,30,.16), 0 1px 3px rgba(25,29,30,.10); transition: box-shadow 110ms ease, transform 60ms ease; }
.pz-btn:hover { box-shadow: 0 2px 0 rgba(25,29,30,.18), 0 3px 7px rgba(25,29,30,.13); }
.pz-btn:active { transform: translateY(1px); }
input, textarea, select { font-family: inherit; max-width: 100%; }
/* Never scroll sideways: the page fits the viewport; anything wider scrolls inside its own box. */
html, body, #root { max-width: 100vw; overflow-x: clip; }  /* clip, not hidden: hidden would stop position: sticky */
[id^="sec-"], [id^="pz-"] { scroll-margin-top: 4.5rem; }
.pz-sidenav button:not(:disabled):hover { box-shadow: none; background: rgba(37,41,42,.08); }
.pz-tab { border-bottom: 2px solid #F8BB04; }
@media (min-width: 768px) { .pz-chat-list { width: 13rem; } }
@media (min-width: 768px) { .pz-tab { border-bottom: 0; } .pz-side { width: 13.5rem; } }
* { min-width: 0; }
img, svg, video { max-width: 100%; }
pre, code { white-space: pre-wrap; word-break: break-word; }
.pz-wrap { overflow-wrap: anywhere; }
@media (max-width: 640px) {
  .grid-cols-2, .grid-cols-3 { grid-template-columns: 1fr !important; }
  .text-6xl { font-size: 2.6rem !important; }
  .text-5xl { font-size: 2.2rem !important; }
}
.pz-label { font-family: ${FONT}; font-weight: 600; letter-spacing: 0.1em; }
.pz-fig { font-family: ${MONO}; font-feature-settings: "tnum" 1, "lnum" 1; }
h1, h2, h3 { font-family: ${FONT}; font-weight: 700; }
th { font-family: ${FONT}; font-weight: 600; }
button:disabled { opacity: 0.38 !important; cursor: not-allowed !important; filter: grayscale(0.6); }
button[aria-busy="true"] { opacity: 0.6 !important; cursor: progress !important; pointer-events: none; }
button[aria-busy="true"]::after { content: " …"; }
`;
/* v1.5 — Per-device text size. Three steps (100 / 115 / 130 %), remembered on
   the device only. Scales the root font-size, so every rem-based size follows. */
const ZOOM_STEPS = [100, 115, 130];
function readZoom() { try { const z = parseInt(localStorage.getItem("pz-zoom") || "100", 10); return ZOOM_STEPS.includes(z) ? z : 100; } catch { return 100; } }
function applyZoom(z) { try { document.documentElement.style.fontSize = z === 100 ? "" : `${z}%`; localStorage.setItem("pz-zoom", String(z)); } catch {} }
function TextSize({ dark }) {
  const [z, setZ] = useState(readZoom);
  useEffect(() => { applyZoom(z); }, [z]);
  const step = (d) => setZ((cur) => ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, ZOOM_STEPS.indexOf(cur) + d))]);
  const st = dark ? { background: "rgba(250,247,240,0.12)", color: PAPER, boxShadow: "none" } : { background: PLATE, color: CHARCOAL };
  return (
    <span className="inline-flex items-center gap-1 text-xs" title="Text size on this device" style={{ fontFamily: MONO_FONT }}>
      <button onClick={() => step(-1)} disabled={z === ZOOM_STEPS[0]} aria-label="Smaller text" className="rounded px-2 py-1" style={st}>A−</button>
      <span style={{ opacity: 0.7 }}>{z}%</span>
      <button onClick={() => step(1)} disabled={z === ZOOM_STEPS[ZOOM_STEPS.length - 1]} aria-label="Larger text" className="rounded px-2 py-1" style={st}>A+</button>
    </span>
  );
}
function useGlobalSetup() {
  useEffect(() => {
    /* v1.5 — Mobile layout. Without a viewport meta a phone renders the page at
       ~980px and scales it down, which is what forces horizontal panning. */
    if (!document.querySelector('meta[name="viewport"]')) {
      const m = document.createElement("meta"); m.name = "viewport";
      m.content = "width=device-width, initial-scale=1, viewport-fit=cover"; document.head.appendChild(m);
    }
    if (!document.getElementById("pyrsis-controls")) {
      const el = document.createElement("style");
      el.id = "pyrsis-controls";
      el.textContent = CONTROL_CSS;
      document.head.appendChild(el);
    }
    /* Audio unlock on the first gesture anywhere — chimes were silent on
       devices where the context was never resumed by a user action. */
    const unlock = () => { try { ensureAudio(); } catch {} };
    document.addEventListener("pointerdown", unlock, { once: true, passive: true });
    document.addEventListener("keydown", unlock, { once: true, passive: true });
    return () => { document.removeEventListener("pointerdown", unlock); document.removeEventListener("keydown", unlock); };
  }, []);
}
/* Type roles. All text is Inter; clocks, codes and readouts are JetBrains Mono
   (see theme.js). The roles are kept so screens can differ in weight. */
const BODY_FONT  = FONT;   // prose, option text, injects
const BODY_HI    = FONT;   // controls that need presence
const LABEL_FONT = FONT;   // labels, table headers, openers
const FIG_FONT   = MONO;   // figures, clocks, dial glyphs
const MONO_FONT  = MONO;   // readouts, dispatch lines
const HEAD_FONT  = FONT;   // headings, eyebrows, source tags
const WORDMARK_DARK = "data:image/png;base64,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";
const WORDMARK_LIGHT = "data:image/png;base64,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";

/* ---- Shared UI ---- */
const Wordmark = ({ light, h }) => (
  <img src={light ? WORDMARK_LIGHT : WORDMARK_DARK} alt="Pyrsis"
       style={{ height: h || "1.6em", width: "auto", display: "inline-block", verticalAlign: "-0.2em" }} />
);
const SyncDot = ({ sync, dark }) => (
  <span className="text-xs font-bold" style={{ fontFamily: MONO_FONT,
    color: sync === "ok" ? "#4caf7d" : sync === "fail" ? "#ff8a70" : (dark ? "#999" : "#888") }}>
    {sync === "ok" ? "● SYNC LIVE" : sync === "fail" ? "○ NOT SYNCING — check Claude login & use the published link" : "◌ connecting…"}
  </span>
);
const GoldRule = () => <div style={{ height: 3, background: GOLD }} />;

function TermPills({ terms, dark }) {
  return (
    <div className="flex flex-wrap gap-1 mt-1">
      {termsLabel(terms).map((l, i) => (
        <span key={i} className="text-xs px-2 py-0.5 rounded-full"
          style={{ background: dark ? "#31383a" : LIGHTGOLD, color: dark ? PAPER : CHARCOAL }}>{l}</span>
      ))}
    </div>
  );
}
/* Game types other than accord can be authored and played, but the engine has
   no scoring rubric for them yet (GAME_MODES in cartridge.js). Wherever scores
   or a scenario choice appear, say so plainly rather than show accord numbers
   for a standoff or an estimate. Renders nothing for an accord. */
function ScoringNotice({ s, dark, compact }) {
  const mode = modeOf(s);
  if (mode.implemented) return null;
  const name = mode.name.toLowerCase();
  const detail = `The engine has no ${name} scoring rubric yet, so it can run this game but its scores follow the accord rules and shouldn't be read as results.`;
  if (compact) return <span className="block mt-1 text-xs" role="status" style={{ color: dark ? GOLD : "#a07800" }}>◆ {mode.name} game: not scored yet. {detail}</span>;
  return (
    <div className="mb-4 p-3 rounded text-sm" role="status"
      style={{ border: `1px solid ${GOLD}`, background: dark ? "transparent" : LIGHTGOLD, color: dark ? PAPER : CHARCOAL }}>
      <b>{mode.name} game: not scored yet.</b> {detail}
    </div>
  );
}

/* Sliding HUMAN ⇄ AI seat toggle. The knob slides left (Human) or
   right (AI); pressing anywhere on the control flips it. */
function SeatToggle({ team, value, onToggle }) {
  const isAi = value === "ai";
  return (
    <button onClick={onToggle}
      className="flex items-center gap-2 px-2.5 py-1.5 rounded w-full"
      style={{ background: PLATE }}>
      <span className="text-sm font-bold truncate" style={{ color: CHARCOAL }}>{FLAGS[team]} {team}</span>
      <span style={{ marginLeft: "auto", position: "relative", width: 96, height: 26, borderRadius: 999, background: LIGHTGOLD, flexShrink: 0, display: "inline-block" }}>
        <span style={{ position: "absolute", top: 2, left: isAi ? 48 : 2, width: 46, height: 22, borderRadius: 999,
          background: isAi ? CHARCOAL : GOLD,
          transition: "left 0.18s ease, background 0.18s ease" }} />
        <span style={{ position: "absolute", left: 0, width: 48, textAlign: "center", lineHeight: "26px", fontSize: 10,
          fontWeight: 700, fontFamily: MONO_FONT, color: isAi ? "#a89f8d" : CHARCOAL }}>HUMAN</span>
        <span style={{ position: "absolute", right: 0, width: 48, textAlign: "center", lineHeight: "26px", fontSize: 10,
          fontWeight: 700, fontFamily: MONO_FONT, color: isAi ? GOLD : "#a89f8d" }}>◆ AI</span>
      </span>
    </button>
  );
}

function CredBar({ team, val, dark }) {  return (
    <div className="flex items-center gap-2">
      <span className="text-lg w-7">{FLAGS[team]}</span>
      <span className="text-xs w-16 font-bold" style={{ color: dark ? PAPER : CHARCOAL }}>{team}</span>
      <div className="flex-1 h-3 rounded-full overflow-hidden" style={{ background: dark ? "#31383a" : "#e8e2d4" }}>
        <div className="h-full rounded-full" style={{ width: `${val}%`, background: val >= 50 ? GOLD : RED, transition: "width 0.8s" }} />
      </div>
      <span className="text-xs w-7 text-right tabular-nums font-bold" style={{ color: dark ? PAPER : CHARCOAL }}>{val}</span>
    </div>
  );
}

/* ================= PROJECTOR ================= */
function Projector({ sh }) {
  const { clock, props, endo, injects, flags, pub, comms, ann } = sh;
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const lastInjTs = injects.length ? Math.max(...injects.map((j) => j.ts)) : 0;
  const prevInjTs = React.useRef(lastInjTs);
  useEffect(() => { if (lastInjTs > prevInjTs.current) SOUNDS.inject(); prevInjTs.current = lastInjTs; }, [lastInjTs]);
  const scoredComms = comms.filter((c) => c.scored);
  const lastCmTs = scoredComms.length ? Math.max(...scoredComms.map((c) => c.ts)) : 0;
  const prevCmTs = React.useRef(lastCmTs);
  useEffect(() => { if (lastCmTs > prevCmTs.current) SOUNDS.comm(); prevCmTs.current = lastCmTs; }, [lastCmTs]);
  const winState = `${pub.window.n}-${pub.window.open ? "o" : "c"}`;
  const prevWinP = React.useRef(winState);
  useEffect(() => {
    if (prevWinP.current !== winState) {
      const opened = winState.endsWith("o");
      if (opened) SOUNDS.windowOpen(); else SOUNDS.windowClose();
    }
    prevWinP.current = winState;
  }, [winState]);

  const rem = remainingOf(clock, now);
  const winOpen = pub.window.open && pub.window.endsAt > now;
  const winRem = winOpen ? Math.max(0, pub.window.endsAt - now) : 0;
  const live = props.filter((p) => p.active).sort((a, b) => b.ts - a.ts);
  const adopted = flags.adoptedId ? props.find((p) => p.id === flags.adoptedId) : null;
  const collapsed = flags.collapsed || (!adopted && rem === 0 && clock.endsAt);
  const lead = leadingProposal(props, endo);
  const board = (adopted || lead) && (
    TEAMS.map((t) => ({
      t,
      pct: blendedPct(t, (adopted || lead.p).terms, !!adopted, pub.cred[t]),
    })).sort((a, b) => b.pct - a.pct)
  );
  const seenInj = new Set();
  const dedupedInj = injects.filter((j) => {
    const base = String(j.id).split("-")[0];
    if (seenInj.has(base)) return false;
    seenInj.add(base); return true;
  });
  const wire = [
    ...dedupedInj.map((j) => ({ ...j, kind: "inject" })),
    ...comms.filter((c) => c.scored).map((c) => ({ ...c, kind: "comm" })),
  ].sort((a, b) => b.ts - a.ts).slice(0, 14);

  const leadSent = lead ? pub.sentiment[lead.p.id] : null;

  return (
    <div className="min-h-screen pz-screen" style={{ background: DEEP, color: PAPER, fontFamily: BODY_FONT }}>
      <div className="flex items-center justify-between px-8 py-3" style={{ background: CHARCOAL }}>
        <div>
          <Wordmark light h="38px" />
          <div className="text-xs tracking-widest pz-label mt-0.5" style={{ color: GOLD, fontFamily: MONO_FONT }}>
            {S.meta.projectorSubtitle}
          </div>
        </div>
        <div className="flex items-center gap-8">
          {!HIDE_INTL_MOOD && <MoodPanel moodKey={pub.mood} />}
          <div className="text-right">
            <div className="text-6xl tabular-nums" style={{ color: rem < 10 * 60 * 1000 ? RED : GOLD, fontFamily: FIG_FONT }}>{fmt(rem)}</div>
            <div className="text-xs tracking-widest pz-label opacity-80" style={{ fontFamily: LABEL_FONT }}>{S.meta.clockLabel}</div>
            <div className="mt-1"><SyncDot sync={sh.sync} dark /></div>
          </div>
        </div>
      </div>
      <GoldRule />
      {liveAnnouncement(ann, now) && (
        <div className="text-center py-2 text-lg" style={{ background: "#101314", color: PAPER, borderBottom: `2px solid ${GOLD}` }}>
          <span className="font-bold tracking-widest mr-3" style={{ color: GOLD }}>◆ GAMEMASTER ANNOUNCEMENT</span>
          {liveAnnouncement(ann, now).text}
        </div>
      )}

      {winOpen && (
        <div className="text-center py-2 font-bold tracking-widest" style={{ background: LIGHTGOLD, color: CHARCOAL }}>
          ◆ PRESS WINDOW {pub.window.n} OF {TOTAL_WINDOWS} OPEN — FILE YOUR COMMUNIQUÉ — {fmt(winRem)} ◆
        </div>
      )}
      {adopted && (
        <div className="text-center py-5" style={{ background: CHARCOAL, color: PAPER, fontFamily: BODY_HI }}>
          <div className="text-3xl font-bold">{S.meta.adoptedBanner}</div>
          <div className="text-sm mt-1">Proposed by {FLAGS[adopted.team]} {adopted.team} — endorsed by all delegations</div>
        </div>
      )}
      {collapsed && !adopted && (
        <div className="text-center py-5" style={{ background: RED }}>
          <div className="text-3xl font-bold">{S.meta.collapseBanner}</div>
          <div className="text-sm mt-1">{S.meta.collapseNote}</div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-6 p-6">
        {/* Wire */}
        <div>
          <h2 className="text-lg tracking-widest mb-3" style={{ color: GOLD }}>◆ DIPLOMATIC WIRE</h2>
          <div className="space-y-3">
            {wire.length === 0 && <div className="opacity-80 text-sm italic">Awaiting first dispatch…</div>}
            {wire.map((w) => w.kind === "inject" ? (
              <div key={w.id} className="p-3 rounded" style={w.moodShift ? { background: RED, color: PAPER, borderLeft: `4px solid ${PAPER}` } : { background: "white", color: CHARCOAL, borderLeft: `4px solid ${GOLD}` }}>
                <div className="text-xs tracking-widest pz-label font-bold" style={{ color: w.moodShift ? PAPER : "#a07800", fontFamily: MONO_FONT }}>{w.tag}{w.moodShift ? "" : " · NEWS"}</div>
                <div className="font-bold mt-0.5">{w.title}</div>
                <div className="text-sm mt-1" style={{ opacity: 0.9 }}>{w.body}</div>
                {w.reaction && <div className="text-sm mt-1 italic" style={{ color: PAPER, opacity: 0.92 }}><span className="text-xs pz-label not-italic" style={{ letterSpacing: "0.14em", color: GOLD }}>HOW IT'S PLAYING</span> {w.reaction}</div>}
              </div>
            ) : (
              <div key={w.id} className="p-3 rounded" style={{ background: "#101314", color: PAPER, borderLeft: `4px solid ${w.net <= -5 ? RED : GOLD}` }}>
                <div className="text-xs tracking-widest pz-label" style={{ color: GOLD, fontFamily: MONO_FONT }}>
                  {FLAGS[w.team]} {MINISTRY[w.team].wire} · {w.posture.toUpperCase()} · re: {w.subjectLabel}
                </div>
                <div className="text-sm mt-1">“{w.text}”</div>
                <div className="text-xs mt-1 italic" style={{ color: w.net <= -5 ? "#ff8a70" : w.net >= 2 ? GOLD : PAPER, opacity: 0.9 }}>
                  {receptionLabel(w.net)}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Proposals */}
        <div>
          <h2 className="text-lg tracking-widest mb-3" style={{ color: GOLD }}>◆ PROPOSALS ON THE TABLE</h2>
          {lead && leadSent != null && (
            <div className="p-3 rounded mb-3" style={{ background: CHARCOAL }}>
              <div className="text-xs tracking-widest pz-label opacity-80">GLOBAL PUBLIC ON THE LEADING DRAFT ({FLAGS[lead.p.team]} {lead.p.team})</div>
              <div className="flex items-center gap-2 mt-1">
                <div className="flex-1 h-4 rounded-full overflow-hidden" style={{ background: RED }}>
                  <div className="h-full" style={{ width: `${leadSent}%`, background: GOLD, transition: "width 0.8s" }} />
                </div>
                <span className="font-bold tabular-nums">{leadSent}% support</span>
              </div>
            </div>
          )}
          <div className="space-y-3">
            {live.length === 0 && <div className="opacity-80 text-sm italic">No proposals tabled yet.</div>}
            {live.map((p) => {
              const es = endorserList(endo, p.id);
              const pend = pendingList(endo, p.id);
              return (
                <div key={p.id} className="p-3 rounded" style={{ background: CHARCOAL, outline: flags.adoptedId === p.id ? `3px solid ${GOLD}` : "none" }}>
                  <div className="flex justify-between items-baseline">
                    <div className="font-bold">{FLAGS[p.team]} {p.team} draft</div>
                    <div className="text-2xl font-bold tabular-nums" style={{ color: es.length >= N_TEAMS - 1 ? GOLD : PAPER }}>
                      {es.length + 1}<span className="text-sm opacity-80">/{N_TEAMS}</span>
                    </div>
                  </div>
                  <TermPills terms={p.terms} dark />
                  <div className="text-xs mt-2 opacity-80">
                    Endorsed by: {es.length ? es.map((t) => FLAGS[t]).join(" ") : "— none yet —"}
                    {pend.length > 0 && <span style={{ color: LIGHTGOLD }}> · awaiting reaffirmation: {pend.map((t) => FLAGS[t]).join(" ")}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Credibility + standings */}
        <div>
          <h2 className="text-lg tracking-widest mb-3" style={{ color: GOLD }}>◆ DELEGATION CREDIBILITY</h2>
          <div className="space-y-2 mb-6">
            {TEAMS.map((t) => <CredBar key={t} team={t} val={pub.cred[t] ?? S.scoring.startCred} dark />)}
          </div>
          <h2 className="text-lg tracking-widest mb-3" style={{ color: GOLD }}>
            ◆ STANDINGS {adopted ? "— FINAL" : lead ? "· vs leading draft" : ""}
          </h2>
          {!board && <div className="opacity-80 text-sm italic">Standings appear once a proposal is tabled.</div>}
          {board && (
            <div className="space-y-2">
              {board.map((r, i) => (
                <div key={r.t} className="flex items-center gap-3 p-2 rounded" style={{ background: i === 0 ? GOLD : CHARCOAL, color: i === 0 ? CHARCOAL : PAPER }}>
                  <div className="w-8 text-xl font-bold">{i + 1}</div>
                  <div className="text-2xl">{FLAGS[r.t]}</div>
                  <div className="font-bold flex-1">{r.t}{MEDIATORS.includes(r.t) && <span className="text-xs opacity-80 ml-1">(mediator)</span>}</div>
                  <div className="text-xl font-bold tabular-nums">{flags.revealed ? `${r.pct}` : "—"}</div>
                </div>
              ))}
              <div className="text-xs opacity-80 mt-1">
                {flags.revealed ? `Final = ${DEAL_W_PCT}% deal outcome + ${CRED_W_PCT}% public credibility.` : "Rank order only — scores sealed until the debrief."}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* Mood shift as a first-class wire event. Emitting it as a non-floor inject
   gives it the ack interstitial, the chime, and the toast for free; the
   moodShift flag drives the red treatment on every surface. */
async function emitMoodWire(moodKey) {
  const mood = MOODS[moodKey]; if (!mood) return;
  const id = `MOOD-${moodKey}-${Date.now()}`;
  await sUpdate(K.injects, [],
    (cur) => (cur.some((x) => x.id === id) ? cur : [...cur, { id, tag: "PUBLIC MOOD HAS SHIFTED", title: `The public pulse is now: ${moodKey}`, body: mood.dispatch, ts: Date.now(), moodShift: true }]),
    (cur) => cur.some((x) => x.id === id));
}
/* Projector pulse panel. Flashes red for ~6s when the mood changes so a
   shift is impossible to miss from across a room. */
function MoodPanel({ moodKey }) {
  const [flash, setFlash] = useState(false);
  const prev = React.useRef(moodKey);
  useEffect(() => {
    if (prev.current !== moodKey) { setFlash(true); const t = setTimeout(() => setFlash(false), 6000); prev.current = moodKey; return () => clearTimeout(t); }
  }, [moodKey]);
  return (
    <div className="px-4 py-2 rounded max-w-xl" style={{ background: flash ? RED : DEEP, transition: "background 400ms ease", outline: flash ? `3px solid ${PAPER}` : "none" }}>
      <div className="text-xs tracking-widest pz-label mb-1" style={{ color: flash ? PAPER : GOLD }}>◆ THE PUBLIC PULSE{flash ? " — JUST CHANGED" : " — READ IT CAREFULLY"}</div>
      <div className="text-sm italic opacity-90" style={{ color: flash ? PAPER : undefined }}>{MOODS[moodKey]?.dispatch}</div>
    </div>
  );
}

/* ================= FACILITATOR ================= */
/* ============ PLAYERS (account games) ============
   Join code, the students who joined, and their delegation. Polls the games
   API; assigning a seat lets a waiting student in within a few seconds. */
const OBSERVER = "observer";
function PlayersPanel({ game, aiCtl }) {
  const [members, setMembers] = useState(null);
  const [pendingSeat, setPendingSeat] = useState({}); // userId -> delegation being saved
  const [err, setErr] = useState("");
  const [spreading, setSpreading] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api("GET", `/games/${encodeURIComponent(game.gameId)}`);
      setMembers((r.members || []).filter((m) => m.userId !== game.ownerId)
        .sort((a, b) => (a.joinedAt || "").localeCompare(b.joinedAt || "")));
    } catch (e) { setErr(e.message); }
  }, [game.gameId, game.ownerId]);
  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  const assign = async (userId, delegation) => {
    setPendingSeat((p) => ({ ...p, [userId]: delegation })); setErr("");
    try {
      const { member } = await api("POST", `/games/${encodeURIComponent(game.gameId)}/assign`, { userId, delegation });
      setMembers((ms) => ms.map((m) => (m.userId === userId ? { ...m, delegation: member.delegation } : m)));
    } catch (e) { setErr(e.message); }
    setPendingSeat((p) => { const n = { ...p }; delete n[userId]; return n; });
  };

  const list = members || [];
  const seatOf = (m) => (m.userId in pendingSeat ? pendingSeat[m.userId] : m.delegation);
  const waiting = list.filter((m) => !seatOf(m));
  const countIn = (t) => list.filter((m) => seatOf(m) === t).length;
  const humanSeats = TEAMS.filter((t) => aiCtl[t] !== "ai");

  // Waiting students go one by one to the human-played delegation with the fewest players.
  const spread = async () => {
    if (!humanSeats.length) { setErr("Every delegation is AI-played. Switch a seat to Human first."); return; }
    setSpreading(true);
    const counts = Object.fromEntries(humanSeats.map((t) => [t, countIn(t)]));
    for (const m of waiting) {
      const t = humanSeats.reduce((a, b) => (counts[b] < counts[a] ? b : a));
      counts[t] += 1;
      await assign(m.userId, t);
    }
    setSpreading(false);
  };

  return (
    <div className="mt-3 p-4 rounded" style={{ background: PLATE, textAlign: "left" }}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mb-3">
        <h3 className="font-bold tracking-wide" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>
          PLAYERS <span className="font-normal text-xs opacity-60">{game.title}</span>
        </h3>
        <div className="flex items-center gap-2">
          <span className="text-xs pz-label" style={{ opacity: 0.7 }}>JOIN CODE</span>
          <span className="px-3 py-1 rounded font-bold text-xl" style={{ background: CHARCOAL, color: GOLD, fontFamily: MONO_FONT, letterSpacing: "0.12em" }}>
            {game.code.toUpperCase()}
          </span>
        </div>
        <div className="text-sm" style={{ marginLeft: "auto" }}>
          {members === null ? "Loading players…" : `${list.length} joined`}
          {waiting.length > 0 && <span className="ml-2 px-2 py-0.5 rounded text-xs font-bold" style={{ background: RED, color: PAPER }}>{waiting.length} waiting for a delegation</span>}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-3">
        {TEAMS.map((t) => {
          const n = countIn(t), ai = aiCtl[t] === "ai";
          return (
            <span key={t} className="text-xs px-2 py-1 rounded" style={{ background: "white", fontFamily: MONO_FONT, color: !ai && n === 0 ? RED : CHARCOAL }}>
              {FLAGS[t]} {t} · {n} {ai ? "· AI seat" : n === 0 ? "· nobody yet" : ""}
            </span>
          );
        })}
        <span className="text-xs px-2 py-1 rounded" style={{ background: "white", fontFamily: MONO_FONT }}>Observers · {countIn(OBSERVER)}</span>
        {waiting.length > 0 && (
          <button onClick={spread} disabled={spreading} aria-busy={spreading ? "true" : "false"}
            className="px-3 py-1 rounded font-bold text-xs" style={{ background: CHARCOAL, color: PAPER, fontFamily: BODY_HI }}>
            Spread waiting students across human delegations
          </button>
        )}
      </div>

      {members && list.length === 0 && (
        <div className="text-sm" style={{ opacity: 0.75 }}>No students yet. They sign in, choose <b>Join a game</b> and type <b>{game.code.toUpperCase()}</b>.</div>
      )}
      {list.length > 0 && (
        <div className="grid gap-1.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>
          {list.map((m) => {
            const seat = seatOf(m);
            return (
              <div key={m.userId} className="flex items-center gap-2 px-2.5 py-1.5 rounded" style={{ background: "white", border: seat ? "1px solid transparent" : `1px solid ${RED}` }}>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold truncate" style={{ fontFamily: BODY_HI }}>{m.name}</div>
                  <div className="text-xs truncate" style={{ opacity: 0.6 }}>{m.email}</div>
                </div>
                <select value={seat || ""} disabled={m.userId in pendingSeat} aria-label={`Delegation for ${m.name}`}
                  onChange={(e) => assign(m.userId, e.target.value || null)}
                  className="text-sm px-2 py-1 rounded" style={{ background: PAPER, color: CHARCOAL, border: "1px solid #c9c4b8", maxWidth: 170 }}>
                  <option value="">— Unassigned —</option>
                  {TEAMS.map((t) => <option key={t} value={t}>{FLAGS[t]} {DELEG[t].name}{aiCtl[t] === "ai" ? " (AI seat)" : ""}</option>)}
                  <option value={OBSERVER}>Observer (projector view)</option>
                </select>
              </div>
            );
          })}
        </div>
      )}
      {err && <div className="mt-2 text-sm font-bold" role="alert" style={{ color: RED }}>{err}</div>}
    </div>
  );
}

/* v1.7 — Navigation. The facilitator console stays one scrolling page; a left
   sidebar (wide screens) jumps to its sections and marks where you are, and a
   pinned bar keeps the clock, pause and press-window status in view. */
function useScrollSpy(ids) {
  const [active, setActive] = useState(ids[0] || null);
  const lockUntil = React.useRef(0);
  /* A section picked from the sidebar stays marked until the reader scrolls
     well away: two sections can sit side by side, and position alone can't
     tell which of them was meant. */
  const pinned = React.useRef(null);
  const key = ids.join("|");
  useEffect(() => {
    let timer = 0;
    const measure = () => {
      timer = 0;
      if (Date.now() < lockUntil.current) return;
      if (pinned.current) {
        if (pinned.current.y == null) pinned.current.y = window.scrollY;
        if (Math.abs(window.scrollY - pinned.current.y) < 240) return;
        pinned.current = null;
      }
      let best = null, bestTop = -Infinity;
      for (const id of key.split("|")) {
        const el = document.getElementById(id);
        if (!el) continue;
        const top = el.getBoundingClientRect().top - 140;
        if (top <= 0 && top > bestTop) { best = id; bestTop = top; }
      }
      if (best) setActive(best);
    };
    /* A short timer, not requestAnimationFrame: frames stall in a background tab. */
    const onScroll = () => { if (!timer) timer = setTimeout(measure, 80); };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => { window.removeEventListener("scroll", onScroll); if (timer) clearTimeout(timer); };
  }, [key]);
  const jump = (id) => {
    const el = document.getElementById(id);
    if (!el) return;
    lockUntil.current = Date.now() + 900;
    pinned.current = { id, y: null };
    setActive(id);
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return [active, jump];
}
function SideNav({ groups, badges }) {
  const ids = groups.flatMap(([, items]) => items.map(([id]) => id));
  const [active, jump] = useScrollSpy(ids);
  return (
    <nav aria-label="Console sections" className="hidden lg:block shrink-0 pz-sidenav"
      style={{ width: "13.5rem", position: "sticky", top: "3.6rem", alignSelf: "flex-start", maxHeight: "calc(100vh - 3.6rem)", overflowY: "auto", padding: "1rem 0.75rem", textAlign: "left" }}>
      {groups.map(([label, items]) => (
        <div key={label} className="mb-4">
          <div className="text-xs pz-label mb-1 px-2" style={{ opacity: 0.6, letterSpacing: "0.12em" }}>{label.toUpperCase()}</div>
          {items.map(([id, text]) => (
            <button key={id} onClick={() => jump(id)} aria-current={active === id ? "true" : undefined}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-sm"
              style={{ boxShadow: "none", textAlign: "left", fontFamily: BODY_HI,
                background: active === id ? CHARCOAL : "transparent", color: active === id ? GOLD : CHARCOAL }}>
              <span>{text}</span>
              {badges && badges[id] ? <span className="px-1.5 rounded-full text-xs font-bold" style={{ background: RED, color: PAPER }}>{badges[id]}</span> : null}
            </button>
          ))}
        </div>
      ))}
    </nav>
  );
}

function Facilitator({ sh, game, onExit }) {
  const { clock, props, endo, injects, flags, pub, comms, pull, aiCtl } = sh;
  const [now, setNow] = useState(Date.now());
  /* ---- AI seat host: this console runs every seat toggled to AI ---- */
  const aiMem = React.useRef({});
  const aiBusy = React.useRef(false);
  const syncRef = React.useRef(sh.sync);
  useEffect(() => { syncRef.current = sh.sync; }, [sh.sync]);
  /* Seat toggles: optimistic UI + COALESCED writes. Storage is rate-limited,
     so rapid presses (e.g. flipping all seven seats) must become one
     read-modify-write, not seven. Intents accumulate; a short debounce
     flushes them in a single K.ai write. */
  const [seatLocal, setSeatLocal] = useState({});
  const seatIntents = React.useRef({});
  const seatFlushTimer = React.useRef(null);
  const flushSeats = async () => {
    const intents = { ...seatIntents.current };
    seatIntents.current = {};
    if (!Object.keys(intents).length) return;
    let ok = false;
    try {
      /* Atomic merge INSIDE the write chain: apply only the toggled seats
         onto the freshest in-chain doc. Two racing flushes (clicks split
         across debounce cycles) now serialize and each merges its own
         intents — neither can clobber the other's seats from a stale read.
         (The prior read-outside / write-whole-map path is what reverted a
         seat that landed alone in one flush, e.g. China.) */
      ok = await writeDoc((d) => {
        const curAi = { ...DEFAULT_AI, ...(d[K.ai] || {}) };
        Object.assign(curAi, intents);
        d[K.ai] = curAi;
        return d;
      });
      await pull();
    } catch { ok = false; }
    if (ok) {
      setSeatLocal((s) => {
        const n = { ...s };
        Object.keys(intents).forEach((k) => delete n[k]);
        return n;
      });
    } else {
      Object.assign(seatIntents.current, intents);
      if (seatFlushTimer.current) clearTimeout(seatFlushTimer.current);
      seatFlushTimer.current = setTimeout(flushSeats, 1500);
    }
  };
  const toggleSeat = (t) => {
    const target = (seatLocal[t] ?? aiCtl[t]) === "ai" ? "human" : "ai";
    setSeatLocal((s) => ({ ...s, [t]: target }));
    seatIntents.current[t] = target;
    if (seatFlushTimer.current) clearTimeout(seatFlushTimer.current);
    seatFlushTimer.current = setTimeout(flushSeats, 400);
  };
  useEffect(() => {
    const tick = async () => {
      if (aiBusy.current) return;
      if (syncRef.current !== "ok") return; // storage unhealthy — shed load, don't pile on
      aiBusy.current = true;
      try {
        /* ONE snapshot per tick, shared by every AI seat. Storage is
           rate-limited; per-seat refetching (the v1.1.0 bug) multiplied
           request volume ~7× and could trip the limiter, which then
           broke sync for the whole conference. */
        const [ctlRaw, clockS, propsS, endoS, pubS, commsS, flagsS] = await Promise.all([
          sGet(K.ai, DEFAULT_AI), sGet(K.clock, DEFAULT_CLOCK), sGet(K.props, []),
          sGet(K.endo, {}), sGet(K.pub, DEFAULT_PUB), sGet(K.comms, []), sGet(K.flags, DEFAULT_FLAGS),
        ]);
        const ctl = { ...DEFAULT_AI, ...ctlRaw };
        const aiTeams = TEAMS.filter((x) => ctl[x] === "ai");  // __caps key is not a team
        if (!aiTeams.length) return;
        const snapshot = { clock: clockS, props: propsS, endo: endoS, pub: pubS, comms: commsS, flags: flagsS };
        let acted = false;
        for (const t of aiTeams) {
          if (snapshot.flags.adoptedId) break;
          const nowTs = Date.now();
          const mem = (aiMem.current[t] = aiMem.current[t] || { lastTableTs: 0, remarked: {} });
          const caps = aiCapsFor(t, ctl.__caps);
          const actions = aiDecide(t, snapshot, nowTs, mem, DEFAULT_CLOCK.remainingMs).filter((a) =>
            (a.type === "endorse" || a.type === "withdraw") ? caps.endorse :
            a.type === "table" ? caps.table :
            a.type === "amend" ? caps.amend :
            (a.type === "file" || a.type === "floor") ? caps.speak : true);
          for (const a of actions) {
            acted = true;
            if (a.type === "endorse") await opEndorse(t, a.pid, true);
            else if (a.type === "withdraw") await opEndorse(t, a.pid, false);
            else if (a.type === "table" || a.type === "amend") {
              const r = await opSubmitDraft(t, a.terms);
              if (r.ok) mem.lastTableTs = nowTs;
            } else if (a.type === "floor") {
              mem.remarked[a.draftId] = true;
              const fid = `FLOOR_${t}_${nowTs}`;
              await sUpdate(K.injects, [],
                (cur) => (cur.some((x) => x.id === fid) ? cur : [...cur, { id: fid, tag: "FROM THE FLOOR", title: a.text, body: "", ts: nowTs, floor: true }]),
                (cur) => cur.some((x) => x.id === fid));
            } else if (a.type === "file") {
              const lead = leadingProposal(snapshot.props.filter((p) => p.active && p.team !== t), snapshot.endo);
              const worstIss = lead ? worstIssueFor(t, lead.p.terms) : null;
              const subjectLabel = a.subject.type === "general" ? "the situation"
                : `${a.subject.stance === "for" ? "IN SUPPORT OF" : "AGAINST"} the ${a.leadTeam} draft`;
              const text = await composeAiCommunique(t, {
                subject: a.subject, posture: a.posture, leadTeam: a.leadTeam,
                moodDispatch: MOODS[snapshot.pub.mood]?.dispatch || "", worstIss, subjectLabel,
              });
              await opFileCommunique(t, { posture: a.posture, subject: a.subject, subjectLabel, text, moodKey: snapshot.pub.mood });
            }
          }
          /* Keep the shared snapshot coherent for the remaining seats this
             tick without refetching: endorse/draft effects are re-read from
             storage only where adoption may have occurred. */
          if (actions.some((a) => a.type === "endorse")) {
            snapshot.flags = await sGet(K.flags, DEFAULT_FLAGS);
            snapshot.endo = await sGet(K.endo, {});
          }
        }
        if (acted) await pull();
      } finally { aiBusy.current = false; }
    };
    const timer = setInterval(tick, AI_CFG.tickMs);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [customTag, setCustomTag] = useState("FLASH");
  const [customTitle, setCustomTitle] = useState("");
  const [customBody, setCustomBody] = useState("");
  const [busy, setBusy] = useState("");
  const [designer, setDesigner] = useState(false);
  useEffect(() => { readDesigner().then(setDesigner); }, []);
  /* v1.5 — Every GM action acknowledges itself: the button shows a busy state
     while its label matches `busy`, and a confirmation toast appears when it
     completes (or an error if it failed). Singapore post-mortem: repeated
     presses because nothing visibly responded. */
  const [gmNote, setGmNote] = useState(null);
  const noteTimer = React.useRef(null);
  const note = (text, kind) => {
    setGmNote({ text, kind: kind || "ok", at: Date.now() });
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setGmNote(null), kind === "err" ? 6000 : 2500);
  };
  const [exportText, setExportText] = useState(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [annText, setAnnText] = useState("");
  const [annMin, setAnnMin] = useState(10);   // minutes pinned; 0 = until cleared
  const [openSx, setOpenSx] = useState(null);
  const [override, setOverride] = useState({});
  const [exemplars, setExemplars] = useState([]);
  const [benchText, setBenchText] = useState("");
  const [benchPosture, setBenchPosture] = useState(POSTURES[1] || POSTURES[0]);
  const [benchResult, setBenchResult] = useState(null);
  const [exForm, setExForm] = useState({ text: "", e: 3, l: 3, p: 3, ad: false, note: "" });
  useEffect(() => { (async () => setExemplars(await sGet(K.exemplars, [])))(); }, []);
  const [gmThreads, setGmThreads] = useState({});
  const [gmReplies, setGmReplies] = useState({});
  /* Chat monitor: #table plus every delegation pair, all read-only except the GM's own posts in #table. */
  const chatChans = [{ id: "table", label: "# table", key: tableKey(P) },
    ...TEAMS.flatMap((a, i) => TEAMS.slice(i + 1).map((b) => ({ id: `${a}|${b}`, label: `${FLAGS[a]} ${a} ↔ ${FLAGS[b]} ${b}`, key: dmKey(P, a, b) })))];
  const [chatLogs, setChatLogs] = useState({});
  const [chatSel, setChatSel] = useState("table");
  const [chatPost, setChatPost] = useState("");
  const { ann } = sh;
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      const entries = await Promise.all(TEAMS.map(async (t) => [t, await sGet(gmKey(t), [])]));
      const logs = await Promise.all(chatChans.map(async (c) => [c.key, await sGet(c.key, [])]));
      if (alive) { setGmThreads(Object.fromEntries(entries)); setChatLogs(Object.fromEntries(logs)); }
    };
    poll();
    const t = setInterval(poll, 6000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const rem = remainingOf(clock, now);
  const winOpen = pub.window.open && pub.window.endsAt > now;

  const GM_OK = { pauseSession: "Session paused — team consoles are locked", resumeSession: "Session resumed",
    reset: "Session reset", reveal: "Scores revealed", collapse: "Talks collapsed" };
  const act = async (label, fn, okMsg) => {
    setBusy(label);
    try { await fn(); await pull(); note(okMsg || GM_OK[label] || `✓ ${label} done`); }
    catch (e) { note(e && e.friendly ? e.friendly : `${label}: something went wrong — try again`, "err"); }
    finally { setBusy(""); }
  };
  const clockSet = (c) => sSet(K.clock, c);
  const start = () => clockSet({ running: true, endsAt: Date.now() + rem, remainingMs: rem });
  const pause = () => clockSet({ running: false, endsAt: null, remainingMs: rem });
  const nudge = (min) => {
    const nr = Math.max(0, rem + min * 60 * 1000);
    return clockSet(clock.running ? { running: true, endsAt: Date.now() + nr, remainingMs: nr } : { running: false, endsAt: null, remainingMs: nr });
  };

  const fire = (j) => act(j.id, async () => {
    const already = (list) => list.some((x) => String(x.id).split("-")[0] === j.id);
    const stamped = { ...j, id: `${j.id}-${Date.now()}`, ts: Date.now() };
    await sUpdate(K.injects, [],
      (cur) => (already(cur) ? cur : [...cur, stamped]),
      (cur) => already(cur));
    if (j.mood) {
      const p = await sGet(K.pub, DEFAULT_PUB);
      if (p.mood !== j.mood) {
        await sSet(K.pub, { ...p, mood: j.mood });
        await emitMoodWire(j.mood);
      }
    }
  });
  const fireCustom = () => {
    if (!customTitle.trim()) return;
    return act("custom", async () => {
      const cid = `C-${Date.now()}`;
      await sUpdate(K.injects, [],
        (cur) => (cur.some((x) => x.id === cid) ? cur : [...cur, { id: cid, tag: customTag || "FLASH", title: customTitle, body: customBody, ts: Date.now() }]),
        (cur) => cur.some((x) => x.id === cid));
      setCustomTitle(""); setCustomBody("");
    });
  };
  /* ---- Stage 1 console additions ---- */
  // Credibility override: absolute set for one delegation.
  const setCredAbs = (t, value) => act(`cred ${t}`, async () => {
    const v = Math.max(0, Math.min(100, Number(value)));
    if (!Number.isFinite(v)) return;
    await writeDoc((d) => {
      const p = { ...(d[K.pub] || DEFAULT_PUB) };
      p.cred = { ...(p.cred || {}), [t]: v };
      d[K.pub] = p; return d;
    });
  });
  // Endorsement override: force on/off for any team on any draft (GM-attributed).
  const gmEndorse = (t, pid, on) => act(`endorse ${t}`, async () => {
    await opEndorse(t, pid, on, true);
    await sUpdate(K.ann, [], (cur) => [...cur, { ts: Date.now(), gm: true, text: `GM ${on ? "set" : "removed"} ${t} endorsement on draft ${pid}` }], () => true);
  });
  // AI per-seat capability toggle (stored beside seat control under __caps).
  const toggleCap = (t, cap) => act(`cap ${t}`, async () => {
    await writeDoc((d) => {
      const ai = { ...DEFAULT_AI, ...(d[K.ai] || {}) };
      const caps = { ...(ai.__caps || {}) };
      const cur = { ...AI_CAPS_ALL, ...(caps[t] || {}) };
      cur[cap] = !cur[cap]; caps[t] = cur; ai.__caps = caps;
      d[K.ai] = ai; return d;
    });
  });
  // Full session export (JSON download). Everything the debrief or a researcher needs.
  const exportSession = () => {
    const rec = {
      scenario: S.meta.id, title: S.meta.title, exportedAt: new Date().toISOString(),
      clock, props, endo, injects, flags, pub, ann: sh.ann || [], seats: aiCtl,
      comms: designer ? comms : comms.map(({ sx, ...rest }) => rest),
      issues: ISSUES.map((i) => ({ id: i.id, label: i.label, type: i.type, options: i.options })),
      delegations: S.delegations.map((d) => ({ id: d.id, name: d.name, mediator: !!d.mediator })),
    };
    const txt = JSON.stringify(rec, null, 1);
    setExportText(txt);
    note("Session export ready below — copy it, or open it in a new tab and save");
  };
  const copyExport = async () => {
    try { await navigator.clipboard.writeText(exportText || ""); note("Copied to clipboard — paste into a text file and save as .json"); }
    catch { note("Copy blocked by the browser — select the text in the box and copy it by hand", "err"); }
  };
  const openExportTab = () => {
    try {
      const blob = new Blob([exportText || ""], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const w = window.open(url, "_blank");
      if (!w) throw new Error("popup");
      note("Opened in a new tab — use the browser's Save Page As… to keep it");
    } catch { note("The browser blocked the new tab — use Copy instead", "err"); }
  };
  // v1.5 — Session pause / resume (one atomic write across clock, window, flags).
  /* Freeze clock and press window into the doc. A no-op if already paused, so
     pausing twice never overwrites the saved window remainder. */
  const freezeDoc = () => writeDoc((d) => {
      const c = d[K.clock] || DEFAULT_CLOCK; const p = d[K.pub] || DEFAULT_PUB; const f = d[K.flags] || DEFAULT_FLAGS;
      if (f.paused) return d;
      const nowT = Date.now();
      const cRem = c.running && c.endsAt ? Math.max(0, c.endsAt - nowT) : c.remainingMs;
      const wRem = p.window.open && p.window.endsAt ? Math.max(0, p.window.endsAt - nowT) : null;
      d[K.clock] = { running: false, endsAt: null, remainingMs: cRem };
      if (wRem != null) d[K.pub] = { ...p, window: { ...p.window, endsAt: null } };
      d[K.flags] = { ...f, paused: true, pausedAt: nowT, winRemMs: wRem };
      return d;
  });
  const pauseSession = () => act("pauseSession", freezeDoc);
  /* Account games only. End of class: freeze the game, mark it paused (students
     can't write or rejoin until Resume on the dashboard), back to the dashboard. */
  const saveFailed = () => Object.assign(new Error("save"), { friendly: "Couldn't save the game. Check your connection and try again." });
  const setGameStatus = async (status) => {
    try { await api("POST", `/games/${encodeURIComponent(game.gameId)}/status`, { status }); }
    catch (e) { throw Object.assign(e, { friendly: e.message }); }
  };
  const pauseForNextClass = () => act("pauseForNextClass", async () => {
    if (!(await freezeDoc())) throw saveFailed();
    await setGameStatus("paused");
    onExit(`"${game.title}" is paused. Choose Resume here when your next class starts.`);
  });
  // End: stop the clock for good, then mark completed (read-only; frees the word).
  const endGame = () => act("endGame", async () => {
    const ok = await writeDoc((d) => {
      const c = d[K.clock] || DEFAULT_CLOCK; const p = d[K.pub] || DEFAULT_PUB; const f = d[K.flags] || DEFAULT_FLAGS;
      const nowT = Date.now();
      d[K.clock] = { running: false, endsAt: null, remainingMs: c.running && c.endsAt ? Math.max(0, c.endsAt - nowT) : c.remainingMs };
      if (p.window.open) d[K.pub] = { ...p, window: { ...p.window, endsAt: null } };
      d[K.flags] = { ...f, paused: false, pausedAt: null, winRemMs: null };
      return d;
    });
    if (!ok) throw saveFailed();
    await setGameStatus("completed");
    onExit(`"${game.title}" has ended. Its results stay available here.`);
  });
  const [confirmEnd, setConfirmEnd] = useState(false);
  const resumeSession = () => act("resumeSession", async () => {
    await writeDoc((d) => {
      const c = d[K.clock] || DEFAULT_CLOCK; const p = d[K.pub] || DEFAULT_PUB; const f = d[K.flags] || DEFAULT_FLAGS;
      const nowT = Date.now();
      d[K.clock] = { running: true, endsAt: nowT + (c.remainingMs || 0), remainingMs: c.remainingMs || 0 };
      if (f.winRemMs != null && p.window.open) d[K.pub] = { ...p, window: { ...p.window, endsAt: nowT + f.winRemMs } };
      d[K.flags] = { ...f, paused: false, pausedAt: null, winRemMs: null };
      return d;
    });
  });
  // Act-as-delegation failsafe. Substituted actions are logged as GM-attributed.
  const [subTeam, setSubTeam] = useState(TEAMS[0]);
  const [subDraft, setSubDraft] = useState({});
  const [subText, setSubText] = useState("");
  const [subPosture, setSubPosture] = useState(POSTURES[0]);
  const [subSubject, setSubSubject] = useState("SITUATION");
  const gmLog = (text) => sUpdate(K.ann, [], (cur) => [...cur, { ts: Date.now(), gm: true, text }], () => true);
  const subTable = () => act(`table as ${subTeam}`, async () => {
    const r = await opSubmitDraft(subTeam, subDraft);
    if (!r.ok) throw Object.assign(new Error("t"), { friendly: r.reason === "table-full" ? "Table is full." : "Could not table." });
    await gmLog(`GM tabled/amended a draft on behalf of ${subTeam}`);
  });
  const subFile = () => act(`file as ${subTeam}`, async () => {
    if (!pub.window.open) throw Object.assign(new Error("w"), { friendly: "No press window is open." });
    if (subText.trim().length < 20) throw Object.assign(new Error("s"), { friendly: "Statement needs at least 20 characters." });
    await opFileCommunique(subTeam, { posture: subPosture, subject: subSubject, subjectLabel: subSubject === "SITUATION" ? "the situation" : subSubject, text: subText.trim().slice(0, 400), moodKey: pub.mood });
    await gmLog(`GM filed a communiqué on behalf of ${subTeam} (window ${pub.window.n})`);
    setSubText("");
  });

  const setDomestic = (t, key) => act("dom-" + t, async () => {

    const p = await sGet(K.pub, DEFAULT_PUB);

    await sSet(K.pub, { ...p, domestic: { ...(p.domestic || {}), [t]: key || undefined } });

  });

  const setMood = (m) => act(m, async () => {
    const p = await sGet(K.pub, DEFAULT_PUB);
    if (p.mood === m) return;
    await sSet(K.pub, { ...p, mood: m });
    await emitMoodWire(m);
  });

  const openWindow = () => act("window", async () => {
    const p = await sGet(K.pub, DEFAULT_PUB);
    if (p.window.n >= TOTAL_WINDOWS) return;
    await sSet(K.pub, { ...p, window: { n: p.window.n + 1, open: true, endsAt: Date.now() + WINDOW_MINUTES * 60000, penalized: p.window.penalized || [] } });
  });
  const closeWindow = () => act("closewin", async () => {
    const p = await sGet(K.pub, DEFAULT_PUB);
    const cm = await sGet(K.comms, []);
    const n = p.window.n;
    const filed = new Set(cm.filter((c) => c.window === n).map((c) => c.team));
    const cred = { ...p.cred };
    const missed = [];
    TEAMS.forEach((t) => {
      if (!filed.has(t)) { cred[t] = Math.max(0, (cred[t] ?? S.scoring.startCred) - MISSED_FILING_PENALTY); missed.push(t); }
    });
    await sSet(K.pub, { ...p, cred, window: { ...p.window, open: false, endsAt: null } });
    if (missed.length) {
      const inj = await sGet(K.injects, []);
      await sSet(K.injects, [...inj, {
        id: `W${n}-${Date.now()}`, tag: PD.pressRoomTag,
        title: `Window ${n} closes — silence noted`,
        body: `${missed.join(", ")} declined to comment. Correspondents read the silence as weakness.`, ts: Date.now(),
      }]);
    }
  });

  /* ---- v1.6 — Automatic schedule (cartridge `schedule.items`) ----
     Each item fires once when the clock reaches its `at` (minutes remaining):
     an inject, a press window, a timed announcement, or a facilitator-only
     note. Fired ids live in the game doc (flags.schedFired) so a reload never
     re-fires. Like AI seats, the schedule runs only while this console is open. */
  const schedItems = (S.schedule && S.schedule.items) || [];
  const schedAuto = flags.schedAuto ?? !!(S.schedule && S.schedule.autoByDefault);
  const schedFired = flags.schedFired || [];
  const schedBusy = React.useRef(false);
  /* id -> when this console started it; covers the moment before the doc echoes back. */
  const schedSeen = React.useRef(new Map());
  const schedPending = (it) => Date.now() - (schedSeen.current.get(it.id) || 0) < 15000;
  const schedText = (it) => {
    const kind = scheduleKind(it);
    if (kind === "inject") { const j = INJECT_LIB.find((x) => x.id === it.inject); return `${it.inject} · ${j ? j.title : "inject"}`; }
    if (kind === "window") return "Press window opens";
    return String(it[kind] ?? "");
  };
  const markScheduled = async (it) => {
    let fresh = false;
    const ok = await writeDoc((d) => {
      const f = d[K.flags] || DEFAULT_FLAGS;
      const done = f.schedFired || [];
      fresh = !done.includes(it.id);
      if (fresh) d[K.flags] = { ...f, schedFired: [...done, it.id] };
      return d;
    });
    return ok && fresh;
  };
  const runScheduled = async (it) => {
    schedSeen.current.set(it.id, Date.now());
    if (!(await markScheduled(it))) { await pull(); return; }
    const kind = scheduleKind(it);
    if (kind === "inject") {
      const j = INJECT_LIB.find((x) => x.id === it.inject);
      if (j) await fire(j);
    } else if (kind === "window") {
      if (pub.window.open) await closeWindow();
      await openWindow();
    } else if (kind === "announce") {
      await act("announce", async () => {
        const aid = `A-${it.id}-${Date.now()}`;
        const mins = Number(it.minutes) > 0 ? Number(it.minutes) : 0;
        await sUpdate(K.ann, [],
          (a) => (a.some((x) => x.id === aid) ? a : [...a, { id: aid, text: String(it.announce), ts: Date.now(), ttlMs: mins ? mins * 60 * 1000 : null }]),
          (a) => a.some((x) => x.id === aid));
      }, "Scheduled announcement pinned");
    } else {
      await pull();
      note(`Schedule note: ${it.note}`);
    }
  };
  const skipScheduled = (it) => act("schedule", async () => { schedSeen.current.set(it.id, Date.now()); await markScheduled(it); }, "Skipped");
  const toggleSchedAuto = () => act("schedule", () => writeDoc((d) => {
    const f = d[K.flags] || DEFAULT_FLAGS;
    d[K.flags] = { ...f, schedAuto: !(f.schedAuto ?? !!(S.schedule && S.schedule.autoByDefault)) };
    return d;
  }), schedAuto ? "Schedule set to manual" : "Schedule set to automatic");
  const schedLive = schedItems.length > 0 && schedAuto && clock.running && !flags.paused && !flags.adoptedId && !flags.collapsed;
  const schedNext = schedItems.find((it) => !schedFired.includes(it.id)) || null;
  useEffect(() => {
    if (!schedLive || schedBusy.current || busy) return;
    /* A scheduled window that has run out is closed here, so non-filers are
       penalized without the facilitator watching the timer. */
    const expired = pub.window.open && pub.window.endsAt && pub.window.endsAt <= now;
    const due = schedItems.find((it) => !schedFired.includes(it.id) && !schedPending(it) && rem <= it.at * 60000);
    if (!expired && !due) return;
    schedBusy.current = true;
    (expired ? closeWindow() : runScheduled(due)).catch(() => {}).finally(() => { schedBusy.current = false; });
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  const reveal = () => act("reveal", async () => {
    const f = await sGet(K.flags, DEFAULT_FLAGS);
    await sSet(K.flags, { ...f, revealed: !f.revealed });
  });
  const collapse = () => act("collapse", async () => {
    const f = await sGet(K.flags, DEFAULT_FLAGS);
    await sSet(K.flags, { ...f, collapsed: true });
  });
  const applyOverride = (c) => {
    const v = Number(override[c.id]);
    if (!Number.isFinite(v)) return;
    const clamped = Math.max(-10, Math.min(10, Math.round(v)));
    return act("ov-" + c.id, async () => {
      const delta = clamped - c.net;
      await sUpdate(K.comms, [],
        (cm) => cm.map((x) => (x.id === c.id ? { ...x, net: clamped, overridden: true } : x)),
        (cm) => cm.some((x) => x.id === c.id && x.net === clamped));
      const p = await sGet(K.pub, DEFAULT_PUB);
      const cred = { ...p.cred };
      cred[c.team] = Math.max(0, Math.min(100, (cred[c.team] ?? S.scoring.startCred) + delta));
      const sentiment = { ...p.sentiment };
      if (c.subject && c.subject.type === "prop") {
        const cur = sentiment[c.subject.id] ?? 50;
        const w = (cred[c.team] ?? S.scoring.startCred) / 100;
        sentiment[c.subject.id] = Math.max(0, Math.min(100,
          cur + Math.round(delta * w * (c.subject.stance === "for" ? 1 : -1))));
      }
      await sSet(K.pub, { ...p, cred, sentiment });
      setOverride((o) => ({ ...o, [c.id]: "" }));
    });
  };
  const runBench = () => act("bench", async () => {
    setBenchResult({ pending: true });
    try {
      const ex = await sGet(K.exemplars, []);
      const sx = await scoreCommunique({ team: TEAMS[0], posture: benchPosture,
        subjectLabel: "the situation", text: benchText.trim(), moodKey: pub.mood, exemplars: ex });
      setBenchResult({ sx, ...explainNet(sx, benchPosture, pub.mood) });
    } catch (e) { setBenchResult({ error: String(e.message || e) }); }
  });
  const addExemplar = () => act("ex", async () => {
    const id = `X-${Date.now()}`;
    const rec = { id, text: exForm.text.trim(), e: +exForm.e, l: +exForm.l, p: +exForm.p, ad: !!exForm.ad, note: exForm.note.trim() };
    await sUpdate(K.exemplars, [],
      (xs) => (xs.some((x) => x.id === id) ? xs : [...xs, rec].slice(-8)),
      (xs) => xs.some((x) => x.id === id));
    setExemplars(await sGet(K.exemplars, []));
    setExForm({ text: "", e: 3, l: 3, p: 3, ad: false, note: "" });
  });
  const dropExemplar = (id) => act("exdel", async () => {
    await sUpdate(K.exemplars, [], (xs) => xs.filter((x) => x.id !== id), (xs) => !xs.some((x) => x.id === id));
    setExemplars(await sGet(K.exemplars, []));
  });
  const postAnnouncement = () => {
    if (!annText.trim()) return;
    return act("announce", async () => {
      const aid = `A-${Date.now()}`;
      await sUpdate(K.ann, [],
        (a) => (a.some((x) => x.id === aid) ? a : [...a, { id: aid, text: annText.trim(), ts: Date.now(), ttlMs: annMin > 0 ? annMin * 60 * 1000 : null }]),
        (a) => a.some((x) => x.id === aid));
      setAnnText("");
    }, annMin > 0 ? `Announcement pinned for ${annMin} min` : "Announcement pinned until cleared");
  };
  const clearAnnouncement = () => act("clearAnnounce", async () => {
    const cid = `CLR-${Date.now()}`;
    await sUpdate(K.ann, [], (a) => (a.some((x) => x.id === cid) ? a : [...a, { id: cid, clear: true, ts: Date.now() }]), (a) => a.some((x) => x.id === cid));
  }, "Announcement cleared");
  const replyGm = (team) => {
    const text = (gmReplies[team] || "").trim();
    if (!text) return;
    return act("gm-" + team, async () => {
      const mid = `gm-${Date.now()}`;
      await sUpdate(gmKey(team), [],
        (m) => (m.some((x) => x.id === mid) ? m : [...m, { id: mid, from: "gm", text, ts: Date.now() }]),
        (m) => m.some((x) => x.id === mid));
      setGmReplies((r) => ({ ...r, [team]: "" }));
      const entries = await Promise.all(TEAMS.map(async (t) => [t, await sGet(gmKey(t), [])]));
      setGmThreads(Object.fromEntries(entries));
    });
  };
  const postTable = () => {
    const text = chatPost.trim();
    if (!text) return;
    return act("chat-post", async () => {
      const m = newMsg("gm", text);
      await sUpdate(tableKey(P), [], (l) => appendMsg(l, m), (l) => l.some((x) => x.id === m.id));
      setChatPost("");
      setChatLogs((p) => ({ ...p, [tableKey(P)]: appendMsg(p[tableKey(P)] || [], m) }));
    });
  };
  const resetAll = (confirmed) => {
    if (!confirmed) { setConfirmReset(true); return; }
    setConfirmReset(false);
    return act("reset", async () => {
      /* One atomic write instead of nine sequential ones: fewer requests
         against the rate limiter, and no window in which the game is half-reset. */
      await writeDoc((d) => {
        d[K.clock] = DEFAULT_CLOCK; d[K.props] = []; d[K.endo] = {};
        d[K.injects] = []; d[K.flags] = DEFAULT_FLAGS; d[K.pub] = DEFAULT_PUB;
        d[K.comms] = []; d[K.ann] = []; d[K.ai] = DEFAULT_AI;
        return d;
      });
      aiMem.current = {};
      setSeatLocal({});
      await writeDoc((d) => { for (const t of TEAMS) d[gmKey(t)] = []; for (const c of chatChans) d[c.key] = []; return d; });
    });
  };

  const firedIds = new Set(injects.map((j) => String(j.id).split("-")[0]));
  /* Delegations whose latest message to the gamemaster has no reply yet. */
  const awaitingN = TEAMS.filter((t) => { const th = gmThreads[t] || []; const lt = [...th].reverse().find((m) => m.from === "team"); return lt && !th.some((m) => m.from === "gm" && m.ts > lt.ts); }).length;
  const navGroups = [
    ["Run the game", [["sec-clock", "Clock and session"], schedItems.length ? ["pz-schedule", "Schedule"] : null, ["sec-injects", "Injects"], ["pz-messages", "Messages"], ["pz-chat", "Chat monitor"]].filter(Boolean)],
    ["Watch", [["sec-standings", "Standings"], ["pz-injects", "Filings"], ["sec-cred", "Credibility and mood"]]],
    ["Manage", [game ? ["sec-players", "Players"] : null, ["sec-seats", "Seats and overrides"], designer ? ["sec-calibration", "Calibration"] : null].filter(Boolean)],
  ];

  return (
    <div className="min-h-screen" style={{ background: PAPER, color: CHARCOAL, fontFamily: BODY_FONT, textAlign: "left" }}>
      {gmNote && (
        <div className="fixed left-1/2 z-50 px-4 py-2 rounded font-bold text-sm" role="status"
          style={{ top: 12, transform: "translateX(-50%)", background: gmNote.kind === "err" ? RED : CHARCOAL, color: gmNote.kind === "err" ? PAPER : GOLD, fontFamily: BODY_HI, maxWidth: "90vw" }}>
          {gmNote.kind === "err" ? "✕ " : "✓ "}{gmNote.text}
        </div>
      )}
      {busy && (
        <div className="fixed right-4 z-50 px-3 py-1 rounded text-xs" style={{ top: 12, background: LIGHTGOLD, color: CHARCOAL, fontFamily: MONO_FONT }}>working: {busy}…</div>
      )}
      <div className="sticky top-0 z-30 flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2"
        style={{ background: CHARCOAL, color: PAPER, borderBottom: `3px solid ${GOLD}` }}>
        <span className="text-2xl font-bold tabular-nums" style={{ color: rem < 600000 ? "#ff8a70" : GOLD, fontFamily: MONO_FONT }}>{fmt(rem)}</span>
        <span className="text-xs font-bold" style={{ fontFamily: MONO_FONT, color: flags.paused ? "#ff8a70" : clock.running ? "#4caf7d" : "#ff8a70" }}>
          {flags.paused ? "SESSION PAUSED" : clock.running ? "RUNNING" : "STOPPED"}</span>
        {flags.paused
          ? <button onClick={resumeSession} disabled={!!busy} className="px-3 py-1 rounded font-bold text-sm" style={{ background: GOLD, color: CHARCOAL }}>▶ Resume session</button>
          : clock.running
            ? <button onClick={pauseSession} disabled={!!busy} className="px-3 py-1 rounded font-bold text-sm" style={{ background: PAPER, color: CHARCOAL }}>❚❚ Pause session</button>
            : <button onClick={() => act("Start", start)} disabled={!!busy || rem <= 0} className="px-3 py-1 rounded font-bold text-sm" style={{ background: GOLD, color: CHARCOAL }}>▶ Start clock</button>}
        <span className="text-xs px-2 py-1 rounded" style={winOpen ? { background: GREEN, color: "white", fontWeight: 700 } : { background: "#3a4142", color: PAPER }}>
          {winOpen ? `Press window ${pub.window.n} open · ${fmt(pub.window.endsAt - now)}` : `Press windows ${pub.window.n}/${TOTAL_WINDOWS} used`}</span>
        {schedNext && <span className="text-xs" style={{ opacity: 0.85 }}>Next{schedAuto ? "" : " (manual)"}: {({ inject: `inject ${schedNext.inject}`, window: "press window", announce: "announcement", note: "facilitator note" })[scheduleKind(schedNext)]} at {schedNext.at}:00</span>}
        {awaitingN > 0 && <button onClick={() => { const el = document.getElementById("pz-messages"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }}
          className="px-2 py-1 rounded text-xs font-bold" style={{ background: RED, color: PAPER }}>● {awaitingN} awaiting your reply</button>}
        <span className="inline-flex items-center gap-3" style={{ marginLeft: "auto" }}>
          <span className="text-xs hidden md:inline" style={{ opacity: 0.6 }}>Facilitator · {S.meta.title}</span>
          {designer && <button onClick={async () => { try { await window.storage.delete("pz-designer", false); } catch {} setDesigner(false); note("Designer view off on this account. Enter the designer key again to restore it."); }}
              className="px-2 py-1 rounded text-xs" style={{ background: PLATE, color: RED, fontFamily: MONO_FONT }} title="Hide scoring detail on this account">designer view · off</button>}
          <TextSize dark /><SyncDot sync={sh.sync} dark />
        </span>
      </div>
      <div className="lg:flex lg:items-start">
      <SideNav groups={navGroups} badges={{ "pz-messages": awaitingN, "pz-schedule": schedItems.length - schedFired.length > 0 && schedAuto === false ? "manual" : 0 }} />
      <div className="flex-1 p-6" style={{ minWidth: 0, maxWidth: "82rem" }}>
      <ScoringNotice s={S} />
      {game && <div id="sec-players"><PlayersPanel game={game} aiCtl={{ ...aiCtl, ...seatLocal }} /></div>}

      {/* v1.5 — COMMAND PANEL: everything the GM touches during play, above the fold */}
      <div id="sec-clock" className="mt-3 p-4 rounded" style={{ background: PLATE }}>
        <div className="flex flex-wrap items-start gap-x-10 gap-y-4">
          <div>
            <div className="text-xs pz-label mb-1" style={{ opacity: 0.7 }}>{S.meta.clockLabel}</div>
            <div className="text-5xl tabular-nums pz-fig" style={{ color: rem < 10 * 60 * 1000 ? RED : CHARCOAL, lineHeight: 1 }}>{fmt(rem)}</div>
            <div className="text-xs mt-1" style={{ fontFamily: MONO_FONT, color: clock.running ? GREEN : RED }}>{flags.paused ? "SESSION PAUSED" : clock.running ? "RUNNING" : "STOPPED"}</div>
            {(() => { const n = TEAMS.filter((t) => { const th = gmThreads[t] || []; const lt = [...th].reverse().find((m) => m.from === "team"); return lt && !th.some((m) => m.from === "gm" && m.ts > lt.ts); }).length;
              return n > 0 ? <a href="#pz-messages" className="inline-block mt-2 px-2 py-1 rounded text-xs font-bold" style={{ background: RED, color: PAPER, fontFamily: BODY_HI }}>● {n} delegation{n > 1 ? "s" : ""} awaiting your reply</a> : null; })()}
          </div>
          <div>
      <h3 className="font-bold tracking-wide mb-2" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>CLOCK</h3>
      <div className="flex flex-wrap gap-2">
        {[["Start", start], ["Pause", pause], ["+5 min", () => nudge(5)], ["−5 min", () => nudge(-5)], [`Reset ${deadlineMinutes()}:00`, () => clockSet(DEFAULT_CLOCK)]].map(([l, f]) => (
          <button key={l} onClick={() => act(l, f)} disabled={!!busy}
            className="px-3 py-2 rounded font-bold text-sm" style={{ background: CHARCOAL, color: PAPER }}>{l}</button>
        ))}
      </div>
          </div>
          <div>
      <h3 className="font-bold tracking-wide mt-6 mb-2">PRESS WINDOWS ({pub.window.n}/{TOTAL_WINDOWS} used)</h3>
      <div className="flex gap-2">
        <button onClick={openWindow} disabled={!!busy || winOpen || pub.window.n >= TOTAL_WINDOWS}
          className="px-3 py-2 rounded font-bold text-sm" style={{ background: CHARCOAL, color: PAPER, fontFamily: BODY_HI }}>
          Open window {Math.min(pub.window.n + 1, TOTAL_WINDOWS)}
        </button>
        <button onClick={closeWindow} disabled={!!busy || !pub.window.open}
          className="px-3 py-2 rounded font-bold text-sm" style={{ background: CHARCOAL, color: PAPER }}>
          Close window (penalize non-filers)
        </button>
      </div>
      {winOpen && <div className="text-sm mt-1 font-bold" style={{ color: RED }}>Window {pub.window.n} open — {fmt(pub.window.endsAt - now)} left. {schedLive ? "The schedule closes it when time expires." : "Close it manually when time expires."}</div>}

          </div>
          <div>
      {/* ---- Session: pause / resume / export / restore ---- */}
      <h3 className="font-bold tracking-wide mb-2" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>SESSION {flags.paused && <span className="text-xs px-2 py-1 rounded ml-2" style={{ background: RED, color: PAPER }}>PAUSED — team consoles locked</span>}</h3>
      <div className="flex flex-wrap gap-2 mb-6 items-center">
        {game?.status === "completed" ? null : flags.paused
          ? <button onClick={resumeSession} disabled={!!busy} aria-busy={busy === "resumeSession" ? "true" : "false"} className="px-3 py-2 rounded font-bold text-sm" style={{ background: GREEN, color: PAPER }}>▶ Resume session</button>
          : <button onClick={pauseSession} disabled={!!busy} aria-busy={busy === "pauseSession" ? "true" : "false"} className="px-3 py-2 rounded font-bold text-sm" style={{ background: RED, color: PAPER }}>❚❚ Pause session (locks all teams)</button>}
        <button onClick={exportSession} disabled={!!busy} className="px-3 py-2 rounded font-bold text-sm" style={{ background: CHARCOAL, color: PAPER, fontFamily: BODY_HI }}>
          Export full session (JSON)
        </button>
        {game && game.status !== "completed" && <>
          <button onClick={pauseForNextClass} disabled={!!busy} aria-busy={busy === "pauseForNextClass" ? "true" : "false"}
            className="px-3 py-2 rounded font-bold text-sm" style={{ background: GOLD, color: CHARCOAL, fontFamily: BODY_HI }}>❚❚ Pause for next class</button>
          <button onClick={() => setConfirmEnd(true)} disabled={!!busy} aria-busy={busy === "endGame" ? "true" : "false"}
            className="px-3 py-2 rounded font-bold text-sm" style={{ background: PLATE, color: RED, fontFamily: BODY_HI, border: `1px solid ${RED}` }}>End game</button>
        </>}
        {game?.status === "completed" && <span className="text-sm font-bold" style={{ color: RED }}>This game has ended — results are read-only.</span>}
      </div>
      {game && game.status !== "completed" && flags.paused && (
        <div className="text-sm mb-4 -mt-4" style={{ color: GREEN }}>Students can rejoin now. Press <b>Resume session</b> when everyone is back in.</div>
      )}
      {exportText != null && (
        <div className="p-3 rounded mb-4" style={{ background: PLATE }}>
          <div className="text-xs pz-label mb-2" style={{ opacity: 0.7 }}>SESSION EXPORT · {S.meta.id} · {new Date().toLocaleString()}</div>
          <div className="flex flex-wrap gap-2 mb-2">
            <button onClick={copyExport} className="px-3 py-2 rounded font-bold text-sm" style={{ background: CHARCOAL, color: PAPER, fontFamily: BODY_HI }}>Copy to clipboard</button>
            <button onClick={openExportTab} className="px-3 py-2 rounded font-bold text-sm" style={{ background: CHARCOAL, color: PAPER, fontFamily: BODY_HI }}>Open in new tab</button>
            <button onClick={() => setExportText(null)} className="px-3 py-2 rounded text-sm" style={{ background: PLATE, color: CHARCOAL }}>Close</button>
          </div>
          <textarea readOnly value={exportText} onFocus={(e) => e.target.select()} className="w-full text-xs p-2 rounded" rows={6}
            style={{ fontFamily: MONO_FONT, background: "white", color: CHARCOAL, border: 0 }} />
          <div className="text-xs opacity-70 mt-1">Paste into any text file and save it as <b>.json</b>. To play on from it later, choose <b>New game</b> on your dashboard and pick this file.</div>
        </div>
      )}
      <div className="text-xs opacity-70 mb-2" style={{ maxWidth: 520 }}>Pause session is for a short break: it locks every team console and suspends the clock and press window. At the end of class use Pause for next class; the game is saved and resumes from your dashboard. Export keeps a copy for the debrief.</div>

          </div>
          <div>
      <h3 className="font-bold tracking-wide mt-6 mb-2">GAME CONTROL</h3>
      <div className="flex flex-wrap gap-2">
        <button onClick={reveal} disabled={!!busy} className="px-3 py-2 rounded font-bold text-sm" style={{ background: CHARCOAL, color: PAPER, fontFamily: BODY_HI }}>
          {flags.revealed ? "Hide scores" : "Reveal scores (debrief)"}
        </button>
        {!modeOf(S).implemented && <span className="self-center text-xs" style={{ color: "#a07800" }}>Scores are accord rules: not valid for a {modeOf(S).name.toLowerCase()}.</span>}
        <button onClick={collapse} disabled={!!busy || !!flags.adoptedId} className="px-3 py-2 rounded font-bold text-sm" style={{ background: RED, color: PAPER }}>
          Declare collapse
        </button>
        <button onClick={() => setConfirmReset(true)} disabled={!!busy} className="px-3 py-2 rounded font-bold text-sm"
          style={{ background: PLATE, color: RED, fontFamily: BODY_HI }}>Reset game</button>
        {confirmEnd && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6" style={{ background: "rgba(16,19,20,0.75)" }} onClick={() => setConfirmEnd(false)}>
            <div className="p-5 rounded max-w-md" style={{ background: PAPER, color: CHARCOAL }} onClick={(e) => e.stopPropagation()}>
              <div className="font-bold text-lg mb-2" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.04em" }}>END THIS GAME?</div>
              <div className="text-sm mb-4">The clock stops for good and nobody can make further moves. Students keep read-only access to the results, and the code <b>{game?.code.toUpperCase()}</b> is released. To continue in a later class instead, use <b>Pause for next class</b>.</div>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setConfirmEnd(false)} className="px-3 py-2 rounded font-bold text-sm" style={{ background: PLATE, color: CHARCOAL, fontFamily: BODY_HI }}>Cancel</button>
                <button onClick={() => { setConfirmEnd(false); endGame(); }} className="px-3 py-2 rounded font-bold text-sm" style={{ background: RED, color: PAPER, fontFamily: BODY_HI }}>Yes, end the game</button>
              </div>
            </div>
          </div>
        )}
        {confirmReset && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6" style={{ background: "rgba(16,19,20,0.75)" }} onClick={() => setConfirmReset(false)}>
            <div className="p-5 rounded max-w-md" style={{ background: PAPER, color: CHARCOAL }} onClick={(e) => e.stopPropagation()}>
              <div className="font-bold text-lg mb-2" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.04em" }}>RESET THE WHOLE GAME?</div>
              <div className="text-sm mb-4">Every draft, endorsement, filing, score, inject and message will be erased on every device, and the clock returns to the start. This cannot be undone. If you want to keep a record, export the session first.</div>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setConfirmReset(false)} className="px-3 py-2 rounded font-bold text-sm" style={{ background: PLATE, color: CHARCOAL, fontFamily: BODY_HI }}>Cancel</button>
                <button onClick={() => { setConfirmReset(false); resetAll(true); }} className="px-3 py-2 rounded font-bold text-sm" style={{ background: RED, color: PAPER, fontFamily: BODY_HI }}>Yes, reset everything</button>
              </div>
            </div>
          </div>
        )}
      </div>

          </div>
        </div>
      </div>

      {INTEGRITY.length > 0 && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer" style={{ color: INTEGRITY.some((f) => f.level === "hard") ? RED : "#a07800" }}>
            ◆ Scenario integrity: {INTEGRITY.filter((f) => f.level === "hard").length} hard, {INTEGRITY.filter((f) => f.level === "advisory").length} advisory — cartridge checks, for authoring; open to read
          </summary>
          <div className="mt-1 space-y-0.5 max-h-40 overflow-y-auto">
            {INTEGRITY.map((f, i) => (
              <div key={i}><b style={{ color: f.level === "hard" ? RED : "#a07800" }}>{f.level.toUpperCase()}</b> — {f.text}</div>
            ))}
          </div>
        </details>
      )}

      <div id="sec-standings" />
      {(() => {
        const adoptedP = flags.adoptedId ? props.find((p) => p.id === flags.adoptedId) : null;
        const leadP = leadingProposal(props, endo);
        const basis = adoptedP || (leadP && leadP.p);
        const collapsed = flags.collapsed || (!adoptedP && rem === 0 && clock.endsAt);
        const rows = TEAMS.map((t) => {
          const cred = pub.cred[t] ?? S.scoring.startCred;
          const deal = basis ? dealPct(t, basis.terms, !!adoptedP) : 0;
          const final = collapsed && !adoptedP
            ? Math.round(S.scoring.dealWeight * noDealPct(t) + S.scoring.credWeight * cred)
            : basis ? Math.round(S.scoring.dealWeight * deal + S.scoring.credWeight * cred) : 0;
          return { t, cred, deal, final };
        }).sort((a, b) => b.final - a.final || b.cred - a.cred);
        const credRank = [...rows].sort((a, b) => b.cred - a.cred);
        const status = adoptedP ? `ADOPTED — ${adoptedP.team} draft`
          : collapsed ? "COLLAPSED — NO AGREEMENT"
          : basis ? `IN PROGRESS — scored against the leading draft (${basis.team})`
          : "IN PROGRESS — no proposals tabled";
        return (
          <div className="mt-4 p-3 rounded" style={{ background: CHARCOAL, color: PAPER }}>
            <div className="flex justify-between items-baseline mb-2">
              <span className="font-bold tracking-widest text-sm" style={{ color: GOLD }}>◆ STANDINGS</span>
              <span className="text-xs" style={{ color: collapsed && !adoptedP ? "#ff8a70" : PAPER }}>{status}</span>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-xs tracking-widest pz-label mb-1" style={{ color: GOLD }}>FINAL SCORE ({DEAL_W_PCT}% deal + {CRED_W_PCT}% credibility)</div>
                {rows.map((r, i) => (
                  <div key={r.t} className="flex items-center gap-2 py-0.5 border-b" style={{ borderColor: "#3a4142" }}>
                    <span className="w-5 font-bold">{i + 1}</span>
                    <span>{FLAGS[r.t]}</span>
                    <span className="flex-1 text-sm">{r.t}{MEDIATORS.includes(r.t) && <span className="opacity-60 text-xs"> (med)</span>}</span>
                    <span className="text-xs opacity-60" style={{ fontFamily: MONO_FONT }}>deal {r.deal} · cred {r.cred}</span>
                    <span className="w-10 text-right font-bold text-lg" style={{ fontFamily: MONO_FONT, color: i === 0 ? GOLD : PAPER }}>{r.final}</span>
                  </div>
                ))}
              </div>
              <div>
                <div className="text-xs tracking-widest pz-label mb-1" style={{ color: GOLD }}>PUBLIC DIPLOMACY (credibility only)</div>
                {credRank.map((r, i) => (
                  <div key={r.t} className="flex items-center gap-2 py-0.5 border-b" style={{ borderColor: "#3a4142" }}>
                    <span className="w-5 font-bold">{i + 1}</span>
                    <span>{FLAGS[r.t]}</span>
                    <span className="flex-1 text-sm">{r.t}</span>
                    <span className="w-10 text-right font-bold text-lg" style={{ fontFamily: MONO_FONT, color: r.cred >= 50 ? GOLD : "#ff8a70" }}>{r.cred}</span>
                  </div>
                ))}
                <div className="text-xs opacity-60 mt-1">Filings: {TEAMS.map((t) => `${t} ${comms.filter((c) => c.team === t).length}`).join(" · ")}</div>
              </div>
            </div>
            {collapsed && !adoptedP && (
              <div className="text-xs mt-2 italic" style={{ color: "#ff8a70" }}>
                No deal: all final scores are zero. The credibility column still shows who won the public argument — use it in the debrief.
              </div>
            )}
          </div>
        );
      })()}

      {/* v1.5 — Play controls, full width: injects and messages are what the GM touches most */}
      <div className="grid md:grid-cols-2 gap-6 mt-5">
        <div id="pz-injects">
          <h3 className="font-bold tracking-wide mb-2" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>FILINGS <span className="font-normal text-xs opacity-60">(newest first{designer ? "; tap one for the scoring detail" : ""})</span></h3>
<div className="space-y-1 max-h-96 overflow-y-auto text-sm pr-1">
            {[...comms].reverse().map((c) => {
              const ex = c.scored && c.sx ? explainNet(c.sx, c.posture, pub.mood) : null;
              const isOpen = openSx === c.id;
              return (
                <div key={c.id} className="border-b py-1" style={{ borderColor: LIGHTGOLD }}>
                  <div onClick={() => designer && setOpenSx(isOpen ? null : c.id)} style={{ cursor: designer ? "pointer" : "default" }}>
                    <b>{FLAGS[c.team]} {c.team}</b> · W{c.window || "—"} · {c.posture} · re {c.subjectLabel}
                    {c.revisionOf && <b style={{ color: RED }}> (rev)</b>}{c.superseded && <span className="opacity-60"> (superseded)</span>}{c.scored ? <span style={{ fontFamily: MONO_FONT }}>{designer && c.sx ? <> — E{c.sx.e} L{c.sx.l} P{c.sx.p}</> : " —"}{designer && c.sx && c.sx.rel != null && ` R${c.sx.rel}`}{c.sx && c.sx.ad_hominem && (designer ? " ⚠AH" : " ⚠ personal attack")} → net {c.net > 0 ? "+" : ""}{c.net}{c.overridden && " (adjusted)"}</span> : " — scoring…"}
                    <div className="text-xs opacity-70">“{c.text}”</div>
                  </div>
                  {!designer && c.scored && !c.superseded && c.read && <div className="text-xs mt-0.5 opacity-80">{c.read}</div>}
                  {designer && isOpen && c.scored && ex && (
                    <div className="mt-1 p-2 rounded text-xs" style={{ background: LIGHTGOLD }}>
                      {ex.steps.map(([label, note, val], i) => (
                        <div key={i} className="flex justify-between border-b py-0.5" style={{ borderColor: "#e8d9a8" }}>
                          <span>{label}{note ? ` — ${note}` : ""}</span>
                          <b style={{ fontFamily: MONO_FONT }}>{val > 0 ? "+" : ""}{val}</b>
                        </div>
                      ))}
                      <div className="flex justify-between pt-1 font-bold">
                        <span>Credibility change applied</span>
                        <span style={{ fontFamily: MONO_FONT }}>{c.net > 0 ? "+" : ""}{c.net}</span>
                      </div>
                      <div className="flex gap-1 items-center mt-2">
                        <span className="opacity-70">Override net:</span>
                        <input value={override[c.id] ?? ""} onChange={(e) => setOverride((o) => ({ ...o, [c.id]: e.target.value }))}
                          placeholder="-10..10" className="w-20 px-1 py-0.5 rounded border" style={{ borderColor: CHARCOAL, background: "white" }} />
                        <button onClick={() => applyOverride(c)} disabled={!!busy}
                          className="px-2 py-0.5 rounded font-bold" style={{ background: CHARCOAL, color: GOLD }}>Apply</button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {comms.length === 0 && <div className="opacity-60 italic">No communiqués filed yet.</div>}
          </div>

          {schedItems.length > 0 && (
            <div className="mb-6" id="pz-schedule">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <h3 className="font-bold tracking-wide" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>SCHEDULE</h3>
                <button onClick={toggleSchedAuto} disabled={!!busy} className="px-2 py-1 rounded text-xs font-bold"
                  style={schedAuto ? { background: GREEN, color: "white" } : { background: PLATE, color: CHARCOAL, border: `1px solid ${GOLD}` }}>
                  {schedAuto ? "AUTO ON" : "AUTO OFF"}</button>
                <span className="text-xs opacity-70">
                  {!schedAuto ? "Fire each item by hand below."
                    : schedLive ? "Running from the clock. Keep this console open in one tab."
                    : "Starts when the clock is running."}
                </span>
              </div>
              <div className="space-y-1 max-h-80 overflow-y-auto pr-1">
                {schedItems.map((it) => {
                  const kind = scheduleKind(it);
                  const done = schedFired.includes(it.id);
                  const next = !done && schedNext && schedNext.id === it.id;
                  const j = kind === "inject" ? INJECT_LIB.find((x) => x.id === it.inject) : null;
                  const shifts = j && j.domesticShift ? Object.entries(j.domesticShift).map(([t, m]) => `${t} → ${m}`).join(", ") : "";
                  return (
                    <div key={it.id} className="p-2 rounded flex gap-2 items-start text-xs"
                      style={{ background: done ? "#ece7da" : next ? LIGHTGOLD : "white", border: `1px solid ${next ? GOLD : LIGHTGOLD}`, opacity: done ? 0.65 : 1 }}>
                      <span className="font-bold shrink-0" style={{ fontFamily: MONO_FONT, width: "3.2em" }}>{it.at}:00</span>
                      <span className="shrink-0 pz-label opacity-70" style={{ fontFamily: MONO_FONT, width: "5.5em" }}>{String(kind || "").toUpperCase()}</span>
                      <span className="flex-1" style={{ textAlign: "left" }}>
                        {schedText(it)}
                        {shifts && <span className="block" style={{ color: "#a07800" }}>Set home mood by hand: {shifts}</span>}
                      </span>
                      {done
                        ? <span className="shrink-0 font-bold opacity-70">DONE</span>
                        : <span className="shrink-0 flex gap-1">
                            <button onClick={() => runScheduled(it)} disabled={!!busy} className="px-2 py-0.5 rounded font-bold"
                              style={{ background: CHARCOAL, color: PAPER }}>{next ? "Fire now" : "Fire"}</button>
                            <button onClick={() => skipScheduled(it)} disabled={!!busy} className="px-2 py-0.5 rounded font-bold"
                              style={{ background: PLATE, color: CHARCOAL, border: `1px solid ${LIGHTGOLD}` }}>Skip</button>
                          </span>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <h3 id="sec-injects" className="font-bold tracking-wide mb-2" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>INJECT LIBRARY <span className="font-normal text-xs opacity-60">(some shift the mood automatically)</span></h3>
          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {INJECT_LIB.map((j) => (
              <div key={j.id} className="p-2 rounded flex gap-3 items-start" style={{ background: firedIds.has(j.id) ? LIGHTGOLD : "white", border: `1px solid ${LIGHTGOLD}` }}>
                <button onClick={() => fire(j)} aria-busy={busy === j.id ? "true" : "false"} disabled={!!busy || firedIds.has(j.id)}
                  className="px-2 py-1 rounded text-xs font-bold shrink-0"
                  style={firedIds.has(j.id) ? { background: "#d8d2c4", color: "#6b6b6b" } : { background: CHARCOAL, color: PAPER, fontFamily: BODY_HI }}>
                  {firedIds.has(j.id) ? "SENT" : "FIRE"}</button>
                <div>
                  <div className="text-xs tracking-widest pz-label opacity-60" style={{ fontFamily: MONO_FONT }}>
                    <span className="font-bold" style={{ color: CHARCOAL, opacity: 1 }}>{j.id}</span> · {j.tag}{j.mood && ` · MOOD → ${j.mood}`}{firedIds.has(j.id) && " · SENT"}
                  </div>
                  <div className="text-sm font-bold">{j.title}</div>
                  <div className="text-xs opacity-75">{j.body}</div>
                  {j.reaction && <div className="text-xs mt-0.5" style={{ color: "#a07800" }}>Reaction: {j.reaction}</div>}
                </div>
              </div>
            ))}
          </div>

          <h3 className="font-bold tracking-wide mt-5 mb-2">CUSTOM INJECT</h3>
          <input value={customTag} onChange={(e) => setCustomTag(e.target.value)} placeholder="Tag (e.g. FLASH)"
            className="w-full mb-2 px-2 py-1.5 rounded border text-sm" style={{ borderColor: GOLD, background: "white" }} />
          <input value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} placeholder="Headline"
            className="w-full mb-2 px-2 py-1.5 rounded border text-sm" style={{ borderColor: GOLD, background: "white" }} />
          <textarea value={customBody} onChange={(e) => setCustomBody(e.target.value)} placeholder="Dispatch text" rows={3}
            className="w-full mb-2 px-2 py-1.5 rounded border text-sm" style={{ borderColor: GOLD, background: "white" }} />
          <button onClick={fireCustom} disabled={!!busy || !customTitle.trim()}
            className="px-4 py-2 rounded font-bold text-sm" style={{ background: CHARCOAL, color: PAPER }}>Send to the wire</button>

        </div>
        <div>
          <h3 id="sec-cred" className="font-bold tracking-wide mb-2">CREDIBILITY</h3>
          <div className="space-y-1.5">{TEAMS.map((t) => <CredBar key={t} team={t} val={pub.cred[t] ?? S.scoring.startCred} />)}</div>

          {/* ---- Credibility override ---- */}
          <h3 className="font-bold tracking-wide mb-2" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>CREDIBILITY OVERRIDE <span className="font-normal text-xs opacity-60">(set an absolute value; logged)</span></h3>
          <div className="grid grid-cols-2 gap-1.5 mb-6">
            {TEAMS.map((t) => (
              <div key={t} className="flex items-center gap-2 text-sm">
                <span className="w-20 font-bold truncate">{t}</span>
                <input type="number" min="0" max="100" defaultValue={Math.round((pub.cred || {})[t] ?? S.scoring.startCred)}
                  key={`${t}-${Math.round((pub.cred || {})[t] ?? 0)}`}
                  onKeyDown={(e) => { if (e.key === "Enter") setCredAbs(t, e.currentTarget.value); }}
                  onBlur={(e) => { const v = Number(e.currentTarget.value); if (v !== Math.round((pub.cred || {})[t] ?? S.scoring.startCred)) setCredAbs(t, v); }}
                  className="w-16 px-2 py-1 rounded border text-sm" style={{ borderColor: LIGHTGOLD, fontFamily: MONO_FONT }} />
              </div>
            ))}
          </div>

          <h3 className="font-bold tracking-wide mb-2">PUBLIC MOOD <span className="font-normal text-xs opacity-60">(players see only the dispatch text, never the label)</span></h3>
          <div className="flex flex-wrap gap-2">
            {Object.keys(MOODS).map((m) => (
              <button key={m} onClick={() => setMood(m)} disabled={!!busy}
                className="px-3 py-2 rounded font-bold text-sm"
                style={pub.mood === m ? { background: CHARCOAL, color: GOLD } : { background: PLATE, color: CHARCOAL }}>
                {m}
              </button>
            ))}
          </div>
          <div className="text-xs italic mt-2 opacity-70">Current dispatch: {MOODS[pub.mood]?.dispatch}{HIDE_INTL_MOOD ? " (hidden from players — they infer it from the wire)" : ""}</div>
          {TEAMS.some((t) => domesticOf(t)) && (
            <>
              <h3 className="font-bold tracking-wide mt-6 mb-2">DOMESTIC AUDIENCES <span className="font-normal text-xs opacity-60">(each delegation sees only its own)</span></h3>
              <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
                {TEAMS.filter((t) => domesticOf(t)).map((t) => {
                  const d = domesticOf(t); const cur = (pub.domestic || {})[t] || "";
                  return (
                    <div key={t} className="p-2 rounded text-xs" style={{ background: PLATE }}>
                      <div className="font-bold mb-1">{FLAGS[t]} {t} — {d.label}</div>
                      <div className="flex flex-wrap gap-1 mb-1">
                        <button onClick={() => setDomestic(t, "")} disabled={!!busy} className="px-2 py-1 rounded font-bold"
                          style={!cur ? { background: CHARCOAL, color: GOLD } : { background: PLATE, color: CHARCOAL }}>baseline</button>
                        {Object.keys(d.moods || {}).map((k2) => (
                          <button key={k2} onClick={() => setDomestic(t, k2)} disabled={!!busy} className="px-2 py-1 rounded font-bold"
                            style={cur === k2 ? { background: CHARCOAL, color: GOLD } : { background: PLATE, color: CHARCOAL }}>{k2}</button>
                        ))}
                      </div>
                      <div className="italic opacity-70">{domesticMoodText(t, cur)}</div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

        </div>
      </div>
      <div className="grid md:grid-cols-2 gap-6 mt-2">
        <div id="pz-messages">
          <h3 className="font-bold tracking-wide mb-2">GAMEMASTER MESSAGES <span className="font-normal text-xs opacity-60">(private, per delegation)</span></h3>
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {TEAMS.map((t) => {
              const th = gmThreads[t] || [];
              const lastTeamMsg = [...th].reverse().find((m) => m.from === "team");
              const awaiting = lastTeamMsg && !th.some((m) => m.from === "gm" && m.ts > lastTeamMsg.ts);
              return (
                <div key={t} className="p-2 rounded" style={{ background: awaiting ? LIGHTGOLD : "white", border: `1px solid ${LIGHTGOLD}` }}>
                  <div className="text-sm font-bold">{FLAGS[t]} {t} {awaiting && <span style={{ color: RED }}>● awaiting reply</span>}</div>
                  {th.slice(-3).map((m) => (
                    <div key={m.id} className="text-xs py-0.5">
                      <b>{m.from === "gm" ? "You" : t}:</b> {m.text}
                    </div>
                  ))}
                  {th.length === 0 && <div className="text-xs italic opacity-60">No messages.</div>}
                  <div className="flex gap-1 mt-1">
                    <input value={gmReplies[t] || ""} onChange={(e) => setGmReplies((r) => ({ ...r, [t]: e.target.value.slice(0, 500) }))}
                      placeholder="Reply…" className="flex-1 px-2 py-1 rounded border text-xs" style={{ borderColor: GOLD, background: "white" }} />
                    <button onClick={() => replyGm(t)} disabled={!!busy || !(gmReplies[t] || "").trim()}
                      className="px-2 py-1 rounded text-xs font-bold" style={{ background: CHARCOAL, color: GOLD }}>Send</button>
                  </div>
                </div>
              );
            })}
          </div>

          <div id="pz-chat" className="mt-4 mb-6">
            <h3 className="font-bold tracking-wide mb-2">CHAT MONITOR <span className="font-normal text-xs opacity-60">(read-only; you can post in # table)</span></h3>
            <select value={chatSel} onChange={(e) => setChatSel(e.target.value)} className="w-full px-2 py-1.5 rounded border text-sm mb-2" style={{ borderColor: GOLD, background: "white" }}>
              {chatChans.map((c) => <option key={c.id} value={c.id}>{c.label} ({(chatLogs[c.key] || []).length})</option>)}
            </select>
            {(() => {
              const c = chatChans.find((x) => x.id === chatSel) || chatChans[0];
              const log = chatLogs[c.key] || [];
              return (
                <div className="space-y-1 max-h-64 overflow-y-auto p-2 rounded" style={{ background: "white", border: `1px solid ${LIGHTGOLD}` }}>
                  {log.length === 0 && <div className="text-xs italic opacity-60">No messages.</div>}
                  {log.map((m) => (
                    <div key={m.id} className="text-xs"><b>{m.from === "gm" ? "You (GM)" : `${FLAGS[m.from] || ""} ${m.from}`}</b> <span className="opacity-60">{new Date(m.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span> {m.text}</div>
                  ))}
                </div>
              );
            })()}
            <div className="flex gap-1 mt-2">
              <input value={chatPost} onChange={(e) => setChatPost(e.target.value.slice(0, CHAT_MAX_LEN))} onKeyDown={(e) => { if (e.key === "Enter") postTable(); }}
                placeholder="Post to # table as the Gamemaster…" className="flex-1 px-2 py-1 rounded border text-xs" style={{ borderColor: GOLD, background: "white" }} />
              <button onClick={postTable} disabled={!!busy || !chatPost.trim()} className="px-2 py-1 rounded text-xs font-bold" style={{ background: CHARCOAL, color: GOLD }}>Post</button>
            </div>
          </div>

          <h3 className="font-bold tracking-wide mb-2">GAMEMASTER ANNOUNCEMENT <span className="font-normal text-xs opacity-60">(pinned on every screen; not an inject)</span></h3>
          <textarea value={annText} onChange={(e) => setAnnText(e.target.value.slice(0, 300))} rows={2}
            placeholder="e.g. Breakout rooms close in 5 minutes — return to the main hall."
            className="w-full mb-2 px-2 py-1.5 rounded border text-sm" style={{ borderColor: GOLD, background: "white" }} />
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={postAnnouncement} disabled={!!busy || !annText.trim()} aria-busy={busy === "announce" ? "true" : "false"}
              className="px-4 py-2 rounded font-bold text-sm" style={{ background: CHARCOAL, color: PAPER, fontFamily: BODY_HI }}>Post announcement</button>
            <span className="text-xs opacity-70">for</span>
            {[5, 10, 20, 0].map((m) => (
              <button key={m} onClick={() => setAnnMin(m)} className="px-2 py-1 rounded text-xs font-bold"
                style={annMin === m ? { background: CHARCOAL, color: GOLD } : { background: PLATE, color: CHARCOAL }}>{m === 0 ? "until cleared" : `${m} min`}</button>
            ))}
            <button onClick={clearAnnouncement} disabled={!!busy || !liveAnnouncement(ann, now)} aria-busy={busy === "clearAnnounce" ? "true" : "false"}
              className="px-3 py-2 rounded font-bold text-sm" style={{ background: PLATE, color: RED, fontFamily: BODY_HI }}>Clear now</button>
          </div>
          {liveAnnouncement(ann, now)
            ? <div className="text-xs italic mt-1 opacity-70">Pinned now: "{liveAnnouncement(ann, now).text}"{liveAnnouncement(ann, now).ttlMs != null ? ` — clears in ${fmt(Math.max(0, liveAnnouncement(ann, now).ts + liveAnnouncement(ann, now).ttlMs - now))}` : " — until cleared"}</div>
            : <div className="text-xs italic mt-1 opacity-70">Nothing pinned.</div>}

        </div>
        <div>
          <h3 id="sec-seats" className="font-bold tracking-wide mb-2" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>SEAT CONTROL <span className="font-normal text-xs opacity-60">(per session — AI seats play by their real matrix and act only while this console is open)</span></h3>
          <div className="grid grid-cols-2 gap-1.5 mb-6">
            {TEAMS.map((t) => (
              <SeatToggle key={t} team={t} value={seatLocal[t] ?? aiCtl[t]} onToggle={() => toggleSeat(t)} />
            ))}
          </div>

          {/* ---- AI capabilities (only shown for seats set to AI) ---- */}
          {TEAMS.some((t) => (seatLocal[t] ?? aiCtl[t]) === "ai") && (
            <div className="mb-6">
              <h3 className="font-bold tracking-wide mb-2" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>AI SEAT CAPABILITIES <span className="font-normal text-xs opacity-60">(restrict what an AI seat may do)</span></h3>
              {TEAMS.filter((t) => (seatLocal[t] ?? aiCtl[t]) === "ai").map((t) => {
                const caps = aiCapsFor(t, (aiCtl || {}).__caps);
                return (
                  <div key={t} className="flex flex-wrap items-center gap-2 mb-1.5 text-sm">
                    <span className="w-24 font-bold">{t}</span>
                    {["table", "amend", "endorse", "speak"].map((c) => (
                      <button key={c} onClick={() => toggleCap(t, c)} disabled={!!busy}
                        className="px-2 py-1 rounded text-xs font-bold"
                        style={caps[c] ? { background: CHARCOAL, color: GOLD } : { background: "white", border: `1px solid ${CHARCOAL}`, color: CHARCOAL, opacity: 0.6 }}>
                        {c}{caps[c] ? " ✓" : " ✗"}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          )}

          {/* ---- Endorsement override ---- */}
          {props.filter((p) => p.active).length > 0 && (
            <div className="mb-6">
              <h3 className="font-bold tracking-wide mb-2" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>ENDORSEMENT OVERRIDE <span className="font-normal text-xs opacity-60">(force or remove any endorsement; logged. A draft adopts when every other delegation has endorsed it; the author's endorsement is implied)</span></h3>
              {orderDrafts(props.filter((p) => p.active), endo).map((p) => (
                <div key={p.id} className="mb-2 text-xs">
                  <div className="font-bold mb-1">Draft by {p.team} <span className="opacity-60" style={{ fontFamily: MONO_FONT }}>{p.id}</span>
                    {(() => { const lv = props.filter((x) => x.active); const newest = lv.length ? lv.reduce((m, x) => (x.ts > m.ts ? x : m)).id : null; const bd = draftBadge(p, endo, newest);
                      return <span className="ml-2 pz-label" style={{ letterSpacing: "0.12em", color: bd.color }}>{bd.text}</span>; })()}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {TEAMS.filter((t) => t !== p.team).map((t) => {
                      const on = typeof ((endo[p.id] || {})[t]) === "number";
                      return (
                        <button key={t} onClick={() => gmEndorse(t, p.id, !on)} disabled={!!busy}
                          className="px-2 py-1 rounded font-bold"
                          style={on ? { background: GREEN, color: "white" } : { background: "white", border: `1px solid ${CHARCOAL}`, color: CHARCOAL }}>
                          {t}{on ? " ✓" : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ---- Act as delegation (failsafe) ---- */}
          <h3 className="font-bold tracking-wide mb-2" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>ACT AS DELEGATION <span className="font-normal text-xs opacity-60">(failsafe — every action is logged as GM-substituted)</span></h3>
          <div className="p-3 rounded mb-6" style={{ background: "white", border: `1px solid ${LIGHTGOLD}` }}>
            <div className="flex flex-wrap gap-1 mb-3">
              {TEAMS.map((t) => (
                <button key={t} onClick={() => { setSubTeam(t); const mine = props.find((p) => p.team === t && p.active); setSubDraft(mine ? mine.terms : {}); }}
                  className="px-2 py-1 rounded text-xs font-bold"
                  style={subTeam === t ? { background: CHARCOAL, color: GOLD } : { background: PAPER, border: `1px solid ${LIGHTGOLD}`, color: CHARCOAL }}>{t}</button>
              ))}
            </div>
            <div className="text-xs font-bold tracking-wide opacity-70 mb-1">TABLE / AMEND A DRAFT FOR {subTeam}</div>
            <TermForm terms={subDraft} setTerms={setSubDraft} />
            <button onClick={subTable} disabled={!!busy || !complete(subDraft) || !!flags.adoptedId}
              className="px-3 py-2 rounded font-bold text-sm mb-4" style={{ background: CHARCOAL, color: GOLD }}>
              {props.some((p) => p.team === subTeam && p.active) ? `Amend ${subTeam}'s draft` : `Table for ${subTeam}`}
            </button>
            <div className="text-xs font-bold tracking-wide opacity-70 mb-1">FILE A COMMUNIQUÉ FOR {subTeam}</div>
            <div className="flex flex-wrap gap-1 mb-1">
              {POSTURES.map((p) => (
                <button key={p} onClick={() => setSubPosture(p)} className="px-2 py-1 rounded text-xs font-bold"
                  style={subPosture === p ? { background: CHARCOAL, color: GOLD } : { background: PAPER, border: `1px solid ${LIGHTGOLD}`, color: CHARCOAL }}>{p}</button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1 mb-2">
              {["SITUATION", ...TEAMS.filter((t) => t !== subTeam)].map((sj) => (
                <button key={sj} onClick={() => setSubSubject(sj)} className="px-2 py-1 rounded text-xs"
                  style={subSubject === sj ? { background: CHARCOAL, color: GOLD } : { background: PAPER, border: `1px solid ${LIGHTGOLD}`, color: CHARCOAL }}>{sj}</button>
              ))}
            </div>
            <textarea value={subText} onChange={(e) => setSubText(e.target.value.slice(0, 400))} rows={3}
              placeholder="Statement text (20–400 characters)"
              className="w-full p-2 rounded border text-sm mb-2" style={{ borderColor: LIGHTGOLD }} />
            <button onClick={subFile} disabled={!!busy || !pub.window.open || subText.trim().length < 20}
              className="px-3 py-2 rounded font-bold text-sm" style={{ background: CHARCOAL, color: GOLD }}>
              {pub.window.open ? `File for ${subTeam}` : "No window open"}
            </button>
          </div>


        </div>
      </div>
      {designer && <details id="sec-calibration" className="mt-6">
        <summary className="cursor-pointer font-bold tracking-wide" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>CALIBRATION LAB & TEST BENCH <span className="font-normal text-xs opacity-60">(authoring tools; not used during play)</span></summary>
        <div className="mt-2">
          <h3 className="font-bold tracking-wide mt-6 mb-2">CALIBRATION LAB <span className="font-normal text-xs opacity-60">(tap a filing to see the full scoring math)</span></h3>
          <div className="text-xs mb-2 opacity-70">Current mood <b>{pub.mood}</b> — weights E×{MOODS[pub.mood]?.we} L×{MOODS[pub.mood]?.wl} P×{MOODS[pub.mood]?.wp}
            {MOODS[pub.mood]?.favored.length ? ` \u00b7 favors ${MOODS[pub.mood].favored.join(", ")}` : ""}
            {MOODS[pub.mood]?.penalized.length ? ` \u00b7 penalizes ${MOODS[pub.mood].penalized.join(", ")}` : ""}</div>
          
          <h3 className="font-bold tracking-wide mt-6 mb-2">TEST BENCH <span className="font-normal text-xs opacity-60">(scores a sample — affects nothing)</span></h3>
          <textarea value={benchText} onChange={(e) => setBenchText(e.target.value.slice(0, 400))} rows={3}
            placeholder="Paste or write a sample statement…"
            className="w-full mb-1 px-2 py-1.5 rounded border text-sm" style={{ borderColor: GOLD, background: "white" }} />
          <div className="flex flex-wrap gap-1 mb-2">
            {POSTURES.map((p) => (
              <button key={p} onClick={() => setBenchPosture(p)}
                className="px-2 py-1 rounded text-xs font-bold"
                style={benchPosture === p ? { background: CHARCOAL, color: GOLD } : { background: PLATE, color: CHARCOAL }}>{p}</button>
            ))}
          </div>
          <button onClick={runBench} disabled={!!busy || benchText.trim().length < 10}
            className="px-4 py-2 rounded font-bold text-sm" style={{ background: CHARCOAL, color: PAPER, fontFamily: BODY_HI }}>Score sample</button>
          {benchResult && (
            <div className="mt-2 p-2 rounded text-xs" style={{ background: LIGHTGOLD }}>
              {benchResult.pending && "Scoring…"}
              {benchResult.error && <span style={{ color: RED }}>Error: {benchResult.error}</span>}
              {benchResult.sx && (<>
                <div className="font-bold mb-1" style={{ fontFamily: MONO_FONT }}>
                  E{benchResult.sx.e} L{benchResult.sx.l} P{benchResult.sx.p}{benchResult.sx.ad_hominem && " ⚠AH"} → net {benchResult.net > 0 ? "+" : ""}{benchResult.net}
                </div>
                {benchResult.steps.map(([label, note, val], i) => (
                  <div key={i} className="flex justify-between"><span>{label}{note ? ` — ${note}` : ""}</span><b>{val > 0 ? "+" : ""}{val}</b></div>
                ))}
              </>)}
            </div>
          )}

          <h3 className="font-bold tracking-wide mt-6 mb-2">CALIBRATION EXAMPLES <span className="font-normal text-xs opacity-60">({exemplars.length}/8 — sent with every future scoring call)</span></h3>
          <div className="text-xs opacity-70 mb-2">Grade a statement yourself; the scorer is instructed to match your standard. Persists across games.</div>
          <textarea value={exForm.text} onChange={(e) => setExForm({ ...exForm, text: e.target.value.slice(0, 400) })} rows={2}
            placeholder="Statement text…" className="w-full mb-1 px-2 py-1.5 rounded border text-sm" style={{ borderColor: GOLD, background: "white" }} />
          <div className="flex gap-2 items-center mb-1 text-xs">
            {["e", "l", "p"].map((k) => (
              <label key={k} className="flex items-center gap-1">
                <b>{k.toUpperCase()}</b>
                <select value={exForm[k]} onChange={(e) => setExForm({ ...exForm, [k]: e.target.value })}
                  className="px-1 py-0.5 rounded border" style={{ borderColor: GOLD, background: "white" }}>
                  {[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            ))}
            <label className="flex items-center gap-1"><input type="checkbox" checked={exForm.ad}
              onChange={(e) => setExForm({ ...exForm, ad: e.target.checked })} /> ad hominem</label>
          </div>
          <input value={exForm.note} onChange={(e) => setExForm({ ...exForm, note: e.target.value.slice(0, 200) })}
            placeholder="Why you graded it this way (optional but helps)"
            className="w-full mb-2 px-2 py-1.5 rounded border text-sm" style={{ borderColor: GOLD, background: "white" }} />
          <button onClick={addExemplar} disabled={!!busy || exForm.text.trim().length < 10}
            className="px-4 py-2 rounded font-bold text-sm" style={{ background: CHARCOAL, color: GOLD }}>Add calibration example</button>
          <div className="mt-2 space-y-1 max-h-40 overflow-y-auto">
            {exemplars.map((x) => (
              <div key={x.id} className="text-xs p-1.5 rounded flex justify-between gap-2" style={{ background: "white", border: `1px solid ${LIGHTGOLD}` }}>
                <span><b style={{ fontFamily: MONO_FONT }}>E{x.e} L{x.l} P{x.p}{x.ad ? " ⚠" : ""}</b> “{x.text.slice(0, 70)}{x.text.length > 70 ? "…" : ""}”</span>
                <button onClick={() => dropExemplar(x.id)} className="font-bold shrink-0" style={{ color: RED }}>remove</button>
              </div>
            ))}
          </div>
        </div>
      </details>}
      </div>
      </div>
    </div>
  );
}

/* ================= TEAM ================= */
function TermForm({ terms, setTerms }) {
  const Seg = ({ label, opts, val, onPick }) => (
    <div className="mb-3">
      <div className="text-xs font-bold tracking-wide mb-1 opacity-70">{label}</div>
      <div className="flex flex-wrap gap-1">
        {opts.map((o, i) => (
          <button key={o} onClick={() => onPick(i)}
            className="px-2.5 py-1.5 rounded text-sm font-bold"
            style={val === i ? { background: CHARCOAL, color: GOLD } : { background: PLATE, color: CHARCOAL }}>{o}</button>
        ))}
      </div>
    </div>
  );
  return (
    <div>
      {ISSUES.map((iss) => (
        <Seg key={iss.id} label={iss.label} opts={iss.options} val={terms[iss.id]}
          onPick={(i) => setTerms({ ...terms, [iss.id]: i })} />
      ))}
    </div>
  );
}

/* Slack-style chat: channel list on the left (a chip row on phones), thread + composer on the right. */
function ChatPanel({ chans, chat, active, setChanId, unreadOf, me, text, setText, send, busy, err, canAct }) {
  const msgs = chat[active.key] || [];
  const endRef = React.useRef(null);
  const newest = msgs.length ? msgs[msgs.length - 1].id : "";
  useEffect(() => { endRef.current && endRef.current.scrollIntoView({ block: "nearest" }); }, [newest, active.id]);
  const who = (m) => (m.from === "gm" ? "Gamemaster" : m.from === "team" || m.from === me ? "You" : `${FLAGS[m.from] || ""} ${m.from}`.trim());
  const mine = (m) => m.from === "team" || m.from === me;
  const hhmm = (ts) => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const blurb = active.kind === "channel" ? "Everyone at the table and the Gamemaster can read this channel."
    : active.kind === "gm" ? "A private line to the Gamemaster for rules questions and in-game requests. No delegation can see it."
    : `Private between you and ${active.label}. The Gamemaster can monitor it.`;
  const title = active.kind === "channel" ? "# table" : active.kind === "gm" ? "Gamemaster" : `${FLAGS[active.with] || ""} ${active.with}`.trim();
  const canSend = canAct && text.trim().length > 0 && !busy;
  return (
    <div className="md:flex md:gap-4 md:items-stretch">
      <div className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible mb-3 md:mb-0 md:shrink-0 pz-chat-list">
        {chans.map((c) => {
          const n = unreadOf(c);
          const on = c.id === active.id;
          return (
            <button key={c.id} onClick={() => setChanId(c.id)} aria-current={on ? "true" : undefined}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded text-sm whitespace-nowrap"
              style={{ background: on ? CHARCOAL : "white", color: on ? GOLD : CHARCOAL, fontWeight: n ? 700 : 500, textAlign: "left", boxShadow: "none", border: `1px solid ${on ? CHARCOAL : LIGHTGOLD}` }}>
              <span>{c.kind === "channel" ? "# table" : c.kind === "gm" ? "◆ Gamemaster" : `${FLAGS[c.with] || ""} ${c.label}`}</span>
              {n ? <span className="px-1.5 rounded-full text-xs font-bold" style={{ background: RED, color: PAPER }}>{n}</span> : null}
            </button>
          );
        })}
      </div>
      <div className="flex-1 flex flex-col" style={{ minWidth: 0 }}>
        <div className="font-bold">{title}</div>
        <div className="text-xs opacity-70 mb-2">{blurb}</div>
        <div className="rounded p-2 space-y-2 overflow-y-auto" style={{ background: "white", border: `1px solid ${LIGHTGOLD}`, height: "min(55vh, 32rem)" }}>
          {msgs.length === 0 && <div className="opacity-60 italic text-sm p-2">No messages yet. Say something.</div>}
          {msgs.map((m) => (
            <div key={m.id} className={`flex ${mine(m) ? "justify-end" : ""}`}>
              <div className="px-3 py-1.5 rounded text-sm" style={{ maxWidth: "80%", background: m.from === "gm" ? "#101314" : mine(m) ? LIGHTGOLD : PLATE, color: m.from === "gm" ? PAPER : CHARCOAL }}>
                <div className="text-xs font-bold mb-0.5" style={{ color: m.from === "gm" ? GOLD : CHARCOAL, opacity: 0.8 }}>
                  {who(m)} <span className="font-normal opacity-70">· {hhmm(m.ts)}</span>
                </div>
                <div className="pz-wrap" style={{ whiteSpace: "pre-wrap" }}>{m.text}</div>
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>
        {err && <div className="text-xs font-bold mt-2" style={{ color: RED }}>{err}</div>}
        <div className="flex gap-2 mt-2 items-end">
          <textarea value={text} rows={2} disabled={!canAct}
            onChange={(e) => setText(e.target.value.slice(0, CHAT_MAX_LEN))}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (canSend) send(); } }}
            placeholder={canAct ? `Message ${active.kind === "channel" ? "#table" : title}…  (Enter to send, Shift+Enter for a new line)` : "View only"}
            className="flex-1 px-2 py-2 rounded border text-sm" style={{ borderColor: GOLD, background: "white" }} />
          <button onClick={send} disabled={!canSend} className="px-4 py-2.5 rounded font-bold"
            style={{ background: canSend ? CHARCOAL : "#bbb", color: GOLD }}>Send</button>
        </div>
      </div>
    </div>
  );
}

function TeamView({ team, sh, observer }) {
  const canAct = !observer;
  const { clock, props, endo, flags, pub, comms, injects, pull } = sh;
  const [tab, setTab] = useState("table");
  const [draft, setDraft] = useState(EMPTY_TERMS);
  const [calc, setCalc] = useState(EMPTY_TERMS);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [now, setNow] = useState(Date.now());
  const [posture, setPosture] = useState(null);
  const [seenWireTs, setSeenWireTs] = useState(() => Date.now());
  const [ackTs, setAckTs] = useState(() => Date.now());
  const [toasts, pushToast] = useToasts();
  const [chat, setChat] = useState({});
  const [chanId, setChanId] = useState("table");
  const [chatText, setChatText] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatErr, setChatErr] = useState("");
  const readKey = `${P}-chatread-${team}`;
  const [lastRead, setLastRead] = useState(() => { try { return JSON.parse(localStorage.getItem(readKey) || "{}"); } catch { return {}; } });
  const [subject, setSubject] = useState(null);
  const [commText, setCommText] = useState("");

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const rem = remainingOf(clock, now);
  const liveRaw = props.filter((p) => p.active);
  const newestDraftId = liveRaw.length ? liveRaw.reduce((m, p) => (p.ts > m.ts ? p : m)).id : null;
  const live = orderDrafts(liveRaw, endo);
  const mine = live.find((p) => p.team === team);
  const adopted = !!flags.adoptedId;
  const isMed = MEDIATORS.includes(team);
  const winOpen = pub.window.open && pub.window.endsAt > now;
  const winN = pub.window.n;
  const filedThisWindow = comms.some((c) => c.team === team && c.window === winN);
  /* v1.5 — revision eligibility: my latest scored, unsuperseded, non-revision filing, within the window */
  const [revising, setRevising] = useState(null);
  /* The countdown starts when this device first displays the press read, so
     grading latency and clock differences between devices never eat the window. */
  const seenRef = React.useRef({});
  const revisable = REVISION ? [...comms].reverse().find((c) => {
    if (!(c.team === team && c.scored && !c.superseded && !c.revisionOf && !comms.some((r) => r.revisionOf === c.id))) return false;
    if (!seenRef.current[c.id]) seenRef.current[c.id] = now;
    if (revising === c.id) return true;                       // already revising: no countdown, only the window
    return (now - seenRef.current[c.id]) < REVISION.seconds * 1000;
  }) : null;
  const revisionLeft = revisable && revising !== revisable.id ? Math.max(0, Math.ceil((seenRef.current[revisable.id] + REVISION.seconds * 1000 - now) / 1000)) : 0;
  /* Typing time is bounded by the press window, not the decision countdown. */
  useEffect(() => { if (revising && (!revisable || !winOpen)) { setRevising(null); } }, [revising, revisable, winOpen]);
  const myCred = pub.cred[team] ?? S.scoring.startCred;
  const seenInj = new Set();
  const dedupedInj = injects.filter((j) => {
    const base = String(j.id).split("-")[0];
    if (seenInj.has(base)) return false;
    seenInj.add(base); return true;
  });
  const wireItems = [...dedupedInj.map((j) => ({ ...j, kind: "inject" })),
    ...comms.filter((c) => c.scored && c.team !== team).map((c) => ({ ...c, kind: "comm" }))].sort((a, b) => b.ts - a.ts);
  const unseenCount = wireItems.filter((w) => w.ts > seenWireTs).length;
  const unackedInjects = S.mechanics.injectAckRequired
    ? dedupedInj.filter((j) => j.ts > ackTs && !j.floor).sort((a, b) => b.ts - a.ts)
    : [];
  const seatIsAi = (sh.aiCtl || {})[team] === "ai";
  const { ann } = sh;

  /* Chat: every channel lives in the one shared doc, so reading them all is a single (cached) request. */
  const chans = channelsFor(P, team, TEAMS, (t) => (sh.aiCtl || {})[t] !== "ai");
  const chanSig = chans.map((c) => c.key).join("|");
  const activeChan = chans.find((c) => c.id === chanId) || chans[0];
  useEffect(() => {
    let alive = true;
    const keys = chanSig.split("|");
    const poll = async () => {
      const entries = await Promise.all(keys.map(async (k) => [k, await sGet(k, [])]));
      if (alive) setChat(Object.fromEntries(entries));
    };
    poll();
    const t = setInterval(poll, tab === "chat" ? 3000 : 5000);
    return () => { alive = false; clearInterval(t); };
  }, [chanSig, tab]);
  /* Per-channel "read up to" = timestamp of the newest message seen (the sender's clock, so device clock skew can't hide messages). Kept in this browser only. */
  useEffect(() => { try { localStorage.setItem(readKey, JSON.stringify(lastRead)); } catch { /* per-browser convenience */ } }, [lastRead, readKey]);
  const newestOf = (c) => (chat[c.key] || []).reduce((m, x) => Math.max(m, x.ts), 0);
  useEffect(() => {
    if (!Object.keys(chat).length) return;
    setLastRead((lr) => {
      const next = { ...lr };
      let changed = false;
      for (const c of chans) {
        const seen = tab === "chat" && c.id === activeChan.id;
        if (next[c.id] === undefined || (seen && next[c.id] < newestOf(c))) { next[c.id] = newestOf(c); changed = true; }
      }
      return changed ? next : lr;
    });
  }, [chat, tab, chanId]); // eslint-disable-line react-hooks/exhaustive-deps
  const unreadOf = (c) => (lastRead[c.id] === undefined || (tab === "chat" && c.id === activeChan.id) ? 0 : unreadCount(chat[c.key] || [], lastRead[c.id], team));
  const chatUnread = chans.reduce((n, c) => n + unreadOf(c), 0);

  /* Event notifications (chime + toast) */
  const lastInjectTs = injects.length ? Math.max(...injects.map((j) => j.ts)) : 0;
  const prevInjectTs = React.useRef(lastInjectTs);
  useEffect(() => {
    if (lastInjectTs > prevInjectTs.current) { SOUNDS.inject(); pushToast("◆ NEWS ON THE WIRE", GOLD); }
    prevInjectTs.current = lastInjectTs;
  }, [lastInjectTs, pushToast]);

  const otherComms = comms.filter((c) => c.scored && c.team !== team);
  /* Proposal alerts: any change to the set of live drafts (tabled, amended, withdrawn) by another team. */
  const propSig = props.filter((p) => p.active && p.team !== team).map((p) => `${p.id}:${p.ts || 0}`).join("|");
  const prevPropSig = React.useRef(propSig);
  useEffect(() => {
    if (prevPropSig.current !== propSig && prevPropSig.current !== "") {
      const before = new Set(prevPropSig.current.split("|").filter(Boolean).map((s) => s.split(":")[0]));
      const after = props.filter((p) => p.active && p.team !== team);
      const added = after.find((p) => !before.has(p.id));
      SOUNDS.inject();
      pushToast(added ? `◆ ${added.team.toUpperCase()} TABLED A DRAFT` : "◆ A DRAFT ON THE TABLE CHANGED", GOLD);
    }
    prevPropSig.current = propSig;
  }, [propSig, pushToast, props, team]);

  const lastCommTs = otherComms.length ? Math.max(...otherComms.map((c) => c.ts)) : 0;
  const prevCommTs = React.useRef(lastCommTs);
  useEffect(() => {
    if (lastCommTs > prevCommTs.current) {
      const c = otherComms.find((x) => x.ts === lastCommTs);
      SOUNDS.comm(); pushToast(`◆ ${c ? c.team.toUpperCase() : "A DELEGATION"} ISSUES A COMMUNIQUÉ`, LIGHTGOLD);
    }
    prevCommTs.current = lastCommTs;
  }, [lastCommTs, pushToast, otherComms]);

  const winState = `${pub.window.n}-${pub.window.open ? "o" : "c"}`;
  const prevWin = React.useRef(winState);
  useEffect(() => {
    const [pn, ps] = prevWin.current.split("-");
    const [cn, cs] = winState.split("-");
    if (prevWin.current !== winState) {
      if (cs === "o") { SOUNDS.windowOpen(); pushToast(`◆ PRESS WINDOW ${cn} IS OPEN — FILE YOUR COMMUNIQUÉ`, GOLD); }
      else if (ps === "o" && cs === "c") { SOUNDS.windowClose(); pushToast(`◆ PRESS WINDOW ${pn} HAS CLOSED`, RED); }
    }
    prevWin.current = winState;
  }, [winState, pushToast]);

  const lastAnnTs = ann.length ? Math.max(0, ...ann.filter((a) => !a.gm && !a.clear).map((a) => a.ts)) : 0;
  const prevAnnTs = React.useRef(lastAnnTs);
  useEffect(() => {
    if (lastAnnTs > prevAnnTs.current) { SOUNDS.announce(); pushToast("◆ GAMEMASTER ANNOUNCEMENT — SEE TOP OF SCREEN", GOLD); }
    prevAnnTs.current = lastAnnTs;
  }, [lastAnnTs, pushToast]);

  /* Chat: chime + toast when another delegation or the GM writes in a channel I'm not looking at. */
  const prevChat = React.useRef(null);
  useEffect(() => {
    if (!Object.keys(chat).length) return;
    const cur = {};
    for (const c of chans) cur[c.id] = latestOther(chat[c.key] || [], team);
    const prev = prevChat.current;
    if (prev) {
      for (const c of chans) {
        if (cur[c.id] > (prev[c.id] ?? cur[c.id]) && !(tab === "chat" && activeChan.id === c.id)) {
          SOUNDS.gm();
          pushToast(c.kind === "gm" ? "◆ THE GAMEMASTER HAS REPLIED" : c.kind === "channel" ? "◆ NEW MESSAGE IN #TABLE" : `◆ ${c.label.toUpperCase()} SENT YOU A MESSAGE`, LIGHTGOLD);
        }
      }
    }
    prevChat.current = cur;
  }, [chat]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Pending-reconfirmation notification: a draft I endorsed was amended */
  const myPendingIds = live.filter((p) => pendingList(endo, p.id).includes(team)).map((p) => p.id).join(",");
  const prevPending = React.useRef(myPendingIds);
  useEffect(() => {
    if (myPendingIds && myPendingIds !== prevPending.current) {
      pushToast("◆ A DRAFT YOU ENDORSED WAS AMENDED — REAFFIRM OR WITHDRAW", LIGHTGOLD);
    }
    prevPending.current = myPendingIds;
  }, [myPendingIds, pushToast]);

  const act = async (fn, okMsg) => {
    setBusy(true); setMsg("");
    try { await fn(); await pull(); if (okMsg) setMsg(okMsg); }
    catch (e) { setMsg(e && e.friendly ? e.friendly : "Something went wrong — try again."); }
    setBusy(false);
  };

  const submit = () => {
    const reconfirm = S.mechanics.amendmentPolicy === "reconfirm";
    return act(async () => {
      const r = await opSubmitDraft(team, draft);
      if (!r.ok && r.reason === "table-full") {
        throw Object.assign(new Error("full"), { friendly: `The table is full (${MAX_LIVE_DRAFTS} drafts max). Endorse a draft, or persuade its author to amend.` });
      }
    }, mine
      ? (reconfirm ? "Draft amended — endorsers have been asked to reaffirm." : "Draft amended — previous endorsements cleared.")
      : "Proposal tabled.");
  };

  const endorse = (pid, on) => act(async () => {
    await opEndorse(team, pid, on);
  }, on ? "Endorsement recorded." : "Endorsement withdrawn.");

  const subjectLabelOf = (s, ps) => {
    if (!s) return "";
    if (s.type === "general") return "the situation";
    if (s.type === "team") return `the ${s.team} delegation`;
    const p = ps.find((x) => x.id === s.id);
    return `${s.stance === "for" ? "IN SUPPORT OF" : "AGAINST"} the ${p ? p.team : "?"} draft`;
  };

  const fileCommunique = () => act(async () => {
    const label = subjectLabelOf(subject, props);
    const payload = { posture, subject, subjectLabel: label, text: commText.trim(), moodKey: pub.mood, revisionOf: revising || undefined };
    setCommText(""); setPosture(null); setSubject(null); setRevising(null);
    await opFileCommunique(team, payload);
  }, revising ? "Revised statement filed. The press pool is re-reading…" : "Communiqué filed. The press pool is reading…");
  const sendChat = async () => {
    const text = chatText.trim();
    if (!text || chatBusy || !canAct) return;
    const c = activeChan;
    /* The legacy GM thread marks a delegation's own messages from:"team". */
    const m = newMsg(c.kind === "gm" ? "team" : team, text);
    setChatBusy(true); setChatErr("");
    setChat((p) => ({ ...p, [c.key]: appendMsg(p[c.key] || [], m) }));
    setChatText("");
    try {
      const r = await sUpdate(c.key, [], (l) => appendMsg(l, m), (l) => l.some((x) => x.id === m.id));
      if (!r) throw new Error("not-delivered");
      setChat((p) => ({ ...p, [c.key]: r }));
    } catch { setChatErr("That message may not have been delivered. Check it appears below, or send it again."); }
    setChatBusy(false);
  };

  const calcScore = complete(calc) ? scoreTerms(team, calc) : null;
  const myComms = comms.filter((c) => c.team === team);
  const commReady = posture && subject && commText.trim().length >= 20;
  const [commHint, setCommHint] = useState("");
  const commMissing = [
    !posture && "choose a posture",
    !subject && "choose a subject",
    commText.trim().length < 20 && `write at least 20 characters (${commText.trim().length}/20)`,
  ].filter(Boolean);

  return (
    <div className="min-h-screen pb-10" style={{ background: PAPER, color: CHARCOAL, fontFamily: BODY_HI, textAlign: "left" }}>
      <div className="flex justify-between items-center px-4 py-3" style={{ background: CHARCOAL, color: PAPER }}>
        <div>
          <div className="font-bold text-lg">{FLAGS[team]} {team} Delegation</div>
          <div className="text-xs" style={{ color: GOLD }}>
            {observer ? "OBSERVER — VIEW ONLY · your delegate acts for the team" : (isMed ? "MEDIATOR — you score on closure too" : "PRINCIPAL PARTY")} · CONFIDENTIAL
          </div>
        </div>
        <div className="text-right">
          <div className="text-2xl font-bold tabular-nums" style={{ color: rem < 600000 ? "#ff8a70" : GOLD }}>{fmt(rem)}</div>
          <div className="text-xs opacity-80">Credibility: <b style={{ color: myCred >= 50 ? GOLD : "#ff8a70" }}>{myCred}</b></div>
          <div className="flex items-center justify-end gap-3"><TextSize dark /><SyncDot sync={sh.sync} dark /></div>
        </div>
      </div>
      <GoldRule />
      <ToastStack toasts={toasts} />

      {/* v1.5 — Session paused: holding screen locks the console */}
      {flags.paused && !observer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6" style={{ background: "rgba(16,19,20,0.96)" }}>
          <div className="text-center max-w-md">
            <div className="text-xs tracking-widest pz-label mb-3" style={{ color: GOLD }}>{S.meta.gateTagline}</div>
            <div className="text-2xl font-bold mb-3" style={{ color: PAPER }}>The session is paused.</div>
            <div className="text-sm" style={{ color: PAPER, opacity: 0.85 }}>
              Talks resume when the facilitator restarts the clock. Your drafts, endorsements and statements are saved.
              {clock.remainingMs != null && <div className="mt-3 font-mono" style={{ color: GOLD }}>Time remaining when play resumes: {fmt(clock.remainingMs)}</div>}
            </div>
          </div>
        </div>
      )}
      {/* Inject acknowledgement interstitial — the Pulse may not be ignored */}
      {unackedInjects.length > 0 && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4" style={{ background: "rgba(16,19,20,0.88)" }}>
          <div className="w-full max-w-md rounded-lg overflow-hidden" style={{ background: PAPER }}>
            <div className="px-4 py-2 font-bold tracking-widest text-sm" style={unackedInjects[0].moodShift ? { background: RED, color: PAPER } : { background: GOLD, color: CHARCOAL }}>
              {unackedInjects[0].moodShift ? "◆ THE PUBLIC MOOD HAS SHIFTED — READ BEFORE CONTINUING" : "◆ BREAKING — READ BEFORE CONTINUING"}
            </div>
            <div className="p-4">
              <div className="text-xs tracking-widest pz-label font-bold mb-1" style={{ color: unackedInjects[0].moodShift ? RED : "#a07800", fontFamily: MONO_FONT }}>
                {unackedInjects[0].tag}{unackedInjects[0].moodShift ? "" : " · NEWS"}
              </div>
              <div className="font-bold mb-1">{unackedInjects[0].title}</div>
              <div className="text-sm mb-3" style={{ opacity: 0.9 }}>{unackedInjects[0].body}</div>
              {unackedInjects[0].reaction && <div className="text-sm mb-3 p-2 rounded italic" style={{ background: "rgba(232,179,54,0.15)", color: CHARCOAL }}><span className="text-xs pz-label not-italic" style={{ letterSpacing: "0.14em", color: RED }}>HOW IT'S PLAYING</span> {unackedInjects[0].reaction}</div>}
              {unackedInjects.length > 1 && (
                <div className="text-xs italic opacity-60 mb-2">{unackedInjects.length - 1} more dispatch{unackedInjects.length > 2 ? "es" : ""} on the wire.</div>
              )}
              <button onClick={() => setAckTs(unackedInjects[0].ts)}
                className="w-full py-2.5 rounded font-bold" style={{ background: CHARCOAL, color: GOLD }}>
                ACKNOWLEDGED
              </button>
            </div>
          </div>
        </div>
      )}

      {seatIsAi && (
        <div className="text-center py-2 text-sm font-bold" style={{ background: "#101314", color: GOLD, borderBottom: `2px solid ${GOLD}` }}>
          ◆ THIS SEAT IS CURRENTLY AI-CONTROLLED — ask the facilitator to hand it to you before making moves ◆
        </div>
      )}
      {liveAnnouncement(ann, now) && (
        <div className="px-4 py-2 text-sm" style={{ background: "#101314", color: PAPER, borderBottom: `2px solid ${GOLD}` }}>
          <span className="text-xs font-bold tracking-widest mr-2" style={{ color: GOLD }}>GAMEMASTER:</span>
          {liveAnnouncement(ann, now).text}
        </div>
      )}
      {winOpen && !filedThisWindow && (
        <div className="text-center py-2 text-sm font-bold" style={{ background: LIGHTGOLD }}>
          ◆ PRESS WINDOW {winN} OPEN ({fmt(pub.window.endsAt - now)}) — your ministry must file a communiqué ◆
        </div>
      )}

      <div className="md:flex md:items-start">
      <div className="pz-side flex md:flex-col md:shrink-0 md:gap-1 md:p-3" style={{ position: "sticky", top: 0, zIndex: 20, background: PAPER }}>
        {[["table", "Table", "Table", 0], ["draft", mine ? "Amend" : "Draft", mine ? "Amend your draft" : "Draft a proposal", 0], ["ministry", "Ministry", "Ministry", winOpen && !filedThisWindow ? "!" : 0], ["wire", "Wire", "Wire", unseenCount], ["chat", "Chat", "Chat", chatUnread], ["calc", "Calc", "Calculator", 0]].map(([k, short, long, n]) => (
          <button key={k} onClick={() => { setTab(k); setMsg(""); if (k === "draft" && mine) setDraft(mine.terms); if (k === "wire") setSeenWireTs(Date.now()); }}
            aria-current={tab === k ? "true" : undefined}
            className="pz-tab flex-1 md:flex-none py-2.5 md:px-3 md:rounded text-xs md:text-sm font-bold md:flex md:items-center md:justify-between md:gap-3"
            style={{ background: tab === k ? GOLD : "white", color: CHARCOAL, textAlign: "left", minWidth: 0 }}>
            <span className="md:hidden block text-center">{short}{n ? ` (${n})` : ""}</span>
            <span className="hidden md:inline">{long}</span>
            {n ? <span className="hidden md:inline px-1.5 rounded-full text-xs" style={{ background: RED, color: PAPER }}>{n}</span> : null}
          </button>
        ))}
      </div>
      <div className="flex-1" style={{ minWidth: 0, maxWidth: "82rem" }}>

      {unseenCount > 0 && tab !== "wire" && (
        <button onClick={() => { setTab("wire"); setSeenWireTs(Date.now()); }}
          className="w-full py-2 text-sm font-bold text-center"
          style={{ background: RED, color: "white" }}>
          ◆ {unseenCount} NEW DISPATCH{unseenCount > 1 ? "ES" : ""} ON THE WIRE — TAP TO READ ◆
        </button>
      )}
      {msg && <div className="mx-4 mt-3 px-3 py-2 rounded text-sm font-bold" style={{ background: LIGHTGOLD }}>{msg}</div>}
      {adopted && <div className="mx-4 mt-3 px-3 py-2 rounded text-sm font-bold text-center" style={{ background: GOLD }}>A deal has been adopted. Await the debrief.</div>}

      <div className="p-4">
        {tab === "table" && (
          <div className="space-y-3">
            {live.length === 0 && <div className="opacity-60 italic text-sm">No proposals on the table yet. Be the first to table a draft.</div>}
            {live.map((p) => {
              const es = endorserList(endo, p.id);
              const pend = pendingList(endo, p.id);
              const iEndorsed = es.includes(team);
              const iPending = pend.includes(team);
              const own = p.team === team;
              const myScore = scoreTerms(team, p.terms).total;
              const sent = pub.sentiment[p.id];
              return (
                <div key={p.id} className="p-3 rounded" style={{ background: PLATE, outline: flags.adoptedId === p.id ? `3px solid ${GOLD}` : "none" }}>
                  <div className="flex justify-between items-baseline">
                    <b>{FLAGS[p.team]} {p.team} draft {own && "(yours)"}</b>
                    <span className="font-bold tabular-nums">{es.length + 1}/{N_TEAMS}{pend.length > 0 && <span className="text-xs opacity-60"> (+{pend.length} pending)</span>}</span>
                  </div>
                  {(() => { const bd = draftBadge(p, endo, newestDraftId); return <div className="text-xs pz-label mt-0.5 mb-1" style={{ letterSpacing: "0.12em", color: bd.color }}>{bd.text}</div>; })()}
                  <TermPills terms={p.terms} />
                  {sent != null && <div className="text-xs mt-1 opacity-70">Global public: <b>{sent}% support</b></div>}
                  {iPending && (
                    <div className="text-xs mt-1 font-bold px-2 py-1 rounded" style={{ background: LIGHTGOLD }}>
                      This draft was amended after you endorsed it. Reaffirm or withdraw.
                    </div>
                  )}
                  <div className="flex items-center justify-between mt-2">
                    <span className="text-xs px-2 py-1 rounded font-bold" style={{ background: LIGHTGOLD }}>Worth to you: {myScore}/{maxScoreFor(team)}</span>
                    {!own && !adopted && (
                      <div className="flex gap-1">
                        {iPending && (
                          <button onClick={() => endorse(p.id, false)} disabled={busy || !canAct}
                            className="px-3 py-1.5 rounded text-sm font-bold"
                            style={{ background: "white", border: `2px solid ${RED}`, color: RED }}>
                            Withdraw
                          </button>
                        )}
                        {crossedRedLines(team, p.terms).length > 0 && (
                          <div className="text-xs font-bold mb-1" style={{ color: RED }}>✕ Crosses your red line ({crossedRedLines(team, p.terms).join("; ")}) — your capital will not sign.</div>
                        )}
                        <button onClick={() => endorse(p.id, !iEndorsed || iPending)} disabled={busy || !canAct || crossedRedLines(team, p.terms).length > 0}
                          className="px-3 py-1.5 rounded text-sm font-bold"
                          style={iEndorsed && !iPending ? { background: "white", border: `2px solid ${RED}`, color: RED } : { background: CHARCOAL, color: GOLD }}>
                          {iPending ? "Reaffirm endorsement" : iEndorsed ? "Withdraw endorsement" : "Endorse"}
                        </button>
                      </div>
                    )}
                    {own && <span className="text-xs opacity-60 italic">You cannot endorse your own draft.</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === "draft" && (
          <div>
            <div className="text-sm mb-3 opacity-75">
              {mine
                ? (S.mechanics.amendmentPolicy === "reconfirm"
                  ? "Amending replaces your current draft. Existing endorsers keep their endorsement as pending and are asked to reaffirm — a much cheaper edit than starting over."
                  : "Amending replaces your current draft and clears all endorsements it has gathered.")
                : "Your draft appears on the main screen. Terms are public; your preferences are not."}
            </div>
            <TermForm terms={draft} setTerms={setDraft} />
            {complete(draft) && (
              <div className="text-sm font-bold px-3 py-2 rounded mb-3" style={{ background: LIGHTGOLD }}>
                This package is worth {scoreTerms(team, draft).total}/{maxScoreFor(team)} to you. Only you can see this.{DELEG[team].priority ? ` Your priority issue (${shortLabel(ISSUES.find((i) => i.id === DELEG[team].priority))}) counts ${PRIORITY_W}×.` : ""}{noDealPct(team) ? ` No agreement is worth ${noDealPct(team)}/100 to you.` : ""}
              </div>
            )}
            <button onClick={submit} disabled={!complete(draft) || busy || adopted || !canAct} aria-busy={busy ? "true" : "false"}
              className="w-full py-3 rounded font-bold"
              style={{ background: complete(draft) && !adopted ? CHARCOAL : "#7a7a7a", color: GOLD }}>
              {mine ? "Amend draft" : "Table this draft"}
            </button>
            {mine && !adopted && canAct && (
              <button onClick={() => act(async () => {
                  const r = await opWithdrawDraft(team);
                  if (!r.ok) throw Object.assign(new Error("wd"), { friendly: r.reason === "adopted" ? "That draft has been adopted and cannot be withdrawn." : "No live draft to withdraw." });
                }, "Draft withdrawn from the table.")}
                disabled={busy} aria-busy={busy ? "true" : "false"}
                className="w-full py-2 rounded font-bold mt-2 text-sm"
                style={{ background: "white", border: `1px solid ${RED}`, color: RED }}>
                Withdraw my draft
              </button>
            )}
            {observer && <div className="text-xs italic opacity-60 mt-2 text-center">View-only access — compose and price packages freely; your delegate tables them.</div>}
          </div>
        )}

        {tab === "ministry" && (
          <div>
            <div className="p-3 rounded mb-3 text-sm" style={{ background: LIGHTGOLD }}>
              <b>{MINISTRY[team].title} — official communiqués.</b> One filing per press window ({winN}/{TOTAL_WINDOWS} opened).
              Statements are read by a global public whose mood shifts with events.
              A statement that lands builds your credibility ({CRED_W_PCT}% of final score) and moves opinion on the deal;
              empty rhetoric, tone-deaf spin, or trolling <b>backfires</b>. Silence during a window costs you too.
            </div>
            <div className={winOpen ? "sticky top-0 z-20" : ""}>
              <div className="p-3 rounded mb-3 text-sm" style={{ background: winOpen ? LIGHTGOLD : "white", border: `2px solid ${winOpen ? RED : GOLD}` }}>
                <div className="text-xs font-bold tracking-wide mb-1" style={{ color: winOpen ? RED : CHARCOAL }}>◆ THE PUBLIC PULSE{winOpen ? " — WINDOW OPEN: READ THIS BEFORE YOU FILE" : ""}</div>
                {HIDE_INTL_MOOD ? (
                  <>
                    <div className="text-xs font-bold mb-1">{domesticOf(team) ? `AT HOME — ${domesticOf(team).label.toUpperCase()}` : "AT HOME"}</div>
                    <span className="italic">{domesticMoodText(team, (pub.domestic || {})[team])}</span>
                    <div className="text-xs opacity-60 mt-1">The international public that reads your statements is not described here. Read the wire and watch how other delegations' statements are received; misjudging that public costs credibility.</div>
                  </>
                ) : (<>
                <span className="italic">{MOODS[pub.mood]?.dispatch}</span>
                <div className="text-xs opacity-60 mt-1">This is the scenario's public mood, set by events on the wire — not a summary of what other delegations posted. Statements that misjudge it pay for it.</div></>)}
              </div>
            </div>
            {!winOpen && <div className="text-sm italic opacity-70 mb-3">No press window is currently open. Draft now; file when the window opens.</div>}
            {winOpen && filedThisWindow && !revising && <div className="text-sm font-bold mb-3">Your ministry has filed for window {winN}. ✓</div>}
            {revisable && !revising && (
              <div className="p-3 rounded mb-3" style={{ background: LIGHTGOLD }}>
                <div className="text-sm font-bold">Press read is in. You have {revisionLeft}s to decide whether to revise; once you start, you have until the window closes.</div>
                <div className="text-sm mt-1">{revisable.read}</div>
                <button onClick={() => { setRevising(revisable.id); setCommText(revisable.text); setPosture(revisable.posture); setSubject(revisable.subject); setCommHint(""); }}
                  className="mt-2 px-3 py-2 rounded font-bold text-sm" style={{ background: CHARCOAL, color: GOLD, fontFamily: BODY_HI }}>Revise this statement</button>
                <div className="text-xs opacity-70 mt-1">The revision replaces the original's effect{REVISION.factor != null && REVISION.factor < 1 ? ` at ${Math.round(REVISION.factor * 100)}%` : ""}. Same window; you may change the posture and subject.</div>
              </div>
            )}
            {revising && <div className="text-sm font-bold mb-3" style={{ color: RED }}>Revising — file before the window closes. <button onClick={() => { setRevising(null); setCommText(""); setPosture(null); setSubject(null); }} className="ml-2 px-2 py-1 rounded text-xs" style={{ background: PLATE, color: CHARCOAL }}>cancel</button></div>}

            <div className="text-xs font-bold tracking-wide mb-0.5 opacity-70">POSTURE — what is YOUR statement trying to do?</div>
            <div className="text-xs opacity-60 mb-1">This describes your own communiqué's intent — not the public mood. The press pool judges how well your text delivers on the posture you declare, and how that move lands with the public right now.</div>
            <div className="flex flex-wrap gap-1 mb-3">
              {POSTURES.map((p) => (
                <button key={p} onClick={() => setPosture(p)}
                  className="px-2.5 py-1.5 rounded text-sm font-bold"
                  style={posture === p ? { background: CHARCOAL, color: GOLD } : { background: PLATE, color: CHARCOAL }}>{p}</button>
              ))}
            </div>

            <div className="text-xs font-bold tracking-wide mb-0.5 opacity-70">SUBJECT — who or what is your statement about? (choose one)</div>
            <div className="text-xs opacity-60 mb-1">Every scored statement moves your credibility. Statements FOR or AGAINST a specific draft additionally move public opinion on that draft — weighted by your credibility.</div>
            <div className="flex flex-wrap gap-1 mb-3">
              <button onClick={() => setSubject({ type: "general" })}
                className="px-2.5 py-1.5 rounded text-sm font-bold"
                style={subject?.type === "general" ? { background: CHARCOAL, color: GOLD } : { background: PLATE, color: CHARCOAL }}>
                The situation
              </button>
              {TEAMS.filter((t) => t !== team).map((t) => (
                <button key={t} onClick={() => setSubject({ type: "team", team: t })}
                  className="px-2.5 py-1.5 rounded text-sm font-bold"
                  style={subject?.type === "team" && subject.team === t ? { background: CHARCOAL, color: GOLD } : { background: PLATE, color: CHARCOAL }}>
                  {FLAGS[t]} {t}
                </button>
              ))}
              {live.map((p) => (
                <React.Fragment key={p.id}>
                  <button onClick={() => setSubject({ type: "prop", id: p.id, stance: "for" })}
                    className="px-2.5 py-1.5 rounded text-sm font-bold"
                    style={subject?.type === "prop" && subject.id === p.id && subject.stance === "for" ? { background: CHARCOAL, color: GOLD } : { background: PLATE, color: CHARCOAL }}>
                    FOR {p.team} draft
                  </button>
                  <button onClick={() => setSubject({ type: "prop", id: p.id, stance: "against" })}
                    className="px-2.5 py-1.5 rounded text-sm font-bold"
                    style={subject?.type === "prop" && subject.id === p.id && subject.stance === "against" ? { background: RED, color: "white" } : { background: "white", border: `1px solid ${RED}`, color: RED }}>
                    AGAINST {p.team} draft
                  </button>
                </React.Fragment>
              ))}
            </div>

            <div className="text-xs font-bold tracking-wide mb-1 opacity-70">STATEMENT ({commText.length}/400)</div>
            <textarea value={commText} onChange={(e) => setCommText(e.target.value.slice(0, 400))} rows={5}
              placeholder={MINISTRY[team].speaker + " states…"}
              className="w-full px-2 py-2 rounded border text-sm mb-3" style={{ borderColor: GOLD, background: "white" }} />

            {/* Readiness checklist — visible before the button so the missing
                step is named rather than silently blocking the press. */}
            <div className="text-xs mb-2 flex flex-wrap gap-x-4 gap-y-1" style={{ fontFamily: MONO_FONT }}>
              <span style={{ color: posture ? GREEN : RED }}>{posture ? "✓" : "○"} posture</span>
              <span style={{ color: subject ? GREEN : RED }}>{subject ? "✓" : "○"} subject</span>
              <span style={{ color: commText.trim().length >= 20 ? GREEN : RED }}>{commText.trim().length >= 20 ? "✓" : "○"} text {Math.min(commText.trim().length, 400)}/400</span>
            </div>
            <button
              onClick={() => {
                if (!canAct) return setCommHint("Observer access is view-only; your delegate files for the team.");
                if (adopted) return setCommHint("The Protocol has been adopted; the press room is closed.");
                if (!winOpen) return setCommHint("No press window is open. Your draft is kept; file when one opens.");
                if (filedThisWindow && !revising) return setCommHint(`Already filed for window ${winN}.`);
                if (!commReady) return setCommHint("Not yet: " + commMissing.join("; ") + ".");
                setCommHint(""); fileCommunique();
              }}
              aria-busy={busy ? "true" : "false"}
              className="w-full py-3 rounded font-bold"
              style={{ background: commReady && winOpen && (!filedThisWindow || revising) && !adopted && canAct ? CHARCOAL : "#7a7a7a", color: GOLD }}>
              {busy ? "Filing" : revising ? "File revised statement" : filedThisWindow ? `Filed for window ${winN}` : winOpen ? "File communiqué" : "Await press window"}
            </button>
            {commHint && <div className="text-sm mt-2 px-3 py-2 rounded" style={{ background: "#FBE9E4", color: RED, border: `1px solid ${RED}` }}>{commHint}</div>}
            {observer && <div className="text-xs italic opacity-60 mt-2 text-center">View-only access — only your delegate files for the ministry.</div>}

            {myComms.length > 0 && (
              <div className="mt-4">
                <div className="text-xs font-bold tracking-wide mb-1 opacity-70">YOUR MINISTRY'S RECORD</div>
                {[...myComms].reverse().map((c) => (
                  <div key={c.id} className="text-sm border-b py-1.5" style={{ borderColor: LIGHTGOLD }}>
                    <div className="opacity-70 text-xs">W{c.window} · {c.posture} · re {c.subjectLabel}</div>
                    <div>“{c.text}”</div>
                    <div className="text-xs italic font-bold mt-0.5" style={{ color: c.scored && c.net <= -5 ? RED : CHARCOAL }}>
                      {c.superseded ? "Superseded by your revision." : c.scored ? receptionLabel(c.net) : "The press pool is reading…"}{c.revisionOf && " (revised statement)"}
                    </div>
                    {c.scored && !c.superseded && c.read && <div className="text-xs mt-0.5 opacity-80">{c.read}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "wire" && (
          <div className="space-y-3">
            <div className="text-sm opacity-75 mb-1">The diplomatic wire — breaking news and world events, plus every delegation's official statements, for your delegation's private review.</div>
            {wireItems.length === 0 && <div className="opacity-60 italic text-sm">Nothing on the wire yet.</div>}
            {wireItems.map((w) => w.kind === "inject" ? (
              <div key={w.id} className="p-3 rounded" style={w.moodShift ? { background: RED, color: PAPER, borderLeft: `4px solid ${PAPER}` } : { background: "white", borderLeft: `4px solid ${GOLD}`, border: `1px solid ${LIGHTGOLD}` }}>
                <div className="text-xs tracking-widest pz-label font-bold" style={{ color: w.moodShift ? PAPER : "#a07800", fontFamily: MONO_FONT }}>{w.tag}{w.moodShift ? "" : " · NEWS"}</div>
                <div className="font-bold text-sm mt-0.5">{w.title}</div>
                <div className="text-sm opacity-85 mt-1">{w.body}</div>
                {w.reaction && <div className="text-sm mt-1 italic" style={{ color: PAPER, opacity: 0.92 }}><span className="text-xs pz-label not-italic" style={{ letterSpacing: "0.14em", color: GOLD }}>HOW IT'S PLAYING</span> {w.reaction}</div>}
              </div>
            ) : (
              <div key={w.id} className="p-3 rounded" style={{ background: "#101314", color: PAPER, borderLeft: `4px solid ${w.net <= -5 ? RED : GOLD}` }}>
                <div className="text-xs tracking-widest pz-label" style={{ color: GOLD, fontFamily: MONO_FONT }}>
                  {FLAGS[w.team]} {MINISTRY[w.team].wire} · {w.posture.toUpperCase()} · re: {w.subjectLabel}
                </div>
                <div className="text-sm mt-1">“{w.text}”</div>
                <div className="text-xs mt-1 italic font-bold" style={{ color: w.net <= -5 ? "#ff8a70" : GOLD }}>{receptionLabel(w.net)}</div>
              </div>
            ))}
          </div>
        )}

        {tab === "chat" && (
          <ChatPanel chans={chans} chat={chat} active={activeChan} setChanId={setChanId} unreadOf={unreadOf}
            me={team} text={chatText} setText={setChatText} send={sendChat} busy={chatBusy} err={chatErr} canAct={canAct} />
        )}

        {tab === "calc" && (
          <div>
            <div className="text-sm mb-3 opacity-75">Test any hypothetical package against your confidential preferences. Nothing here is shared or submitted.</div>
            <TermForm terms={calc} setTerms={setCalc} />
            {calcScore && (
              <div className="p-3 rounded" style={{ background: CHARCOAL, color: PAPER }}>
                <div className="text-2xl font-bold" style={{ color: GOLD }}>{calcScore.total} / {MAX_SCORE}</div>
                {isMed && <div className="text-xs mb-1" style={{ color: LIGHTGOLD }}>Deal component = this ÷ {MAX_SCORE} × {Math.round((1 - S.scoring.mediatorClosureShare) * 100)}, plus {Math.round(S.scoring.mediatorClosureShare * 100)} if a deal closes. Final = {DEAL_W_PCT}% deal + {CRED_W_PCT}% credibility.</div>}
                {!isMed && <div className="text-xs mb-1" style={{ color: LIGHTGOLD }}>Final score = {DEAL_W_PCT}% deal outcome + {CRED_W_PCT}% public credibility.</div>}
                <div className="grid grid-cols-2 gap-x-4 text-sm mt-1">
                  {calcScore.parts.map(([n, v, mx]) => (
                    <div key={n} className="flex justify-between border-b py-0.5" style={{ borderColor: "#3a4142" }}>
                      <span className="opacity-80">{n}</span><span className="tabular-nums font-bold" style={{ color: v === mx ? GOLD : v === 0 ? "#ff8a70" : PAPER }}>{v}/{mx}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      </div>
      </div>
    </div>
  );
}

/* ================= GATE ================= */
/* ============ ACCOUNTS ============
   Sign in / sign up against the Cognito user pool (src/auth.js). The role on
   the token (professor | student) comes from the backend's allow-list. */
const AUTH_INPUT = { background: CHARCOAL, color: PAPER, border: "1px solid #4a4f50", fontFamily: BODY_HI };
const AUTH_LINK = { color: GOLD, fontFamily: BODY_HI, background: "none", border: 0, padding: 0, cursor: "pointer", textDecoration: "underline" };

function AuthField({ label, ...props }) {
  return (
    <label className="block text-left mb-3">
      <span className="block text-xs pz-label mb-1" style={{ color: GOLD, fontFamily: MONO_FONT, letterSpacing: "0.08em" }}>{label}</span>
      <input {...props} required className="w-full px-3 py-3 rounded" style={AUTH_INPUT} />
    </label>
  );
}

const AUTH_TITLES = {
  signin: "Sign in", signup: "Create your account", confirm: "Confirm your email",
  forgot: "Reset your password", reset: "Choose a new password",
};

/* A professor invite link is <site>#invite=<email>. The email rides in the
   fragment so it never reaches the server or its logs. Read once, then cleared. */
function takeInvite() {
  const m = location.hash.match(/^#invite=(.+)$/);
  if (!m) return null;
  history.replaceState(null, "", `${location.pathname}${location.search}`);
  try { return decodeURIComponent(m[1]); } catch { return null; }
}

/* Help on the sign-in page. At the Nov 17 play test professors got stuck
   signing in (wrong email, the code in spam, an invite link not opened), so
   the steps for each kind of user are one tap away from the form. */
function SignInHelp({ invited }) {
  const step = (n, text) => (
    <li className="mb-1"><b style={{ color: GOLD, fontFamily: MONO_FONT }}>{n}.</b> {text}</li>
  );
  return (
    <details className="mt-6 text-sm text-left rounded p-3" open={invited}
      style={{ color: PAPER, border: "1px solid #34393a", background: CHARCOAL }}>
      <summary className="cursor-pointer font-bold" style={{ color: GOLD, fontFamily: BODY_HI }}>How to sign in</summary>
      <div className="mt-3">
        <div className="text-xs pz-label mb-1" style={{ color: GOLD, fontFamily: MONO_FONT, letterSpacing: "0.08em" }}>PROFESSORS</div>
        <ol className="mb-3 list-none p-0">
          {step(1, <>Open the <b>invite link</b> another professor sent you. It fills in your email, so use that exact address.</>)}
          {step(2, <>Choose <b>Create account</b>: your full name and a password of 8+ characters with a number.</>)}
          {step(3, <>We email you a <b>6-digit code</b>. Enter it to confirm. No email after a minute? Check spam, or choose <b>Send a new code</b>.</>)}
          {step(4, <>You land on your dashboard. Choose <b>New game</b>, pick a scenario, and give students the <b>join word</b> it shows.</>)}
        </ol>
        <div className="text-xs pz-label mb-1" style={{ color: GOLD, fontFamily: MONO_FONT, letterSpacing: "0.08em" }}>STUDENTS</div>
        <ol className="mb-3 list-none p-0">
          {step(1, <>Choose <b>Create an account</b> and confirm your email with the 6-digit code.</>)}
          {step(2, <>Enter the <b>join word</b> your professor gives you, then wait in the lobby to be given a delegation.</>)}
        </ol>
        <div className="text-xs pz-label mb-1" style={{ color: GOLD, fontFamily: MONO_FONT, letterSpacing: "0.08em" }}>IF SOMETHING'S WRONG</div>
        <ul className="list-none p-0 text-xs" style={{ opacity: 0.9 }}>
          <li className="mb-1">◆ <b>Signed in but no professor tools?</b> You were probably invited under a different email, or you made your account before the invite. Sign out and back in; if that doesn't fix it, ask the professor who invited you to check the address.</li>
          <li className="mb-1">◆ <b>“Incorrect username or password”:</b> check the email for typos, or use <b>Forgot your password?</b></li>
          <li className="mb-1">◆ <b>Already have an account?</b> Sign in instead of creating a new one. Each email can only have one account.</li>
        </ul>
      </div>
    </details>
  );
}

function Login({ onSignedIn }) {
  const [invite] = useState(takeInvite);
  const [mode, setMode] = useState(invite ? "signup" : "signin");
  const [email, setEmail] = useState(invite || "");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(authConfigured ? "" : "Sign-in isn't configured for this build (VITE_COGNITO_* missing).");
  const [info, setInfo] = useState(invite ? "You've been invited as a professor. Create your account with this email, or sign in if you already have one." : "");

  const go = (m, msg = "") => { setMode(m); setErr(""); setInfo(msg); setCode(""); };
  const run = async (fn) => {
    setBusy(true); setErr("");
    try { await fn(); }
    catch (e) {
      if (e.code === "UserNotConfirmedException") {
        resendCode(email).catch(() => {});
        go("confirm", `Your email isn't confirmed yet. We sent a new code to ${email.trim()}.`);
      } else setErr(e.message || "Something went wrong.");
    } finally { setBusy(false); }
  };
  const passwordOk = () => {
    if (password.length >= 8 && /\d/.test(password)) return true;
    setErr("Use at least 8 characters, including a number."); return false;
  };

  const submit = (e) => {
    e.preventDefault();
    if (mode === "signin") run(async () => onSignedIn(await signIn(email, password)));
    if (mode === "signup" && passwordOk()) run(async () => {
      await signUp({ email, password, name });
      go("confirm", `We sent a 6-digit code to ${email.trim()}.`);
    });
    if (mode === "confirm") run(async () => {
      await confirmSignUp(email, code);
      if (password) onSignedIn(await signIn(email, password));
      else go("signin", "Email confirmed. Sign in to continue.");
    });
    if (mode === "forgot") run(async () => {
      await forgotPassword(email);
      go("reset", `If an account exists for ${email.trim()}, we sent it a reset code.`);
    });
    if (mode === "reset" && passwordOk()) run(async () => {
      await resetPassword(email, code, password);
      onSignedIn(await signIn(email, password));
    });
  };

  const emailField = <AuthField label="EMAIL" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />;
  const codeField = <AuthField label="CODE FROM YOUR EMAIL" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />;
  const passwordField = (isNew) => (
    <AuthField label={isNew ? (mode === "reset" ? "NEW PASSWORD" : "PASSWORD (8+ characters, with a number)") : "PASSWORD"}
      type="password" autoComplete={isNew ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
  );

  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: DEEP, fontFamily: BODY_FONT }}>
      <form onSubmit={submit} className="w-full max-w-sm text-center">
        <div className="mb-3"><Wordmark light h="44px" /></div>
        <div className="text-xs tracking-widest pz-label mb-8" style={{ color: GOLD, fontFamily: MONO_FONT }}>ACCORD CONSOLE</div>
        <h1 className="text-lg font-bold mb-4" style={{ color: PAPER, fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>{AUTH_TITLES[mode].toUpperCase()}</h1>
        {info && <div className="mb-4 text-sm" style={{ color: PAPER, opacity: 0.85 }}>{info}</div>}

        {mode === "signup" && <AuthField label="FULL NAME" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}
        {(mode === "signin" || mode === "signup" || mode === "forgot") && emailField}
        {(mode === "confirm" || mode === "reset") && codeField}
        {mode === "signin" && passwordField(false)}
        {(mode === "signup" || mode === "reset") && passwordField(true)}

        <button type="submit" disabled={busy || !authConfigured} aria-busy={busy ? "true" : "false"}
          className="w-full py-3 rounded font-bold mt-1" style={{ background: GOLD, color: DEEP, fontFamily: BODY_HI }}>
          {{ signin: "Sign in", signup: "Create account", confirm: "Confirm", forgot: "Send reset code", reset: "Set password and sign in" }[mode]}
        </button>
        {err && <div className="mt-3 text-sm" role="alert" style={{ color: "#ff8a70" }}>{err}</div>}

        <div className="mt-6 text-sm flex flex-col gap-2 items-center" style={{ color: PAPER }}>
          {mode === "signin" && <>
            <span>New here? <button type="button" style={AUTH_LINK} onClick={() => go("signup")}>Create an account</button></span>
            <button type="button" style={AUTH_LINK} onClick={() => go("forgot")}>Forgot your password?</button>
          </>}
          {mode === "signup" && <span>Already have an account? <button type="button" style={AUTH_LINK} onClick={() => go("signin")}>Sign in</button></span>}
          {mode === "confirm" && <>
            <button type="button" style={AUTH_LINK} disabled={busy}
              onClick={() => run(async () => { await resendCode(email); setInfo(`We sent a new code to ${email.trim()}.`); })}>Send a new code</button>
            <button type="button" style={AUTH_LINK} onClick={() => go("signin")}>Back to sign in</button>
          </>}
          {(mode === "forgot" || mode === "reset") && <button type="button" style={AUTH_LINK} onClick={() => go("signin")}>Back to sign in</button>}
        </div>
        <SignInHelp invited={!!invite} />
      </form>
    </div>
  );
}

/* ============ PROFESSOR DASHBOARD ============
   The professor's games with their status, New game, and the buttons that open
   one (?game=<id>, see GameEntry). Starting or resuming flips the game to live
   first, so students can join and write again. */
const STATUS_CHIP = {
  lobby: { label: "NOT STARTED", bg: "transparent", fg: GOLD, border: GOLD },
  live: { label: "LIVE", bg: GREEN, fg: PAPER },
  paused: { label: "PAUSED", bg: GOLD, fg: DEEP },
  completed: { label: "COMPLETED", bg: "#3a3f40", fg: "#c9c4b8" },
};
const STATUS_ORDER = { live: 0, paused: 1, lobby: 2, completed: 3 };
const CARD = { background: CHARCOAL, border: "1px solid #34393a" };
const BTN_PRIMARY = { background: GOLD, color: DEEP, fontFamily: BODY_HI };
const BTN_SECONDARY = { background: "transparent", color: PAPER, fontFamily: BODY_HI, border: "1px solid #5a6061" };

function StatusChip({ status }) {
  const c = STATUS_CHIP[status] || STATUS_CHIP.completed;
  return (
    <span className="text-xs px-2 py-1 rounded font-bold whitespace-nowrap"
      style={{ background: c.bg, color: c.fg, border: `1px solid ${c.border || c.bg}`, fontFamily: MONO_FONT, letterSpacing: "0.06em" }}>
      {c.label}
    </span>
  );
}
const shortDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");
const projectorUrl = (gameId) => `${location.pathname}?game=${encodeURIComponent(gameId)}&view=projector`;

/* The cartridge a new game will use: the built-in template, or a library entry
   loaded into the engine (seat toggles, clock default and export import all
   read the loaded scenario). */
const BUILTIN_CHOICE = { id: null, key: BUILTIN, title: "Built-in template", cartridge: SCENARIO };
async function loadLibraryChoice(entry) {
  const { body } = await api("GET", `/scenarios/${encodeURIComponent(entry.scenarioId)}`);
  return { id: entry.scenarioId, key: `lib:${entry.scenarioId}@${entry.updatedAt}`, title: entry.title, cartridge: body };
}

function NewGameForm({ onCreated, onCancel }) {
  const [title, setTitle] = useState("");
  const [library, setLibrary] = useState(null); // scenario metadata, newest first
  const [choice, setChoice] = useState(null);   // BUILTIN_CHOICE or a loaded library entry
  const [minutes, setMinutes] = useState("");
  const [seats, setSeats] = useState({});
  const [fromFile, setFromFile] = useState(null); // { name, doc, summary }
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const choose = useCallback(async (entry) => {
    setErr(""); setFromFile(null);
    try {
      const c = entry ? await loadLibraryChoice(entry) : BUILTIN_CHOICE;
      applyScenario(c.cartridge, c.key);
      setChoice(c);
      setMinutes(String(S.meta.deadlineMinutes));
      setSeats(DEFAULT_AI);
    } catch (e) { setErr(e.message); }
  }, []);

  // The newest library scenario is the default; the template when the library is empty.
  useEffect(() => {
    api("GET", "/scenarios")
      .then(({ scenarios }) => { setLibrary(scenarios); return choose(scenarios[0] || null); })
      .catch((e) => { setLibrary([]); setErr(e.message); choose(null); });
  }, [choose]);

  // Optional: continue from a session export instead of a blank game.
  const pickFile = async (file) => {
    setErr(""); setFromFile(null);
    if (!file) return;
    try {
      applyScenario(choice.cartridge, choice.key);
      const rec = JSON.parse(await file.text());
      const doc = docFromExport(rec);
      if (rec.seats) setSeats({ ...DEFAULT_AI, ...rec.seats });
      const drafts = (rec.props || []).filter((x) => x.active).length;
      const when = rec.exportedAt ? new Date(rec.exportedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "an earlier session";
      setFromFile({ name: file.name, doc, summary: `Saved ${when} · ${drafts} live draft${drafts === 1 ? "" : "s"} · ${fmt(doc[K.clock].remainingMs)} left on the clock. The game opens paused.` });
    } catch (e) {
      setErr(e instanceof SyntaxError ? "That file isn't valid JSON." : e.message);
    }
  };

  const create = async () => {
    const t = title.trim();
    const m = Math.round(Number(minutes));
    if (!choice) return;
    if (!t) { setErr("Give the game a name, e.g. your course and section."); return; }
    if (!(m >= 5 && m <= 300)) { setErr("The clock must be between 5 and 300 minutes."); return; }
    setBusy(true); setErr("");
    try {
      applyScenario(choice.cartridge, choice.key);
      const { game } = await api("POST", "/games", { title: t, scenarioId: choice.id, setup: { minutes: m, seats } });
      /* Seed the new game's state with the chosen seats and clock. If this
         write fails the game still works: the clock follows setup.minutes
         anyway, and seats can be switched in the console. */
      const seed = fromFile
        ? { ...fromFile.doc, [K.ai]: seats }
        : { [K.ai]: seats, [K.clock]: { running: false, remainingMs: m * 60 * 1000, endsAt: null } };
      await api("PUT", `/games/${game.gameId}/doc`, JSON.stringify(seed)).catch(() => {});
      onCreated(game);
    } catch (e) { setErr(e.message); setBusy(false); }
  };

  const label = (text) => <div className="text-xs pz-label mb-1" style={{ color: GOLD, fontFamily: MONO_FONT, letterSpacing: "0.08em" }}>{text}</div>;
  return (
    <div className="rounded p-4 mb-6" style={CARD}>
      <h3 className="font-bold mb-3" style={{ color: PAPER, fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>NEW GAME</h3>
      <label className="block mb-3">
        {label("SCENARIO")}
        <select value={choice ? choice.id || "" : ""} disabled={!library || busy}
          onChange={(e) => choose(library.find((x) => x.scenarioId === e.target.value) || null)}
          className="w-full px-3 py-3 rounded" style={AUTH_INPUT}>
          {(library || []).map((x) => {
            const m = x.summary?.mode && GAME_MODES[x.summary.mode];
            return <option key={x.scenarioId} value={x.scenarioId}>{x.title}{m && !m.implemented ? ` (${m.name}, not scored yet)` : ""}</option>;
          })}
          <option value="">{BUILTIN_CHOICE.title}</option>
        </select>
        {library && library.length === 0 && (
          <span className="block mt-1 text-xs" style={{ opacity: 0.7 }}>Upload a cartridge under <b>Scenarios</b> below to run your own case.</span>
        )}
        {choice && <ScoringNotice s={S} dark compact />}
      </label>
      {!choice ? <div className="text-sm mb-4" style={{ opacity: 0.7 }}>Loading scenarios…</div> : <>
        <AuthField label="NAME (e.g. course and section)" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
        <AuthField label="CLOCK (minutes)" type="number" min={5} max={300} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        {label("SEATS (you can switch these during play)")}
        <div className="grid gap-2 mb-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
          {TEAMS.map((t) => (
            <SeatToggle key={t} team={t} value={seats[t]} onToggle={() => setSeats((s) => ({ ...s, [t]: s[t] === "ai" ? "human" : "ai" }))} />
          ))}
        </div>
        {label("CONTINUE FROM A SAVED EXPORT (optional)")}
        <div className="mb-4 text-sm">
          <input type="file" accept="application/json,.json" aria-label="Session export file"
            onChange={(e) => pickFile(e.target.files && e.target.files[0])} style={{ color: PAPER }} />
          {fromFile && <div className="mt-2" style={{ color: GOLD }}>{fromFile.name}: {fromFile.summary}</div>}
        </div>
      </>}
      <div className="flex gap-2 flex-wrap">
        <button onClick={create} disabled={busy || !choice} aria-busy={busy ? "true" : "false"} className="px-4 py-2 rounded font-bold" style={BTN_PRIMARY}>Create game</button>
        <button onClick={onCancel} disabled={busy} className="px-4 py-2 rounded" style={BTN_SECONDARY}>Cancel</button>
      </div>
      {err && <div className="mt-3 text-sm" role="alert" style={{ color: "#ff8a70" }}>{err}</div>}
    </div>
  );
}

/* Shown right after creating a game: the join word, large enough to project. */
function ShareCode({ game, onOpen, onDone }) {
  return (
    <div className="rounded p-6 mb-6 text-center" style={{ ...CARD, border: `1px solid ${GOLD}` }}>
      <div className="text-xs pz-label mb-2" style={{ color: GOLD, fontFamily: MONO_FONT, letterSpacing: "0.12em" }}>SHARE THIS CODE WITH YOUR CLASS</div>
      <div className="font-bold mb-2" style={{ color: GOLD, fontFamily: MONO_FONT, fontSize: "clamp(2.4rem, 10vw, 4.5rem)", letterSpacing: "0.12em", lineHeight: 1.1, wordBreak: "break-all" }}>
        {game.code.toUpperCase()}
      </div>
      <div className="text-sm mb-5" style={{ opacity: 0.8 }}>{game.title} · students sign in, choose <b>Join a game</b> and type this word.</div>
      <div className="flex gap-2 justify-center flex-wrap">
        <button onClick={onOpen} className="px-4 py-2 rounded font-bold" style={BTN_PRIMARY}>Start game</button>
        <a href={projectorUrl(game.gameId)} target="_blank" rel="noreferrer" className="px-4 py-2 rounded" style={{ ...BTN_SECONDARY, textDecoration: "none" }}>Open projector</a>
        <button onClick={onDone} className="px-4 py-2 rounded" style={BTN_SECONDARY}>Back to games</button>
      </div>
    </div>
  );
}

function ProfessorGames() {
  const [games, setGames] = useState(null);
  const [err, setErr] = useState("");
  const [opening, setOpening] = useState("");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState(null);

  const load = useCallback(async () => {
    try {
      const { games: list } = await api("GET", "/games");
      setGames(list
        .filter((g) => g.membership.role === "professor")
        .sort((a, b) => (STATUS_ORDER[a.status] - STATUS_ORDER[b.status]) || (b.updatedAt || "").localeCompare(a.updatedAt || "")));
      setErr("");
    } catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => {
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  // Starting (lobby) or resuming (paused) makes the game live, then opens the console.
  const open = async (g) => {
    setOpening(g.gameId); setErr("");
    try {
      if (g.status === "lobby" || g.status === "paused") await api("POST", `/games/${g.gameId}/status`, { status: "live" });
      openGame(g.gameId);
    } catch (e) { setErr(e.message); setOpening(""); load(); }
  };

  const actions = {
    lobby: [["Start game", true]],
    live: [["Open console", true], ["Projector", false]],
    paused: [["Resume", true]],
    completed: [["View results", true]],
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3 mt-6 mb-4 flex-wrap">
        <h2 className="text-xl font-bold" style={{ color: PAPER, fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>YOUR GAMES</h2>
        {!creating && !created && (
          <button onClick={() => setCreating(true)} className="px-4 py-2 rounded font-bold" style={BTN_PRIMARY}>+ New game</button>
        )}
      </div>
      {creating && <NewGameForm onCancel={() => setCreating(false)} onCreated={(g) => { setCreating(false); setCreated(g); load(); }} />}
      {created && <ShareCode game={created} onOpen={() => open(created)} onDone={() => setCreated(null)} />}
      {err && <div className="mb-4 text-sm" role="alert" style={{ color: "#ff8a70" }}>{err}</div>}
      {games === null && !err && <div className="text-sm" style={{ opacity: 0.7 }}>Loading your games…</div>}
      {games && games.length === 0 && !creating && !created && (
        <div className="text-sm" style={{ opacity: 0.75 }}>No games yet. Choose <b>New game</b> to set one up and get a code for your class.</div>
      )}
      <div className="flex flex-col gap-3">
        {(games || []).map((g) => (
          <div key={g.gameId} className="rounded p-4 flex items-center gap-3 flex-wrap" style={CARD}>
            <div className="flex-1" style={{ minWidth: 200 }}>
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="font-bold" style={{ fontFamily: BODY_HI }}>{g.title}</span>
                <StatusChip status={g.status} />
              </div>
              <div className="text-xs" style={{ opacity: 0.7, fontFamily: MONO_FONT }}>
                {g.scenarioTitle || BUILTIN_CHOICE.title} · {g.status !== "completed" && <>CODE <span style={{ color: GOLD }}>{g.code.toUpperCase()}</span> · </>}
                created {shortDate(g.createdAt)}{g.updatedAt !== g.createdAt && <> · updated {shortDate(g.updatedAt)}</>}
              </div>
            </div>
            <div className="flex gap-2 flex-wrap">
              {(actions[g.status] || []).map(([label, primary]) => primary
                ? <button key={label} onClick={() => open(g)} disabled={!!opening} aria-busy={opening === g.gameId ? "true" : "false"}
                    className="px-4 py-2 rounded font-bold text-sm" style={BTN_PRIMARY}>{label}</button>
                : <a key={label} href={projectorUrl(g.gameId)} target="_blank" rel="noreferrer"
                    className="px-4 py-2 rounded text-sm" style={{ ...BTN_SECONDARY, textDecoration: "none" }}>{label}</a>)}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ============ STUDENT DASHBOARD ============
   Join a game with the professor's word, and the games played so far. Only
   the professor resumes a paused game, so a paused game has no button here. */
const seatLabel = (d) => (!d ? "Not assigned yet" : d === "observer" ? "Observer" : DELEG[d] ? `${FLAGS[d]} ${DELEG[d].name}` : d);

function StudentGames() {
  const [games, setGames] = useState(null);
  const [err, setErr] = useState("");
  const [word, setWord] = useState("");
  const [joinErr, setJoinErr] = useState("");
  const [joining, setJoining] = useState(false);

  const load = useCallback(async () => {
    try {
      const { games: list } = await api("GET", "/games");
      setGames(list
        .filter((g) => g.membership.role === "student")
        .sort((a, b) => (STATUS_ORDER[a.status] - STATUS_ORDER[b.status]) || (b.updatedAt || "").localeCompare(a.updatedAt || "")));
      setErr("");
    } catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => {
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  const join = async (e) => {
    e.preventDefault();
    const code = word.trim();
    if (!code) { setJoinErr("Type the word your professor shared."); return; }
    setJoining(true); setJoinErr("");
    try {
      const { game } = await api("POST", "/games/join", { code });
      openGame(game.gameId);
    } catch (e2) { setJoinErr(e2.message); setJoining(false); load(); }
  };

  return (
    <>
      <form onSubmit={join} className="rounded p-4 mt-6 mb-6" style={CARD}>
        <h2 className="text-xl font-bold mb-3" style={{ color: PAPER, fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>JOIN A GAME</h2>
        <div className="flex gap-2 flex-wrap">
          <input value={word} onChange={(e) => setWord(e.target.value)} placeholder="e.g. southern"
            aria-label="Game code" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            className="flex-1 px-3 py-3 rounded text-lg font-bold" style={{ ...AUTH_INPUT, color: GOLD, fontFamily: MONO_FONT, letterSpacing: "0.08em", minWidth: 200 }} />
          <button type="submit" disabled={joining} aria-busy={joining ? "true" : "false"} className="px-5 py-3 rounded font-bold" style={BTN_PRIMARY}>Join</button>
        </div>
        {joinErr && <div className="mt-3 text-sm" role="alert" style={{ color: "#ff8a70" }}>{joinErr}</div>}
      </form>

      <h2 className="text-xl font-bold mb-4" style={{ color: PAPER, fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>YOUR GAMES</h2>
      {err && <div className="mb-4 text-sm" role="alert" style={{ color: "#ff8a70" }}>{err}</div>}
      {games === null && !err && <div className="text-sm" style={{ opacity: 0.7 }}>Loading your games…</div>}
      {games && games.length === 0 && <div className="text-sm" style={{ opacity: 0.75 }}>Games you join will be listed here.</div>}
      <div className="flex flex-col gap-3">
        {(games || []).map((g) => (
          <div key={g.gameId} className="rounded p-4 flex items-center gap-3 flex-wrap" style={CARD}>
            <div className="flex-1" style={{ minWidth: 200 }}>
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="font-bold" style={{ fontFamily: BODY_HI }}>{g.title}</span>
                <StatusChip status={g.status} />
              </div>
              <div className="text-xs" style={{ opacity: 0.7, fontFamily: MONO_FONT }}>
                {g.ownerName} · {g.scenarioTitle || BUILTIN_CHOICE.title} · {seatLabel(g.membership.delegation)} · joined {shortDate(g.membership.joinedAt)}
              </div>
            </div>
            {(g.status === "live" || g.status === "lobby") && (
              <button onClick={() => openGame(g.gameId)} className="px-4 py-2 rounded font-bold text-sm" style={BTN_PRIMARY}>Enter</button>
            )}
            {g.status === "paused" && <span className="text-sm" style={{ opacity: 0.75 }}>Your professor will resume it.</span>}
            {g.status === "completed" && (
              <button onClick={() => openGame(g.gameId)} className="px-4 py-2 rounded text-sm" style={BTN_SECONDARY}>View results</button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

/* Professor settings: the designer key turns on scoring detail in the console
   for this browser (it used to be typed at the old access-code gate). */
function DesignerSetting() {
  const [on, setOn] = useState(false);
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { readDesigner().then(setOn); }, []);
  const enable = async () => {
    let h = null;
    try { h = await codeHash(key); } catch { /* no crypto: treated as wrong key */ }
    if (h !== DESIGNER_HASH) { setMsg("That isn't the designer key."); return; }
    try { await window.storage.set("pz-designer", "1", false); } catch { /* per-browser only */ }
    setOn(true); setKey(""); setMsg("");
  };
  const disable = async () => {
    try { await window.storage.delete("pz-designer", false); } catch { /* per-browser only */ }
    setOn(false);
  };
  return (
    <details className="mt-10 pt-4 text-sm" style={{ borderTop: "1px solid #34393a" }}>
      <summary className="cursor-pointer" style={{ opacity: 0.8 }}>Settings</summary>
      <div className="mt-3 rounded p-4" style={CARD}>
        <div className="font-bold mb-1" style={{ fontFamily: BODY_HI }}>Designer view {on ? "· on" : "· off"}</div>
        <div className="text-xs mb-3" style={{ opacity: 0.7 }}>Shows scoring detail and authoring tools in the console, in this browser only.</div>
        {on
          ? <button onClick={disable} className="px-3 py-2 rounded text-sm" style={BTN_SECONDARY}>Turn off</button>
          : <div className="flex gap-2 flex-wrap">
              <input type="password" value={key} onChange={(e) => setKey(e.target.value)} onKeyDown={(e) => e.key === "Enter" && enable()}
                placeholder="Designer key" aria-label="Designer key" className="px-3 py-2 rounded" style={{ ...AUTH_INPUT, minWidth: 200 }} />
              <button onClick={enable} className="px-3 py-2 rounded font-bold text-sm" style={BTN_PRIMARY}>Turn on</button>
            </div>}
        {msg && <div className="mt-2 text-sm" role="alert" style={{ color: "#ff8a70" }}>{msg}</div>}
      </div>
    </details>
  );
}

/* Scenario library: cartridges uploaded by professors, shared by all of them.
   A file is parsed and checked in the browser (cartridge.js) and previewed
   before it is saved; hard findings block saving. Only the uploader replaces
   or deletes an entry. Games keep their own copy, so neither touches a game. */
function downloadJson(name, obj) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const fileSafe = (s) => String(s || "scenario").replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 60);

function CartridgePreview({ pending, onSave, onEdit, onCancel, busy }) {
  const { cartridge: c, findings, fileName, replacing } = pending;
  const hard = findings.filter((f) => f.level === "hard");
  const advisory = findings.filter((f) => f.level === "advisory");
  return (
    <div className="mb-4 p-3 rounded" style={{ border: `1px solid ${hard.length ? "#ff8a70" : GOLD}` }}>
      <div className="text-xs mb-1" style={{ opacity: 0.7, fontFamily: MONO_FONT }}>{fileName}{replacing && <> · replaces “{replacing.title}”</>}</div>
      {c.meta?.title && <div className="font-bold mb-1" style={{ fontFamily: BODY_HI }}>{c.meta.title}</div>}
      {!hard.length && <>
        <div className="mb-2 text-xs" style={{ opacity: 0.8 }}>{summarize(c).text} · {c.meta.deadlineMinutes} min clock</div>
        <ScoringNotice s={c} dark compact />
        <div className="mb-2">{c.delegations.map((d) => <span key={d.id} className="inline-block mr-3">{d.flag} {d.name}{d.mediator ? " (mediator)" : ""}</span>)}</div>
        <details className="mb-2 text-xs">
          <summary className="cursor-pointer" style={{ opacity: 0.8 }}>Issues and injects</summary>
          <div className="mt-2" style={{ opacity: 0.85 }}>
            <div className="mb-1"><b>Issues:</b> {c.issues.map((i) => i.short || i.label).join(" · ")}</div>
            <div><b>Injects:</b> {c.injects.length ? c.injects.map((j) => `${j.id} ${j.title}`).join(" · ") : "none"}</div>
          </div>
        </details>
      </>}
      {hard.length > 0 && (
        <div className="mb-2" role="alert" style={{ color: "#ff8a70" }}>
          <div className="font-bold mb-1">Fix {hard.length === 1 ? "this" : `these ${hard.length} problems`} in the file, then upload it again:</div>
          <ul className="list-disc pl-5">{hard.slice(0, 12).map((f, i) => <li key={i}>{f.text}</li>)}</ul>
          {hard.length > 12 && <div>…and {hard.length - 12} more.</div>}
        </div>
      )}
      {advisory.length > 0 && (
        <details className="mb-2 text-xs">
          <summary className="cursor-pointer" style={{ color: "#a07800" }}>{advisory.length} design note{advisory.length === 1 ? "" : "s"} (won't stop the game)</summary>
          <ul className="list-disc pl-5 mt-1" style={{ opacity: 0.85 }}>{advisory.map((f, i) => <li key={i}>{f.text}</li>)}</ul>
        </details>
      )}
      <div className="flex gap-2 flex-wrap">
        {!hard.length && (
          <button onClick={onSave} disabled={busy} aria-busy={busy ? "true" : "false"} className="px-3 py-2 rounded font-bold text-sm" style={BTN_PRIMARY}>
            {replacing ? "Replace in library" : "Save to library"}
          </button>
        )}
        <button onClick={onEdit} disabled={busy} className="px-3 py-2 rounded text-sm" style={BTN_SECONDARY}>{hard.length ? "Fix in editor" : "Open in editor"}</button>
        <button onClick={onCancel} disabled={busy} className="px-3 py-2 rounded text-sm" style={BTN_SECONDARY}>Cancel</button>
      </div>
    </div>
  );
}

const EDITOR_UI = { GOLD, PAPER, CARD, BTN_PRIMARY, BTN_SECONDARY, INPUT: AUTH_INPUT, MONO_FONT, HEAD_FONT, BODY_HI };

function ScenarioLibrary({ me }) {
  const [list, setList] = useState(null);
  const [editing, setEditing] = useState(null); // { initial, replacing, fromChat? }
  const [chatting, setChatting] = useState(false); // AI builder, hands off to the editor
  const [pending, setPending] = useState(null); // { cartridge, findings, fileName, replacing? }
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");

  const load = useCallback(async () => {
    try { setList((await api("GET", "/scenarios")).scenarios); setErr(""); }
    catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const pick = async (file, replacing = null) => {
    setErr(""); setDone(""); setPending(null);
    if (!file) return;
    try { setPending({ ...(await readCartridgeFile(file)), fileName: file.name, replacing }); }
    catch (e) { setErr(`${file.name}: ${e.message}`); }
  };
  const fileInput = (onFile, labelText, primary) => (
    <label className="px-3 py-2 rounded text-sm cursor-pointer inline-block" style={primary ? { ...BTN_PRIMARY, fontWeight: 700 } : BTN_SECONDARY}>
      {labelText}
      <input type="file" accept=".js,.json,application/json,text/javascript" className="hidden" style={{ display: "none" }}
        onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; onFile(f); }} />
    </label>
  );

  const save = async () => {
    setBusy("save"); setErr("");
    try {
      const r = pending.replacing
        ? await api("PUT", `/scenarios/${encodeURIComponent(pending.replacing.scenarioId)}`, { body: pending.cartridge })
        : await api("POST", "/scenarios", { body: pending.cartridge });
      setDone(`“${r.scenario.title}” is ${pending.replacing ? "updated" : "in the library"}. Choose it under New game.${pending.replacing ? " Games already created keep the version they started with." : ""}`);
      setPending(null);
      load();
    } catch (e) { setErr(e.message); }
    setBusy("");
  };
  const download = async (x) => {
    setBusy(x.scenarioId); setErr("");
    try { const { body } = await api("GET", `/scenarios/${encodeURIComponent(x.scenarioId)}`); downloadJson(`${fileSafe(body.meta?.id || x.title)}.json`, body); }
    catch (e) { setErr(e.message); }
    setBusy("");
  };
  // Edit your own entry in place, or start from a copy of anyone's.
  const openEditor = async (x, asCopy) => {
    setBusy(x.scenarioId); setErr(""); setDone(""); setPending(null);
    try {
      const { body } = await api("GET", `/scenarios/${encodeURIComponent(x.scenarioId)}`);
      const initial = normalizeCartridge(body);
      if (asCopy) initial.meta = { ...initial.meta, title: `COPY OF ${initial.meta.title}` };
      setEditing({ initial, replacing: asCopy ? null : x });
    } catch (e) { setErr(e.message); }
    setBusy("");
  };
  const saved = (sc, replaced) => {
    if (editing?.fromChat) clearChat(); // finished: the next chat starts fresh
    setEditing(null);
    setDone(`“${sc.title}” is ${replaced ? "updated" : "in the library"}. Choose it under New game.${replaced ? " Games already created keep the version they started with." : ""}`);
    load();
  };

  const remove = async (x) => {
    if (!window.confirm(`Delete “${x.title}” from the library? Games already created from it keep working.`)) return;
    setBusy(x.scenarioId); setErr(""); setDone("");
    try { await api("DELETE", `/scenarios/${encodeURIComponent(x.scenarioId)}`); load(); }
    catch (e) { setErr(e.message); }
    setBusy("");
  };

  return (
    <details className="mt-10 pt-4 text-sm" style={{ borderTop: "1px solid #34393a" }}>
      <summary className="cursor-pointer" style={{ opacity: 0.8 }}>Scenarios (build with AI or upload)</summary>
      <div className="mt-3 rounded p-4" style={CARD}>
        {editing ? (
          <ScenarioEditor key={editing.replacing?.scenarioId || "new"} initial={editing.initial} replacing={editing.replacing} ui={EDITOR_UI}
            onSaved={saved} onCancel={() => setEditing(null)} />
        ) : chatting ? (
          /* The AI builder drafts the cartridge, then hands it to the editor —
             it never saves on its own, so a professor reviews it first. */
          <ScenarioChat ui={EDITOR_UI} onCancel={() => setChatting(false)}
            onBuilt={(cartridge) => { setChatting(false); setDone(""); setPending(null); setEditing({ initial: cartridge, replacing: null, fromChat: true }); }} />
        ) : <>
        <div className="flex items-center gap-3 flex-wrap mb-3">
          <button onClick={() => { setDone(""); setPending(null); setChatting(true); }}
            className="px-3 py-2 rounded text-sm font-bold" style={BTN_PRIMARY}>Build with AI</button>
          <button onClick={() => { setDone(""); setPending(null); setEditing({ initial: blankCartridge(SCENARIO), replacing: null }); }}
            className="px-3 py-2 rounded text-sm" style={BTN_SECONDARY}>New scenario</button>
          {fileInput((f) => pick(f), "Upload cartridge", false)}
          <button onClick={() => downloadJson("template.json", normalizeCartridge(SCENARIO))} className="px-3 py-2 rounded text-sm" style={BTN_SECONDARY}>Download template</button>
          <span className="text-xs" style={{ opacity: 0.7 }}>Describe your game and answer a few questions to have AI draft it, start from a blank one in the editor, or upload a .js cartridge (like islamabad_scenario.js) or .json. Every professor can use what you save.</span>
        </div>
        {pending && <CartridgePreview pending={pending} busy={busy === "save"} onSave={save} onCancel={() => setPending(null)}
          onEdit={() => { setEditing({ initial: pending.cartridge, replacing: pending.replacing }); setPending(null); }} />}
        {done && <div className="mb-3 p-3 rounded" role="status" style={{ border: `1px solid ${GOLD}` }}>{done}</div>}
        {err && <div className="mb-3 text-sm" role="alert" style={{ color: "#ff8a70" }}>{err}</div>}
        {list === null && !err && <div style={{ opacity: 0.7 }}>Loading…</div>}
        {list && list.length === 0 && <div style={{ opacity: 0.75 }}>No scenarios yet. Build or upload one to start games from it.</div>}
        <div className="flex flex-col gap-3">
          {(list || []).map((x) => {
            const mine = x.ownerId === me.userId;
            return (
              <div key={x.scenarioId} className="flex items-center gap-2 flex-wrap">
                <div className="flex-1" style={{ minWidth: 200 }}>
                  <div className="font-bold" style={{ fontFamily: BODY_HI }}>{x.title}</div>
                  <div className="text-xs" style={{ opacity: 0.7 }}>
                    {x.summary?.mode && GAME_MODES[x.summary.mode] && <>{GAME_MODES[x.summary.mode].name}{GAME_MODES[x.summary.mode].implemented ? "" : " (not scored yet)"} · </>}
                    {(x.summary?.delegations || []).map((d) => d.flag).join(" ")} {x.summary?.delegations?.length} delegations · {x.summary?.issues} issues · {x.summary?.injects} injects
                    {" · "}{mine ? "uploaded by you" : `by ${x.ownerName}`} {shortDate(x.updatedAt)}
                  </div>
                </div>
                {mine && <button onClick={() => openEditor(x, false)} disabled={busy === x.scenarioId} className="px-2 py-1 rounded text-xs" style={BTN_SECONDARY}>Edit</button>}
                <button onClick={() => openEditor(x, true)} disabled={busy === x.scenarioId} className="px-2 py-1 rounded text-xs" style={BTN_SECONDARY}>Copy</button>
                <button onClick={() => download(x)} disabled={busy === x.scenarioId} className="px-2 py-1 rounded text-xs" style={BTN_SECONDARY}>Download</button>
                {mine && fileInput((f) => pick(f, x), "Replace", false)}
                {mine && <button onClick={() => remove(x)} disabled={busy === x.scenarioId} className="px-2 py-1 rounded text-xs" style={BTN_SECONDARY}>Delete</button>}
              </div>
            );
          })}
        </div>
        </>}
      </div>
    </details>
  );
}

/* Professors: everyone who signs in with the professor role. Any professor can
   invite by email (they get a link to send) or remove an invited professor;
   professors from the deployment config are fixed. */
const inviteUrl = (email) => `${location.origin}${location.pathname}#invite=${encodeURIComponent(email)}`;
const PROF_STATUS = { active: "SIGNED IN", invited: "INVITED" };

function ProfessorsPanel({ me }) {
  const [list, setList] = useState(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [sent, setSent] = useState(null); // { email, url, copied }

  const load = useCallback(async () => {
    try { setList((await api("GET", "/professors")).professors); setErr(""); }
    catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const copy = async (url) => {
    try { await navigator.clipboard.writeText(url); return true; } catch { return false; }
  };

  const invite = async (e) => {
    e.preventDefault();
    const addr = email.trim();
    if (!addr) { setErr("Type the new professor's email."); return; }
    setBusy("invite"); setErr("");
    try {
      const { professor } = await api("POST", "/professors", { email: addr });
      const url = inviteUrl(professor.email);
      setSent({ email: professor.email, url, copied: await copy(url) });
      setEmail("");
      load();
    } catch (e2) { setErr(e2.message); }
    setBusy("");
  };

  const remove = async (p) => {
    if (!window.confirm(`Remove ${p.email} as a professor? They keep their games but can't create new ones once their session renews (within an hour).`)) return;
    setBusy(p.email); setErr("");
    try { await api("DELETE", `/professors/${encodeURIComponent(p.email)}`); load(); }
    catch (e) { setErr(e.message); }
    setBusy("");
  };

  return (
    <details className="mt-10 pt-4 text-sm" style={{ borderTop: "1px solid #34393a" }}>
      <summary className="cursor-pointer" style={{ opacity: 0.8 }}>Invite or manage professors</summary>
      <div className="mt-3 rounded p-4" style={CARD}>
        <form onSubmit={invite} className="mb-4">
          <div className="text-xs pz-label mb-1" style={{ color: GOLD, fontFamily: MONO_FONT, letterSpacing: "0.08em" }}>INVITE A PROFESSOR</div>
          <div className="flex gap-2 flex-wrap">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colleague@university.edu"
              aria-label="New professor's email" className="flex-1 px-3 py-2 rounded" style={{ ...AUTH_INPUT, minWidth: 200 }} />
            <button type="submit" disabled={busy === "invite"} aria-busy={busy === "invite" ? "true" : "false"}
              className="px-3 py-2 rounded font-bold text-sm" style={BTN_PRIMARY}>Invite</button>
          </div>
        </form>
        {sent && (
          <div className="mb-4 p-3 rounded" role="status" style={{ border: `1px solid ${GOLD}` }}>
            <div className="mb-2">
              <b>{sent.email}</b> can now sign in as a professor. {sent.copied ? "The invite link is copied: " : "Send them this link: "}
              paste it into an email to them.
            </div>
            <div className="flex gap-2 flex-wrap items-center">
              <input readOnly value={sent.url} onFocus={(e) => e.target.select()} aria-label="Invite link"
                className="flex-1 px-2 py-1 rounded text-xs" style={{ ...AUTH_INPUT, fontFamily: MONO_FONT, minWidth: 200 }} />
              <button onClick={async () => setSent({ ...sent, copied: await copy(sent.url) })} className="px-3 py-1 rounded text-sm" style={BTN_SECONDARY}>
                {sent.copied ? "Copied" : "Copy link"}
              </button>
            </div>
            <div className="mt-2 text-xs" style={{ opacity: 0.7 }}>If they already have a student account, they need to sign out and back in.</div>
          </div>
        )}
        {err && <div className="mb-3 text-sm" role="alert" style={{ color: "#ff8a70" }}>{err}</div>}
        {list === null && !err && <div style={{ opacity: 0.7 }}>Loading…</div>}
        <div className="flex flex-col gap-2">
          {(list || []).map((p) => (
            <div key={p.email} className="flex items-center gap-2 flex-wrap">
              <span className="flex-1" style={{ minWidth: 180, wordBreak: "break-all" }}>
                {p.email}
                {p.invitedByName && <span className="text-xs" style={{ opacity: 0.6 }}> · invited by {p.invitedByName} {shortDate(p.invitedAt)}</span>}
              </span>
              <span className="text-xs px-2 py-1 rounded font-bold" style={{ border: "1px solid #5a6061", fontFamily: MONO_FONT }}>
                {p.root ? "ADMIN" : PROF_STATUS[p.status] || p.status.toUpperCase()}
              </span>
              {!p.root && p.email !== (me.email || "").toLowerCase() && (
                <button onClick={() => remove(p)} disabled={busy === p.email} aria-busy={busy === p.email ? "true" : "false"}
                  className="px-2 py-1 rounded text-xs" style={BTN_SECONDARY}>Remove</button>
              )}
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}

/* Signed-in landing page: the professor or student dashboard. */
function AccountHome({ user, notice, onDismiss }) {
  const prof = user.role === "professor";
  return (
    <div className="min-h-screen p-6" style={{ background: DEEP, color: PAPER, fontFamily: BODY_FONT, textAlign: "left" }}>
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
          <Wordmark light h="28px" />
          <div className="flex items-center gap-3 text-sm flex-wrap">
            <span style={{ fontFamily: BODY_HI }}>{user.name}</span>
            <span className="text-xs px-2 py-1 rounded font-bold" style={{ background: prof ? GOLD : CHARCOAL, color: prof ? DEEP : PAPER, fontFamily: MONO_FONT }}>
              {prof ? "PROFESSOR" : "STUDENT"}
            </span>
            <button onClick={signOut} style={AUTH_LINK}>Sign out</button>
          </div>
        </div>
        <GoldRule />
        {notice && (
          <div className="mt-6 p-3 rounded flex items-start gap-3 text-sm" role="status" style={{ background: CHARCOAL, border: `1px solid ${GOLD}` }}>
            <span className="flex-1">{notice}</span>
            <button onClick={onDismiss} aria-label="Dismiss" style={{ ...AUTH_LINK, textDecoration: "none" }}>✕</button>
          </div>
        )}
        {prof ? <ProfessorGames /> : <StudentGames />}
        {prof && <ScenarioLibrary me={user} />}
        {prof && <ProfessorsPanel me={user} />}
        {prof && DESIGNER_HASH && <DesignerSetting />}
      </div>
    </div>
  );
}

/* One mounted game. Keyed by game id by its parent, so polling, timers and
   the AI host all start fresh when a different game is opened. */
function GameRoom({ kind, team, observer, game, onExit }) {
  const sh = useShared(5000);
  if (kind === "projector") return <Projector sh={sh} />;
  if (kind === "facilitator") return <Facilitator sh={sh} game={game} onExit={onExit} />;
  return <TeamView team={team} sh={sh} observer={!!observer} />;
}

function GameMessage({ title, message, onLeave }) {
  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: DEEP, fontFamily: BODY_FONT }}>
      <div className="w-full max-w-sm text-center" style={{ color: PAPER }}>
        <div className="mb-6"><Wordmark light h="36px" /></div>
        {title && <h1 className="text-lg font-bold mb-3" style={{ color: PAPER, fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>{title.toUpperCase()}</h1>}
        <div className="text-sm mb-6" style={{ opacity: 0.85 }}>{message}</div>
        {onLeave && <button onClick={onLeave} className="text-sm" style={AUTH_LINK}>Back to your account</button>}
      </div>
    </div>
  );
}

/* Opens game `gameId` for the signed-in user: the owner gets the facilitator
   console (or the projector with ?view=projector), a student gets their
   assigned delegation. Shared storage is pointed at this game's document
   before the room mounts. A student still waiting for a seat is re-checked
   every few seconds. */
function GameEntry({ gameId, view, onLeave }) {
  const [state, setState] = useState({ phase: "loading" });
  const onLeaveRef = React.useRef(onLeave);
  useEffect(() => { onLeaveRef.current = onLeave; });

  useEffect(() => {
    let alive = true, timer = null, inRoom = false;
    const load = async () => {
      try {
        const { game, membership, scenario } = await api("GET", `/games/${encodeURIComponent(gameId)}`);
        if (!alive) return;
        // The game's own cartridge copy; games from before the library run the built-in template.
        if (scenario) applyScenario(scenario, `game:${gameId}`);
        else applyScenario(SCENARIO, BUILTIN);
        const owner = game.ownerId === membership.userId;
        // A student who was playing when the professor paused or ended goes home with a notice.
        if (!owner && inRoom && (game.status === "paused" || game.status === "completed")) {
          onLeaveRef.current(game.status === "paused"
            ? `Your professor paused "${game.title}" for next class. Your work is saved; you'll be able to rejoin once they resume it.`
            : `"${game.title}" has ended. You can view the results from your games.`);
          return;
        }
        let room = null, wait = null;
        if (owner) room = { kind: view === "projector" ? "projector" : "facilitator" };
        else if (game.status === "paused") wait = "This game is paused. Your professor will resume it.";
        else if (!membership.delegation) wait = game.status === "completed"
          ? "This game has ended. You weren't assigned a delegation, so there are no results to show."
          : "You're in. Waiting for your professor to assign your delegation.";
        else if (membership.delegation === "observer") room = { kind: "projector" };
        // A finished game opens read-only: the delegation's screen in observer mode.
        else if (TEAMS.includes(membership.delegation)) room = { kind: "team", team: membership.delegation, observer: game.status === "completed" };
        else wait = `Your delegation "${membership.delegation}" isn't part of this scenario. Ask your professor to reassign you.`;
        inRoom = !!room;
        if (room) {
          if (getActiveGame() !== gameId) { setActiveGame(gameId); resetDocState(); }
          setGameDeadline(game.setup?.minutes);
          // Same seat as before: keep the mounted room (no remount, no lost drafts).
          setState((prev) => (prev.phase === "room" && prev.room.kind === room.kind && prev.room.team === room.team && !!prev.room.observer === !!room.observer
            ? prev : { phase: "room", room, game }));
          // Students keep following their seat: reassigned, made observer, or unassigned.
          if (!owner) timer = setTimeout(load, 10000);
        } else {
          setState({ phase: "wait", message: wait, game });
          timer = setTimeout(load, 5000);
        }
      } catch (e) {
        if (!alive) return;
        // A blip while already playing shouldn't throw the student out; try again.
        if (inRoom && e.status !== 404) { timer = setTimeout(load, 10000); return; }
        setState({ phase: "error", message: e.message });
      }
    };
    load();
    return () => { alive = false; clearTimeout(timer); };
  }, [gameId, view]);

  // Leaving the game (or switching to another) detaches storage from it.
  useEffect(() => () => { setActiveGame(null); resetDocState(); applyScenario(SCENARIO, BUILTIN); setGameDeadline(null); }, [gameId]);

  if (state.phase === "loading") return <GameMessage message="Opening the game…" />;
  if (state.phase === "error") return <GameMessage title="Can't open this game" message={state.message} onLeave={onLeave} />;
  if (state.phase === "wait") return <GameMessage title={state.game.title} message={state.message} onLeave={onLeave} />;
  return <GameRoom key={`${gameId}:${state.room.kind}:${state.room.team || ""}:${state.room.observer ? "ro" : "rw"}`} {...state.room} game={state.game} onExit={onLeave} />;
}

/* ?game=<id>[&view=projector] in the address bar is the open game, so a
   refresh mid-class lands back in it and Back returns to the account page. */
const readRoute = () => {
  const q = new URLSearchParams(location.search);
  return { gameId: q.get("game"), view: q.get("view") };
};
function openGame(gameId, view) {
  const q = new URLSearchParams(location.search);
  q.delete("game"); q.delete("view");
  if (gameId) q.set("game", gameId);
  if (gameId && view) q.set("view", view);
  const qs = q.toString();
  history.pushState(null, "", `${location.pathname}${qs ? `?${qs}` : ""}`);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export default function App() {
  useGlobalSetup();
  const [user, setUser] = useState(currentUser);
  const [route, setRoute] = useState(readRoute);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const onPop = () => setRoute(readRoute());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Sign-out (or an expired refresh token) anywhere returns to the login screen.
  useEffect(() => onAuthChange(() => setUser(currentUser())), []);

  if (!user) return <Login onSignedIn={setUser} />;
  if (route.gameId) {
    const leave = (msg) => { setNotice(typeof msg === "string" ? msg : ""); openGame(null); };
    return <GameEntry key={route.gameId} gameId={route.gameId} view={route.view} onLeave={leave} />;
  }
  return <AccountHome user={user} notice={notice} onDismiss={() => setNotice("")} />;
}
