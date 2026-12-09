import React, { useState, useEffect, useCallback } from "react";
import { currentUser, onAuthChange, signOut } from "./auth.js";
import { api, API_CONFIGURED } from "./api.js";
import { setActiveGame, getActiveGame } from "./storage.js";
import { normalizeCartridge, designRules, readCartridgeFile, summarize, blankCartridge, scheduleKind, GAME_MODES, modeOf } from "./cartridge.js";
import {
  S, loadEngine, TEAMS, N_TEAMS, DELEG, MEDIATORS, MATRIX, ISSUES, PRIORITY_W, MAX_SCORE,
  RED_LINE_MODE, TERM_FIELDS, EMPTY_TERMS, DEAL_W_PCT, CRED_W_PCT, MAX_LIVE_DRAFTS, AI_CFG, AI_DEFAULTS,
  issueWeight, issueWeightFor, maxScoreFor, noDealPct, noDealScore, crossedRedLines, complete, shortLabel,
  scoreTerms, dealPct, blendedPct, nameOf, asSubject,
  remainingOf, endorserList, pendingList, leadingProposal,
  AI_CAPS_ALL, aiCapsFor, idealTerms, aiValue, aiReserve, concessionCost, composeAiDraft, worstIssueFor, aiDecide,
} from "./engine.js";
import { channelsFor, appendMsg, newMsg, unreadCount, latestOther, tableKey, dmKey, CHAT_MAX_LEN } from "./chat.js";
import ScenarioEditor from "./ScenarioEditor.jsx";
import ScenarioChat from "./ScenarioChat.jsx";
import { clearChat } from "./builder.js";
import Login from "./Login.jsx";
import Wordmark from "./Wordmark.jsx";
import { FONT, MONO, COLOR, HUE, SECTION_HUE, PRIMARY } from "./theme.js";
import AppHeader from "./AppHeader.jsx";
import { takeJoinWord } from "./pendingJoin.js";
import { appPath } from "./appPath.js";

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
const RED = "#B23A26";
const GREEN = "#2F6F55";        // resolved/positive on light grounds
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

Context: Issuing party: ${nameOf(team)}. Declared posture: ${posture}. Subject: ${subjectLabel}. Current global public mood: ${moodKey}.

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
      ? `${MINISTRY[team].speaker} welcomes the ${nameOf(leadTeam)} text as a serious basis for agreement, and calls on all delegations to move from posturing to signature.`
      : `${MINISTRY[team].speaker} cannot accept the ${nameOf(leadTeam)} text as drafted${worstIss ? `, above all on ${worstIss.label.toLowerCase().replace(/\?$/, "")}` : ""}. A durable agreement will not be built on terms our public cannot defend.`;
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
.pz-sidenav button:not(:disabled):not([aria-current]):hover { box-shadow: none; filter: brightness(0.94); }
@media (min-width: 768px) { .pz-chat-list { width: 13rem; } }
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
/* Redesigned screens: flat controls, and a focus ring that shows on light and dark. */
.ac button, .ac button:not(:disabled):hover, .ac button:not(:disabled):active { box-shadow: none; }
.ac button:not(:disabled):hover { filter: brightness(1.12); }
.ac input:focus-visible, .ac a:focus-visible, .ac button:focus-visible, .ac summary:focus-visible { outline: 2px solid #B23A26; outline-offset: 2px; }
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
const MONO_FONT  = MONO;   // readouts, dispatch lines
const HEAD_FONT  = FONT;   // headings, eyebrows, source tags

/* ---- Shared UI ---- */
const SyncDot = ({ sync, dark }) => (
  <span className="text-xs font-bold" style={{ fontFamily: MONO_FONT,
    color: sync === "ok" ? "#4caf7d" : sync === "fail" ? "#ff8a70" : (dark ? "#999" : "#888") }}>
    {sync === "ok" ? "● SYNC LIVE" : sync === "fail" ? "○ NOT SYNCING — check your connection or sign in again" : "◌ connecting…"}
  </span>
);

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
      style={{ background: PLATE, border: `1px solid ${COLOR.line}` }}>
      <span className="text-sm font-bold truncate" style={{ color: CHARCOAL }}>{FLAGS[team]} {nameOf(team)}</span>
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


/* ================= PROJECTOR ================= */
/* Nobody scrolls a room display, so a projector column that overflows tightens
   itself one step at a time, up to `max`. Whatever `shape` describes (counts,
   window size) changing starts again from the roomy layout. On narrow screens
   the columns grow with their content, so nothing tightens. */
function useFit(shape, max) {
  const ref = React.useRef(null);
  const [fit, setFit] = useState({ shape, level: 0 });
  const level = fit.shape === shape ? fit.level : 0;
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (el && level < max && el.scrollHeight > el.clientHeight + 1) setFit({ shape, level: level + 1 });
  });
  return [ref, level];
}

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
  const live = orderDrafts(props.filter((p) => p.active), endo);
  const adopted = flags.adoptedId ? props.find((p) => p.id === flags.adoptedId) : null;
  const collapsed = flags.collapsed || (!adopted && rem === 0 && clock.endsAt);
  const lead = leadingProposal(props, endo);
  // With no deal, the drafts left on the table score nothing: walk-away values do.
  const noDeal = collapsed && !adopted;
  const board = (adopted || lead || noDeal) && (
    TEAMS.map((t) => ({
      t,
      pct: noDeal ? noDealScore(t, pub.cred[t]) : blendedPct(t, (adopted || lead.p).terms, !!adopted, pub.cred[t]),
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
  const featured = adopted || lead?.p; // whose endorsements are listed seat by seat
  const announcement = liveAnnouncement(ann, now);
  const shape = [window.innerWidth, window.innerHeight, live.length, winOpen, !!announcement, !!adopted, !!collapsed, pub.mood].join("|");
  const [tableRef, tableFit] = useFit(shape, 2);   // 1: short option names, 2: smaller type
  const [boardRef, boardFit] = useFit(shape, 2);   // 1: one combined list, 2: smaller type
  const optionText = (iss, v) => (tableFit > 0 && iss.pillOptions?.[v]) || (iss.options[v] ?? "—");
  const credibility = TEAMS.map((t) => ({ t, val: pub.cred[t] ?? S.scoring.startCred })).sort((a, b) => b.val - a.val);
  const heading = (text) => <h2 style={{ margin: "0 0 0.6em", fontSize: "0.85em", fontWeight: 600, letterSpacing: "0.14em", color: COLOR.gold }}>{text.toUpperCase()}</h2>;
  const quiet = (text) => <div style={{ color: COLOR.onDarkMuted }}>{text}</div>;
  const panel = { background: COLOR.night, borderRadius: 12 };
  const banner = (style, title, detail) => (
    <div className="text-center px-6 py-4" style={style} role="status">
      <div style={{ fontSize: "1.9em", fontWeight: 700 }}>{title}</div>
      {detail && <div>{detail}</div>}
    </div>
  );

  /* Sizes are in em from a root that follows the screen's width and height, so
     the room display scales with the projector. On a wide screen the page is one
     screen tall and each column scrolls by itself: the wire can't push the
     standings out of view. */
  return (
    <div className="min-h-screen lg:h-screen lg:flex lg:flex-col lg:overflow-hidden pz-screen text-left" style={{ background: COLOR.deep, color: COLOR.paper, fontFamily: BODY_FONT, fontSize: "clamp(12px, min(1.1vw, 1.65vh), 24px)", lineHeight: 1.35 }}>
      <header className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 px-6 lg:px-9 py-3" style={{ borderBottom: `3px solid ${COLOR.gold}` }}>
        <div className="flex items-center gap-5">
          <Wordmark light h="2.4em" />
          <div>
            {S.meta.projectorSubtitle !== S.meta.title && <div style={{ fontSize: "0.85em", fontWeight: 600, letterSpacing: "0.14em", color: COLOR.gold }}>{S.meta.projectorSubtitle}</div>}
            <div style={{ fontSize: "1.8em", fontWeight: 700, lineHeight: 1.2 }}>{S.meta.title}</div>
            <SyncDot sync={sh.sync} dark />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-7" style={{ marginLeft: "auto" }}>
          {winOpen && (
            <div className="rounded-xl px-5 py-3" style={{ background: COLOR.gold, color: COLOR.deep, fontWeight: 700, fontSize: "1.15em" }}>
              Press window {pub.window.n} of {TOTAL_WINDOWS} open · <span style={{ fontFamily: MONO_FONT }}>{fmt(winRem)}</span>
            </div>
          )}
          <div className="text-right">
            <div style={{ fontSize: "0.8em", letterSpacing: "0.12em", color: COLOR.onDarkMuted }}>{S.meta.clockLabel}</div>
            <div style={{ fontFamily: MONO_FONT, fontWeight: 700, fontSize: "4em", lineHeight: 1, color: rem < 10 * 60 * 1000 ? "#ff8a70" : COLOR.gold }}>{fmt(rem)}</div>
          </div>
        </div>
      </header>

      {announcement && (
        <div className="text-center px-6 py-3" style={{ background: COLOR.ink, borderBottom: `2px solid ${COLOR.gold}`, fontSize: "1.2em" }}>
          <b className="mr-3" style={{ color: COLOR.gold }}>Gamemaster announcement</b>{announcement.text}
        </div>
      )}
      {adopted && banner({ background: COLOR.gold, color: COLOR.deep }, S.meta.adoptedBanner, `Proposed by ${FLAGS[adopted.team]} ${nameOf(adopted.team)}, endorsed by all delegations`)}
      {collapsed && !adopted && banner({ background: COLOR.red, color: "#fff" }, S.meta.collapseBanner, S.meta.collapseNote)}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)_minmax(0,0.9fr)] lg:grid-rows-[minmax(0,1fr)] lg:flex-1 lg:min-h-0 gap-7 px-6 lg:px-9 py-4">
        <section className="flex flex-col gap-3 lg:overflow-y-auto [&>*]:shrink-0">
          <div>{heading("Diplomatic wire")}</div>
          {wire.length === 0 && quiet("Awaiting the first dispatch…")}
          {wire.map((w, n) => {
            const newest = n === 0, shift = w.kind === "inject" && w.moodShift, bad = w.kind !== "inject" && w.net <= -5;
            const look = shift ? { background: COLOR.red, color: "#fff" } : newest ? { background: COLOR.paper, color: COLOR.ink } : panel;
            const soft = shift ? "#fff" : newest ? COLOR.ink : COLOR.onDarkMuted;
            return (
              <article key={w.id} className="px-5 py-4" style={{ ...look, borderRadius: 12, ...(bad && { border: `2px solid ${COLOR.red}` }) }}>
                <div style={{ fontFamily: MONO_FONT, fontSize: "0.75em", fontWeight: 700, color: shift ? "#fff" : newest ? COLOR.redText : COLOR.onDarkMuted }}>
                  {w.kind === "inject" ? w.tag : `${FLAGS[w.team]} ${MINISTRY[w.team].wire} · ${w.posture.toUpperCase()} · re: ${w.subjectLabel}`}{newest ? " · NEW" : ""}
                </div>
                {w.kind === "inject" ? <>
                  <div className="mt-1" style={{ fontSize: newest ? "1.25em" : "1.05em", fontWeight: 700 }}>{w.title}</div>
                  <div className="mt-1" style={{ fontSize: "0.95em", color: newest || shift ? "inherit" : COLOR.onDarkSoft }}>{w.body}</div>
                  {w.reaction && <div className="mt-1" style={{ fontSize: "0.9em", color: soft }}><b>How it's playing:</b> {w.reaction}</div>}
                </> : <>
                  <div className="mt-1">“{w.text}”</div>
                  <div className="mt-1" style={{ fontSize: "0.9em", fontWeight: 600, color: bad ? (newest ? COLOR.redText : "#ff8a70") : soft }}>{receptionLabel(w.net)}</div>
                </>}
              </article>
            );
          })}
        </section>

        <section ref={tableRef} className={`flex flex-col ${tableFit ? "gap-2" : "gap-3"} lg:overflow-y-auto [&>*]:shrink-0`} style={{ minWidth: 0, fontSize: tableFit > 1 ? "0.85em" : undefined }}>
          {!HIDE_INTL_MOOD && <MoodPanel moodKey={pub.mood} />}
          <div>{heading("Proposals on the table")}</div>
          {live.length === 0 && quiet("No proposals tabled yet.")}
          {live.length > 0 && (
            <div className="px-4 pb-2 overflow-x-auto" style={panel}>
              <table className="w-full" style={{ borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ verticalAlign: "top" }}>
                    <th scope="col" className="text-left px-2 py-3" style={{ fontSize: "0.8em", color: COLOR.onDarkMuted, width: "18%" }}>Issue</th>
                    {live.map((p) => {
                      const es = endorserList(endo, p.id), pend = pendingList(endo, p.id);
                      const leading = featured?.id === p.id;
                      return (
                        <th key={p.id} scope="col" className="text-left px-2 py-3" style={{ borderTop: `3px solid ${leading ? COLOR.gold : "transparent"}` }}>
                          <div style={{ fontSize: "0.95em" }}>{FLAGS[p.team]} {nameOf(p.team)} draft</div>
                          <div style={{ fontSize: "0.85em", color: leading ? COLOR.gold : COLOR.onDarkMuted }}>
                            {es.length + 1} of {N_TEAMS} endorsed{flags.adoptedId === p.id ? " · adopted" : leading ? " · leading" : ""}
                          </div>
                          {pend.length > 0 && <div style={{ fontSize: "0.8em", color: COLOR.goldSoft }}>awaiting reaffirmation: {pend.map((t) => FLAGS[t]).join(" ")}</div>}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {ISSUES.map((iss) => (
                    <tr key={iss.id} style={{ borderTop: "1px solid #3a4142", verticalAlign: "top" }}>
                      <th scope="row" className="text-left px-2 py-2" style={{ fontSize: "0.85em", color: COLOR.onDarkMuted }}>{shortLabel(iss)}</th>
                      {live.map((p) => (
                        <td key={p.id} className="px-2 py-2" style={{ fontWeight: featured?.id === p.id ? 600 : 400, color: featured?.id === p.id ? COLOR.paper : COLOR.onDarkSoft }}>
                          {optionText(iss, p.terms[iss.id])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {featured && (
            <div className="px-5 py-3 flex flex-wrap items-center gap-2" style={panel}>
              <span className="mr-2" style={{ fontSize: "0.9em", fontWeight: 600, color: COLOR.onDarkMuted }}>{FLAGS[featured.team]} {nameOf(featured.team)} draft endorsements</span>
              {TEAMS.map((t) => {
                const yes = t === featured.team || endorserList(endo, featured.id).includes(t);
                const pending = pendingList(endo, featured.id).includes(t);
                return (
                  <span key={t} className="rounded-full px-3 py-1" style={{ fontSize: "0.9em", fontWeight: 600, ...(yes ? { background: COLOR.green, color: "#fff" } : { border: `1px dashed ${pending ? COLOR.gold : COLOR.onDarkMuted}`, color: pending ? COLOR.goldSoft : COLOR.onDarkSoft }) }}>
                    {FLAGS[t]} {nameOf(t)}{yes ? "" : pending ? ", reaffirming" : tableFit ? "" : ", not yet"}
                  </span>
                );
              })}
              {lead && leadSent != null && (
                <div className="w-full flex items-center gap-3 mt-1">
                  <span style={{ fontSize: "0.9em", fontWeight: 600, color: COLOR.onDarkMuted }}>Global public on the leading draft</span>
                  <div className="flex-1 rounded-full overflow-hidden" style={{ height: "0.7em", background: COLOR.red }}>
                    <div className="h-full" style={{ width: `${leadSent}%`, background: COLOR.gold, transition: "width 0.8s" }} />
                  </div>
                  <b style={{ fontFamily: MONO_FONT }}>{leadSent}% support</b>
                </div>
              )}
            </div>
          )}
        </section>

        <section ref={boardRef} className="flex flex-col gap-2 lg:overflow-y-auto [&>*]:shrink-0" style={{ fontSize: boardFit > 1 ? "0.85em" : undefined }}>
          {boardFit === 0 && <>
          <div>{heading("Delegation credibility")}</div>
          <div className="px-4 py-3 flex flex-col gap-2" style={panel}>
            {credibility.map(({ t, val }) => (
              <div key={t}>
                <div className="flex justify-between gap-3" style={{ fontWeight: 600 }}><span>{FLAGS[t]} {nameOf(t)}</span><span style={{ fontFamily: MONO_FONT }}>{val}</span></div>
                <div className="rounded-full overflow-hidden mt-1" style={{ height: "0.5em", background: "#3a4142" }}>
                  <div className="h-full rounded-full" style={{ width: `${val}%`, background: val >= 50 ? COLOR.gold : "#ff8a70", transition: "width 0.8s" }} />
                </div>
              </div>
            ))}
          </div>

          </>}

          <div className={boardFit ? "" : "mt-2"}>{heading(adopted ? "Final standings" : !board && boardFit ? "Delegation credibility" : "Standings")}</div>
          {!board && !boardFit && quiet("Standings appear once a proposal is tabled.")}
          {boardFit > 0 && (
            <div className="flex justify-end gap-3 px-4" style={{ fontSize: "0.8em", color: COLOR.onDarkMuted }}>
              <span>Credibility</span>{board && <span>Score</span>}
            </div>
          )}
          {/* A crowded game: one list carries credibility and rank together. */}
          {!board && boardFit > 0 && (
            <ul className="flex flex-col gap-1 list-none p-0 m-0">
              {credibility.map(({ t, val }) => (
                <li key={t} className="flex justify-between gap-3 rounded-lg px-4 py-0.5" style={{ background: COLOR.ink, fontWeight: 600 }}>
                  <span>{FLAGS[t]} {nameOf(t)}</span><span style={{ fontFamily: MONO_FONT }}>{val}</span>
                </li>
              ))}
            </ul>
          )}
          {board && <>
            <ol className="flex flex-col gap-1 list-none p-0 m-0">
              {board.map((r, n) => (
                <li key={r.t} className={`flex items-center gap-3 rounded-lg px-4 ${boardFit ? "py-0.5" : "py-1"}`} style={{ background: n === 0 ? COLOR.gold : COLOR.ink, color: n === 0 ? COLOR.deep : COLOR.paper }}>
                  <b style={{ fontFamily: MONO_FONT, width: "1.5em" }}>{n + 1}</b>
                  <span className="flex-1" style={{ fontWeight: 600 }}>{FLAGS[r.t]} {nameOf(r.t)}{MEDIATORS.includes(r.t) && <span style={{ fontWeight: 400, fontSize: "0.85em" }}> (mediator)</span>}</span>
                  {boardFit > 0 && <span style={{ fontFamily: MONO_FONT }}>{pub.cred[r.t] ?? S.scoring.startCred}</span>}
                  <b className="text-right" style={{ fontFamily: MONO_FONT, minWidth: "2.5em" }}>{flags.revealed ? r.pct : "—"}</b>
                </li>
              ))}
            </ol>
            <div style={{ fontSize: "0.9em", color: COLOR.onDarkMuted }}>
              {flags.revealed ? `Final = ${DEAL_W_PCT}% ${noDeal ? "walk-away value" : "deal outcome"} + ${CRED_W_PCT}% public credibility.` : "Rank order only. Scores stay sealed until the debrief."}
              {noDeal ? " No deal: based on walk-away values." : !adopted && lead ? " Based on the leading draft." : ""}
            </div>
          </>}
        </section>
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
    <div className="rounded-xl px-5 py-4" style={{ background: flash ? COLOR.red : COLOR.ink, transition: "background 400ms ease", outline: flash ? `3px solid ${COLOR.paper}` : "none" }}>
      <div className="mb-1" style={{ fontSize: "0.85em", fontWeight: 600, letterSpacing: "0.12em", color: flash ? "#fff" : COLOR.gold }}>THE PUBLIC PULSE{flash ? " · JUST CHANGED" : ""}</div>
      <div>{MOODS[moodKey]?.dispatch}</div>
    </div>
  );
}

/* ================= FACILITATOR ================= */
/* ============ PLAYERS (account games) ============
   Join code, the students who joined, and their delegation. Polls the games
   API; assigning a seat lets a waiting student in within a few seconds. */
const OBSERVER = "observer";
/* Where each waiting student goes: one by one to the human-played delegation
   with the fewest players. Returns [userId, delegation] pairs. */
function pickSeats(waiting, humanSeats, countIn) {
  const counts = Object.fromEntries(humanSeats.map((t) => [t, countIn(t)]));
  return waiting.map((m) => {
    const t = humanSeats.reduce((a, b) => (counts[b] < counts[a] ? b : a));
    counts[t] += 1;
    return [m.userId, t];
  });
}
/* Seats every student still waiting for a delegation, so starting the clock
   lets the whole class in. Returns how many were seated. */
async function seatWaiting(game, seats) {
  const { members = [] } = await api("GET", `/games/${encodeURIComponent(game.gameId)}`);
  const list = members.filter((m) => m.userId !== game.ownerId);
  const waiting = list.filter((m) => !m.delegation);
  if (!waiting.length) return 0;
  const humanSeats = TEAMS.filter((t) => seats[t] !== "ai");
  if (!humanSeats.length) throw new Error("every delegation is AI-played");
  for (const [userId, delegation] of pickSeats(waiting, humanSeats, (t) => list.filter((m) => m.delegation === t).length)) {
    await api("POST", `/games/${encodeURIComponent(game.gameId)}/assign`, { userId, delegation });
  }
  return waiting.length;
}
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

  const spread = async () => {
    if (!humanSeats.length) { setErr("Every delegation is AI-played. Switch a seat to Human first."); return; }
    setSpreading(true);
    for (const [userId, t] of pickSeats(waiting, humanSeats, countIn)) await assign(userId, t);
    setSpreading(false);
  };

  return (
    <div className="rounded-xl p-4 sm:p-5 text-sm" style={{ ...CARD, textAlign: "left", borderTop: `6px solid ${HUE.violet.solid}` }}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mb-3">
        <h2 style={H2}>Players <span className="text-xs" style={{ fontWeight: 400, color: COLOR.muted }}>{game.title}</span></h2>
        <div className="flex items-center gap-2">
          <span className="text-xs pz-label" style={{ opacity: 0.7 }}>Join code</span>
          <span className="px-3 py-1 rounded-lg font-bold text-xl" style={{ background: COLOR.deep, color: GOLD, fontFamily: MONO_FONT, letterSpacing: "0.12em" }}>
            {game.code.toUpperCase()}
          </span>
        </div>
        <div className="text-sm" style={{ marginLeft: "auto" }}>
          {members === null ? "Loading players…" : `${list.length} joined`}
          {waiting.length > 0 && <span className="ml-2 px-2 py-0.5 rounded-lg text-xs font-bold" style={{ background: RED, color: PAPER }}>{waiting.length} waiting for a delegation</span>}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-3">
        {TEAMS.map((t) => {
          const n = countIn(t), ai = aiCtl[t] === "ai";
          return (
            <span key={t} className="text-xs px-2 py-1 rounded-lg" style={{ background: COLOR.paper, fontFamily: MONO_FONT, color: !ai && n === 0 ? RED : CHARCOAL }}>
              {FLAGS[t]} {nameOf(t)} · {n} {ai ? "· AI seat" : n === 0 ? "· nobody yet" : ""}
            </span>
          );
        })}
        <span className="text-xs px-2 py-1 rounded-lg" style={{ background: COLOR.paper, fontFamily: MONO_FONT }}>Observers · {countIn(OBSERVER)}</span>
        {waiting.length > 0 && (
          <button onClick={spread} disabled={spreading} aria-busy={spreading ? "true" : "false"}
            className="px-3 py-1 rounded-lg font-bold text-xs" style={{ background: PRIMARY, color: "#fff", fontFamily: BODY_HI }}>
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
              <div key={m.userId} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg" style={{ background: COLOR.paper, border: seat ? "1px solid transparent" : `1px solid ${RED}` }}>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold truncate" style={{ fontFamily: BODY_HI }}>{m.name}</div>
                  <div className="text-xs truncate" style={{ opacity: 0.6 }}>{m.email}</div>
                </div>
                <select value={seat || ""} disabled={m.userId in pendingSeat} aria-label={`Delegation for ${m.name}`}
                  onChange={(e) => assign(m.userId, e.target.value || null)}
                  className="text-sm px-2 py-1 rounded-lg" style={{ ...DASH_INPUT, maxWidth: 170 }}>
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
      style={{ width: "13.5rem", position: "sticky", top: "4.2rem", alignSelf: "flex-start", maxHeight: "calc(100vh - 4.2rem)", overflowY: "auto", padding: "1.25rem 0.75rem", textAlign: "left" }}>
      {groups.map(([label, items]) => {
        const hue = SECTION_HUE[items[0]?.[0]] || HUE.blue;
        return (
        <div key={label} className="mb-4" style={{ borderLeft: `4px solid ${hue.solid}`, paddingLeft: 6 }}>
          <div className="text-xs pz-label mb-1 px-2" style={{ color: hue.text, fontWeight: 700, letterSpacing: "0.12em" }}>{label.toUpperCase()}</div>
          {items.map(([id, text]) => {
            const on = active === id;
            return (
            <button key={id} onClick={() => jump(id)} aria-current={on ? "true" : undefined}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-sm"
              style={{ boxShadow: "none", textAlign: "left", fontFamily: BODY_HI,
                background: on ? hue.solid : hue.soft, color: on ? "#fff" : hue.text, fontWeight: on ? 700 : 600, marginBottom: 3 }}>
              <span>{text}</span>
              {badges && badges[id] ? <span className="px-1.5 rounded-full text-xs font-bold" style={{ background: on ? "#fff" : RED, color: on ? RED : PAPER }}>{badges[id]}</span> : null}
            </button>
            );
          })}
        </div>
        );
      })}
    </nav>
  );
}

const SubHead = ({ children, note }) => (
  <div className="mb-2">
    <h3 style={{ margin: 0, fontSize: "0.9rem", letterSpacing: 0, color: COLOR.ink }}>{children}</h3>
    {note && <div className="text-xs" style={{ color: COLOR.muted }}>{note}</div>}
  </div>
);

/* ---- The three cards at the top of the console: what needs attention now ---- */
const NOW_CARD = "rounded-xl p-4 flex flex-col gap-2";
const cardLabel = (text, color = COLOR.muted) => <div style={{ fontSize: 12, fontWeight: 600, color }}>{text}</div>;

function NextCard({ item, hasSchedule, auto, text, dueIn, busy, onFire, onSkip, onInjects }) {
  const inject = item && scheduleKind(item) === "inject" ? INJECT_LIB.find((x) => x.id === item.inject) : null;
  const shifts = inject?.domesticShift ? Object.entries(inject.domesticShift).map(([t, m]) => `${nameOf(t)} → ${m}`).join(", ") : "";
  return (
    <section className={NOW_CARD} style={CARD}>
      {item ? <>
        {cardLabel(`Next on the schedule · ${dueIn > 0 ? `in ${fmt(dueIn)}` : "due now"}${auto ? "" : " · manual"}`)}
        <div style={{ fontSize: 16, fontWeight: 600 }}>{text}</div>
        {inject?.mood && <div className="text-sm" style={{ color: COLOR.muted }}>Shifts the public mood to {inject.mood}.</div>}
        {shifts && <div className="text-sm" style={{ color: COLOR.goldText }}>Set home mood by hand: {shifts}</div>}
        <div className="flex gap-2 mt-auto pt-1">
          <button onClick={onFire} disabled={busy} className={BTN} style={BTN_PRIMARY}>Fire now</button>
          <button onClick={onSkip} disabled={busy} className={BTN} style={BTN_SECONDARY}>Skip</button>
        </div>
      </> : <>
        {cardLabel(hasSchedule ? "Schedule" : "News")}
        <div style={{ fontSize: 16, fontWeight: 600 }}>{hasSchedule ? "Every scheduled item has run" : "This scenario has no schedule"}</div>
        <button onClick={onInjects} className={`${BTN} self-start mt-auto`} style={BTN_SECONDARY}>Go to news injects</button>
      </>}
    </section>
  );
}

function PressCard({ win, open, left, comms, auto, busy, onOpen, onClose }) {
  const filed = TEAMS.filter((t) => comms.some((c) => c.team === t && c.window === win.n));
  const more = win.n < TOTAL_WINDOWS;
  return (
    <section className={NOW_CARD} style={win.open ? { background: COLOR.goldSoft, border: `1px solid ${COLOR.gold}` } : CARD}>
      {win.open ? <>
        {cardLabel(`Press window ${win.n} of ${TOTAL_WINDOWS} · ${open ? "open" : "time is up"}`, COLOR.goldText)}
        <div className="flex items-baseline gap-2">
          <span style={{ fontFamily: MONO_FONT, fontWeight: 700, fontSize: 28 }}>{fmt(open ? left : 0)}</span>
          <span className="text-sm">left · {filed.length} of {TEAMS.length} filed</span>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {TEAMS.map((t) => (
            <span key={t} className="px-2 py-1 rounded-md" style={{ fontWeight: 600, ...(filed.includes(t) ? { background: COLOR.ink, color: COLOR.paper } : { border: `1px dashed ${COLOR.goldText}`, color: COLOR.goldText }) }}>
              {nameOf(t)}{filed.includes(t) ? "" : ", waiting"}
            </span>
          ))}
        </div>
        <div className="text-sm" style={{ color: COLOR.goldText }}>
          {auto ? "The schedule closes it when time expires." : "Close it yourself when time expires."} Non-filers lose {MISSED_FILING_PENALTY} credibility.
        </div>
        <button onClick={onClose} disabled={busy} className={`${BTN} self-start mt-auto`} style={BTN_PRIMARY}>Close window (penalize non-filers)</button>
      </> : <>
        {cardLabel(`Press windows · ${win.n} of ${TOTAL_WINDOWS} used`)}
        <div style={{ fontSize: 16, fontWeight: 600 }}>{more ? "No window is open" : "All windows have been used"}</div>
        <button onClick={onOpen} disabled={busy || !more} className={`${BTN} self-start mt-auto`} style={BTN_PRIMARY}>Open window {Math.min(win.n + 1, TOTAL_WINDOWS)}</button>
      </>}
    </section>
  );
}

function LeadCard({ props, endo, adoptedId }) {
  const live = props.filter((p) => p.active);
  const draft = (adoptedId && props.find((p) => p.id === adoptedId)) || leadingProposal(props, endo)?.p;
  if (!draft) {
    return (
      <section className={NOW_CARD} style={CARD}>
        {cardLabel("Drafts")}
        <div style={{ fontSize: 16, fontWeight: 600 }}>Nothing on the table yet</div>
      </section>
    );
  }
  const yes = TEAMS.filter((t) => t === draft.team || endorserList(endo, draft.id).includes(t));
  const holding = TEAMS.filter((t) => !yes.includes(t));
  return (
    <section className={NOW_CARD} style={CARD}>
      {cardLabel(adoptedId === draft.id ? "Adopted draft" : `Leading draft · ${live.length} on the table`)}
      <div style={{ fontSize: 16, fontWeight: 600 }}>{FLAGS[draft.team]} Draft by {nameOf(draft.team)}</div>
      <div className="text-sm" style={{ color: COLOR.muted }}>{ISSUES.map((i) => i.options[draft.terms[i.id]]).filter(Boolean).join(" · ")}</div>
      <div className="flex items-center gap-3 mt-auto">
        <div className="flex-1 rounded-full" style={{ height: 10, background: COLOR.line }}>
          <div className="rounded-full" style={{ height: 10, width: `${(yes.length / TEAMS.length) * 100}%`, background: COLOR.green }} />
        </div>
        <span style={{ fontWeight: 600 }}>{yes.length} of {TEAMS.length} endorsed</span>
      </div>
      {holding.length > 0 && <div className="text-sm" style={{ color: COLOR.muted }}>Holding out: {holding.map(nameOf).join(", ")}</div>}
    </section>
  );
}

/* The schedule along the session: filled = done, gold = next. */
const KIND_CODE = { inject: "I", window: "P", announce: "A", note: "N" };
function Timeline({ items, fired, next, minutes, rem, label }) {
  const span = Math.max(minutes, ...items.map((it) => it.at), 1);
  const at = (left) => `${2 + ((span - Math.min(span, Math.max(0, left))) / span) * 96}%`;
  return (
    <div className="mb-3">
      <div className="relative" style={{ height: 58 }}>
        <div className="absolute rounded-full" style={{ left: 0, right: 0, top: 11, height: 4, background: COLOR.line }} />
        <div className="absolute rounded-full" style={{ left: 0, width: at(rem / 60000), top: 11, height: 4, background: COLOR.ink }} />
        {items.map((it) => {
          const done = fired.includes(it.id), isNext = next?.id === it.id;
          return (
            <div key={it.id} className="absolute flex flex-col items-center gap-1.5" style={{ top: 0, left: at(it.at), width: 0 }}>
              <span title={`${it.at}:00 · ${label(it)}`} className="flex shrink-0 items-center justify-center rounded-full" style={{
                width: 26, height: 26, fontFamily: MONO_FONT, fontWeight: 700, fontSize: 11,
                background: done ? COLOR.ink : isNext ? COLOR.gold : COLOR.surface, color: done ? COLOR.paper : COLOR.ink,
                border: `2px solid ${done || isNext ? COLOR.ink : COLOR.field}`,
              }}>{KIND_CODE[scheduleKind(it)]}</span>
              <span style={{ fontSize: 11, color: COLOR.muted, whiteSpace: "nowrap" }}>{it.at}:00</span>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-4 text-xs" style={{ color: COLOR.muted }}>
        <span>I inject</span><span>P press window</span><span>A announcement</span><span>N note</span><span>Filled = done · gold = next</span>
      </div>
    </div>
  );
}

/* Standings and each delegation's state in one table, ordered by final score. */
function DelegationTable({ props, endo, flags, pub, comms, clock, rem, seats, winOpen, awaiting }) {
  const adopted = flags.adoptedId ? props.find((p) => p.id === flags.adoptedId) : null;
  const lead = leadingProposal(props, endo);
  const basis = adopted || lead?.p;
  const collapsed = flags.collapsed || (!adopted && rem === 0 && clock.endsAt);
  const rows = TEAMS.map((t) => {
    const cred = pub.cred[t] ?? S.scoring.startCred;
    const deal = basis ? dealPct(t, basis.terms, !!adopted) : 0;
    const final = collapsed && !adopted
      ? noDealScore(t, cred)
      : basis ? Math.round(S.scoring.dealWeight * deal + S.scoring.credWeight * cred) : 0;
    return { t, cred, deal, final };
  }).sort((a, b) => b.final - a.final || b.cred - a.cred);
  const status = adopted ? `Adopted: ${nameOf(adopted.team)} draft`
    : collapsed ? "Collapsed: no agreement"
    : basis ? `In progress, scored against the leading draft (${nameOf(basis.team)})`
    : "In progress, no drafts tabled";
  const tag = (text, bg, fg) => <span key={text} className="rounded-md px-2 py-0.5 text-xs whitespace-nowrap" style={{ background: bg, color: fg, fontWeight: 600 }}>{text}</span>;
  const statusOf = (t) => {
    const out = [];
    if (adopted) out.push(tag("Adopted", COLOR.greenSoft, COLOR.greenText));
    else if (basis) {
      if (basis.team === t) out.push(tag("Proposer", COLOR.line, COLOR.ink));
      else if (endorserList(endo, basis.id).includes(t)) out.push(tag("Endorsed", COLOR.greenSoft, COLOR.greenText));
      else if (pendingList(endo, basis.id).includes(t)) out.push(tag("Reaffirm", COLOR.goldSoft, COLOR.goldText));
      else out.push(tag("Holding out", COLOR.redSoft, COLOR.redText));
    }
    if (winOpen && !comms.some((c) => c.team === t && c.window === pub.window.n)) out.push(tag("Not filed", COLOR.goldSoft, COLOR.goldText));
    if (awaiting.includes(t)) out.push(tag("Awaiting reply", COLOR.red, "#fff"));
    return out;
  };
  const cell = "px-2 py-2.5";
  return (
    <Panel id="sec-standings" title="Delegations" actions={<span className="text-xs" style={{ color: collapsed && !adopted ? COLOR.redText : COLOR.muted }}>{status}</span>}>
      <div className="overflow-x-auto">
        <table className="w-full text-left" style={{ borderCollapse: "collapse", minWidth: "46rem", fontSize: 13 }}>
          <thead>
            <tr style={{ color: COLOR.muted, fontSize: 12 }}>
              {["Delegation", "Seat", basis ? "Deal score (line = walk-away)" : "Deal score", "Credibility", "Home mood", `Final (${DEAL_W_PCT}/${CRED_W_PCT})`, "Status"].map((h) => <th key={h} scope="col" className={cell}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, n) => {
              const walk = noDealPct(r.t), mood = (pub.domestic || {})[r.t];
              return (
                <tr key={r.t} style={{ borderTop: `1px solid ${COLOR.line}` }}>
                  <th scope="row" className={cell} style={{ fontWeight: 600 }}>
                    <span className="inline-block" style={{ width: "1.6em", color: COLOR.muted, fontFamily: MONO_FONT }}>{n + 1}</span>
                    {FLAGS[r.t]} {nameOf(r.t)}{MEDIATORS.includes(r.t) && <span style={{ fontWeight: 400, color: COLOR.muted }}> (mediator)</span>}
                  </th>
                  <td className={cell} style={{ color: COLOR.muted }}>{seats[r.t] === "ai" ? "AI" : "Human"}</td>
                  <td className={cell}>
                    {basis ? (
                      <div className="flex items-center gap-2">
                        <div className="relative rounded-full" style={{ width: 130, height: 8, background: COLOR.line }}>
                          <div className="rounded-full" style={{ height: 8, width: `${r.deal}%`, background: r.deal > walk ? COLOR.green : COLOR.red }} />
                          {walk > 0 && <div title={`Walk-away ${walk}`} className="absolute" style={{ top: -4, left: `${walk}%`, width: 2, height: 16, background: COLOR.ink }} />}
                        </div>
                        <b style={{ fontFamily: MONO_FONT }}>{r.deal}</b>
                        <span className="text-xs whitespace-nowrap" style={{ color: COLOR.muted }}>{r.deal > walk ? "above" : "at or below"} walk-away</span>
                      </div>
                    ) : "—"}
                  </td>
                  <td className={cell} style={{ fontFamily: MONO_FONT, fontWeight: 700, color: r.cred >= 50 ? COLOR.ink : COLOR.redText }}>{r.cred}</td>
                  <td className={cell}>{domesticOf(r.t) ? mood || "Baseline" : "—"}</td>
                  <td className={cell} style={{ fontFamily: MONO_FONT, fontWeight: 700, fontSize: 15 }}>{basis || collapsed ? r.final : "—"}</td>
                  <td className={cell}><div className="flex flex-wrap gap-1">{statusOf(r.t)}</div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="text-xs mt-2" style={{ color: COLOR.muted }}>Statements filed: {TEAMS.map((t) => `${nameOf(t)} ${comms.filter((c) => c.team === t).length}`).join(" · ")}</div>
      {collapsed && !adopted && (
        <div className="text-xs mt-1" style={{ color: COLOR.redText }}>No deal: each final score counts the delegation's walk-away value in place of a deal score, plus credibility. The credibility column shows who won the public argument; use it in the debrief.</div>
      )}
    </Panel>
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
                : `${a.subject.stance === "for" ? "IN SUPPORT OF" : "AGAINST"} the ${nameOf(a.leadTeam)} draft`;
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
  const [heldOrder, setHeldOrder] = useState(null);
  /* Chat monitor: #table plus every delegation pair, all read-only except the GM's own posts in #table. */
  const chatChans = [{ id: "table", label: "# table", key: tableKey(P) },
    ...TEAMS.flatMap((a, i) => TEAMS.slice(i + 1).map((b) => ({ id: `${a}|${b}`, label: `${FLAGS[a]} ${nameOf(a)} ↔ ${FLAGS[b]} ${nameOf(b)}`, key: dmKey(P, a, b) })))];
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
    try { const said = await fn(); await pull(); note(okMsg || (typeof said === "string" && said) || GM_OK[label] || `✓ ${label} done`); }
    catch (e) { note(e && e.friendly ? e.friendly : `${label}: something went wrong — try again`, "err"); }
    finally { setBusy(""); }
  };
  const clockSet = (c) => sSet(K.clock, c);
  /* Starting the clock also seats students still in the waiting room; a
     failure there is reported but never holds up the clock. */
  const start = async () => {
    let said = "Clock started";
    if (game) {
      try {
        const n = await seatWaiting(game, { ...aiCtl, ...seatLocal });
        if (n) said = `Clock started · ${n} waiting student${n === 1 ? "" : "s"} placed in delegations`;
      } catch (e) { said = `Clock started, but waiting students weren't placed (${e.message}). Use Players to seat them.`; }
    }
    if (!(await runClock())) throw saveFailed();
    return said;
  };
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
  const setCredAbs = (t, value) => act(`cred ${nameOf(t)}`, async () => {
    const v = Math.max(0, Math.min(100, Number(value)));
    if (!Number.isFinite(v)) return;
    await writeDoc((d) => {
      const p = { ...(d[K.pub] || DEFAULT_PUB) };
      p.cred = { ...(p.cred || {}), [t]: v };
      d[K.pub] = p; return d;
    });
  });
  // Endorsement override: force on/off for any team on any draft (GM-attributed).
  const gmEndorse = (t, pid, on) => act(`endorse ${nameOf(t)}`, async () => {
    await opEndorse(t, pid, on, true);
    await sUpdate(K.ann, [], (cur) => [...cur, { ts: Date.now(), gm: true, text: `GM ${on ? "set" : "removed"} ${nameOf(t)} endorsement on draft ${pid}` }], () => true);
  });
  // AI per-seat capability toggle (stored beside seat control under __caps).
  const toggleCap = (t, cap) => act(`cap ${nameOf(t)}`, async () => {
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
  /* Runs the clock and lifts a pause in one write: students' screens unlock
     whichever button starts play (Resume session, or Start in the header or
     the Clock section). */
  const runClock = () => writeDoc((d) => {
    const c = d[K.clock] || DEFAULT_CLOCK; const p = d[K.pub] || DEFAULT_PUB; const f = d[K.flags] || DEFAULT_FLAGS;
    const nowT = Date.now();
    const r = c.running && c.endsAt ? Math.max(0, c.endsAt - nowT) : (c.remainingMs || 0);
    d[K.clock] = { running: true, endsAt: nowT + r, remainingMs: r };
    if (f.paused) {
      if (f.winRemMs != null && p.window.open) d[K.pub] = { ...p, window: { ...p.window, endsAt: nowT + f.winRemMs } };
      d[K.flags] = { ...f, paused: false, pausedAt: null, winRemMs: null };
    }
    return d;
  });
  const resumeSession = () => act("resumeSession", async () => { if (!(await runClock())) throw saveFailed(); });
  // Act-as-delegation failsafe. Substituted actions are logged as GM-attributed.
  const [subTeam, setSubTeam] = useState(TEAMS[0]);
  const [subDraft, setSubDraft] = useState({});
  const [subText, setSubText] = useState("");
  const [subPosture, setSubPosture] = useState(POSTURES[0]);
  const [subSubject, setSubSubject] = useState("SITUATION");
  const gmLog = (text) => sUpdate(K.ann, [], (cur) => [...cur, { ts: Date.now(), gm: true, text }], () => true);
  const subTable = () => act(`table as ${nameOf(subTeam)}`, async () => {
    const r = await opSubmitDraft(subTeam, subDraft);
    if (!r.ok) throw Object.assign(new Error("t"), { friendly: r.reason === "table-full" ? "Table is full." : "Could not table." });
    await gmLog(`GM tabled/amended a draft on behalf of ${nameOf(subTeam)}`);
  });
  const subFile = () => act(`file as ${nameOf(subTeam)}`, async () => {
    if (!pub.window.open) throw Object.assign(new Error("w"), { friendly: "No press window is open." });
    if (subText.trim().length < 20) throw Object.assign(new Error("s"), { friendly: "Statement needs at least 20 characters." });
    await opFileCommunique(subTeam, { posture: subPosture, subject: asSubject(subSubject), subjectLabel: subSubject === "SITUATION" ? "the situation" : `the ${nameOf(subSubject)} delegation`, text: subText.trim().slice(0, 400), moodKey: pub.mood });
    await gmLog(`GM filed a communiqué on behalf of ${nameOf(subTeam)} (window ${pub.window.n})`);
    setSubText("");
  });

  const setDomestic = (t, key) => act(`home mood ${nameOf(t)}`, async () => {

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
        body: `${missed.map(nameOf).join(", ")} declined to comment. Correspondents read the silence as weakness.`, ts: Date.now(),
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
  const navGroups = [
    ["Run", [["sec-now", "Now"], ["sec-clock", "Clock"], schedItems.length ? ["pz-schedule", "Schedule"] : null, ["pz-messages", "Messages"], ["sec-injects", "Injects"]].filter(Boolean)],
    ["Watch", [["sec-standings", "Delegations"], ["pz-injects", "Filings"], ["pz-chat", "Chat monitor"], ["sec-cred", "Mood and credibility"]]],
    ["Manage", [game ? ["sec-players", "Players"] : null, ["sec-seats", "Seats and overrides"], ["sec-end", "End or export"], designer ? ["sec-calibration", "Calibration"] : null].filter(Boolean)],
  ];
  const awaiting = TEAMS.filter((t) => { const th = gmThreads[t] || []; const lt = [...th].reverse().find((m) => m.from === "team"); return lt && !th.some((m) => m.from === "gm" && m.ts > lt.ts); });
  const awaitingN = awaiting.length;
  /* Unanswered threads come first, but nothing moves while a reply is half typed. */
  const drafting = Object.values(gmReplies).some((v) => v.trim());
  const threadOrder = (drafting && heldOrder) || [...awaiting, ...TEAMS.filter((t) => !awaiting.includes(t))];
  const jumpTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="ac min-h-screen" style={{ background: PAPER, color: CHARCOAL, fontFamily: BODY_FONT, fontSize: 14, lineHeight: 1.45, textAlign: "left", colorScheme: "light" }}>
      {gmNote && (
        <div className="fixed left-1/2 z-50 px-4 py-2 rounded-lg font-bold text-sm" role="status"
          style={{ top: 12, transform: "translateX(-50%)", background: gmNote.kind === "err" ? RED : CHARCOAL, color: gmNote.kind === "err" ? PAPER : GOLD, fontFamily: BODY_HI, maxWidth: "90vw" }}>
          {gmNote.kind === "err" ? "✕ " : "✓ "}{gmNote.text}
        </div>
      )}
      {busy && (
        <div className="fixed right-4 z-50 px-3 py-1 rounded-lg text-xs" style={{ top: 12, background: LIGHTGOLD, color: CHARCOAL, fontFamily: MONO_FONT }}>working: {busy}…</div>
      )}
      <header className="sticky top-0 z-30 flex flex-wrap items-center gap-x-5 gap-y-2 px-4 md:px-6 py-2.5"
        style={{ background: COLOR.deep, color: COLOR.paper, borderBottom: `3px solid ${COLOR.gold}` }}>
        <div className="flex items-center gap-2"><Wordmark light h="26px" /><span style={{ color: COLOR.onDarkMuted }}>accord</span></div>
        <span className="text-sm hidden md:inline" style={{ color: COLOR.onDarkMuted }}>{S.meta.title} · facilitator</span>
        <span className="inline-flex flex-wrap items-center gap-3" style={{ marginLeft: "auto" }}>
          {awaitingN > 0 && <button onClick={() => jumpTo("pz-messages")} className="px-2.5 py-1 rounded-full text-xs" style={{ background: COLOR.red, color: "#fff", fontWeight: 600 }}>{awaitingN} awaiting your reply</button>}
          <span title={S.meta.clockLabel} style={{ fontFamily: MONO_FONT, fontWeight: 700, fontSize: 28, lineHeight: 1, color: rem < 600000 ? "#ff8a70" : COLOR.gold }}>{fmt(rem)}</span>
          <span className="px-2.5 py-1 rounded-full text-xs" style={{ fontWeight: 600, background: flags.paused ? COLOR.red : clock.running ? COLOR.green : "#3a4142", color: "#fff" }}>
            {flags.paused ? "Session paused" : clock.running ? "Running" : "Stopped"}</span>
          {flags.paused
            ? <button onClick={resumeSession} disabled={!!busy} className="px-4 py-2 rounded-lg text-sm" style={BTN_GOLD}>Resume session</button>
            : clock.running
              ? <button onClick={pauseSession} disabled={!!busy} className="px-4 py-2 rounded-lg text-sm" style={{ background: COLOR.paper, color: COLOR.deep, fontWeight: 600 }}>Pause session</button>
              : <button onClick={() => act("Start", start)} disabled={!!busy || rem <= 0} className="px-4 py-2 rounded-lg text-sm" style={BTN_GOLD}>Start clock</button>}
          {designer && <button onClick={async () => { try { await window.storage.delete("pz-designer", false); } catch {} setDesigner(false); note("Designer view off on this account. Enter the designer key again to restore it."); }}
              className="px-2 py-1 rounded-lg text-xs" style={{ background: COLOR.surface, color: COLOR.redText }} title="Hide scoring detail on this account">designer view · off</button>}
          <TextSize dark /><SyncDot sync={sh.sync} dark />
        </span>
      </header>
      <div className="lg:flex lg:items-start">
      <SideNav groups={navGroups} badges={{ "pz-messages": awaitingN, "pz-schedule": schedItems.length - schedFired.length > 0 && schedAuto === false ? "manual" : 0 }} />
      <main className="flex-1 flex flex-col gap-5 p-4 md:p-6 lg:pl-2" style={{ minWidth: 0, maxWidth: "82rem" }}>
      <ScoringNotice s={S} />

      <div id="sec-now" className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 17rem), 1fr))" }}>
        <NextCard item={schedNext} hasSchedule={schedItems.length > 0} auto={schedAuto} text={schedNext ? schedText(schedNext) : ""}
          dueIn={schedNext ? rem - schedNext.at * 60000 : 0} busy={!!busy}
          onFire={() => runScheduled(schedNext)} onSkip={() => skipScheduled(schedNext)} onInjects={() => jumpTo("sec-injects")} />
        <PressCard win={pub.window} open={winOpen} left={pub.window.endsAt - now} comms={comms} auto={schedLive} busy={!!busy} onOpen={openWindow} onClose={closeWindow} />
        <LeadCard props={props} endo={endo} adoptedId={flags.adoptedId} />
      </div>

      {game && <div id="sec-players" style={{ "--hue": HUE.violet.solid }}><PlayersPanel game={game} aiCtl={{ ...aiCtl, ...seatLocal }} /></div>}

      <Panel id="sec-clock" title="Clock">
      <div className="flex flex-wrap gap-2">
        {[["Start", start], ["Pause", pause], ["+5 min", () => nudge(5)], ["−5 min", () => nudge(-5)], [`Reset ${deadlineMinutes()}:00`, () => clockSet(DEFAULT_CLOCK)]].map(([l, f]) => (
          <button key={l} onClick={() => act(l, f)} disabled={!!busy}
            className="px-3 py-2 rounded-lg font-bold text-sm" style={{ background: PRIMARY, color: "#fff" }}>{l}</button>
        ))}
      </div>
      </Panel>

      {schedItems.length > 0 && (
        <Panel id="pz-schedule" title="Schedule" actions={
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs" style={{ color: COLOR.muted }}>
              {!schedAuto ? "Fire each item by hand below." : schedLive ? "Running from the clock. Keep this console open in one tab." : "Starts when the clock is running."}
            </span>
            <button onClick={toggleSchedAuto} disabled={!!busy} className="px-3 py-1.5 rounded-lg text-xs font-semibold"
              style={schedAuto ? { background: COLOR.green, color: "#fff" } : chip(false)}>{schedAuto ? "Auto on" : "Auto off"}</button>
          </div>}>
          <Timeline items={schedItems} fired={schedFired} next={schedNext} minutes={deadlineMinutes()} rem={rem} label={schedText} />
              <div className="space-y-1 max-h-80 overflow-y-auto pr-1">
                {schedItems.map((it) => {
                  const kind = scheduleKind(it);
                  const done = schedFired.includes(it.id);
                  const next = !done && schedNext && schedNext.id === it.id;
                  const j = kind === "inject" ? INJECT_LIB.find((x) => x.id === it.inject) : null;
                  const shifts = j && j.domesticShift ? Object.entries(j.domesticShift).map(([t, m]) => `${nameOf(t)} → ${m}`).join(", ") : "";
                  return (
                    <div key={it.id} className="p-2 rounded-lg flex gap-2 items-start text-xs"
                      style={{ background: done ? COLOR.line : next ? LIGHTGOLD : "white", border: `1px solid ${next ? GOLD : LIGHTGOLD}`, opacity: done ? 0.65 : 1 }}>
                      <span className="font-bold shrink-0" style={{ fontFamily: MONO_FONT, width: "3.2em" }}>{it.at}:00</span>
                      <span className="shrink-0 pz-label opacity-70" style={{ fontFamily: MONO_FONT, width: "5.5em" }}>{String(kind || "").toUpperCase()}</span>
                      <span className="flex-1" style={{ textAlign: "left" }}>
                        {schedText(it)}
                        {shifts && <span className="block" style={{ color: COLOR.goldText }}>Set home mood by hand: {shifts}</span>}
                      </span>
                      {done
                        ? <span className="shrink-0 font-bold opacity-70">DONE</span>
                        : <span className="shrink-0 flex gap-1">
                            <button onClick={() => runScheduled(it)} disabled={!!busy} className="px-2 py-0.5 rounded-lg font-bold"
                              style={{ background: PRIMARY, color: "#fff" }}>{next ? "Fire now" : "Fire"}</button>
                            <button onClick={() => skipScheduled(it)} disabled={!!busy} className="px-2 py-0.5 rounded-lg font-bold"
                              style={chip(false)}>Skip</button>
                          </span>}
                    </div>
                  );
                })}
              </div>
        </Panel>
      )}

      <DelegationTable props={props} endo={endo} flags={flags} pub={pub} comms={comms} clock={clock} rem={rem}
        seats={{ ...aiCtl, ...seatLocal }} winOpen={winOpen} awaiting={awaiting} />

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel id="pz-messages" title="Messages to you">
          <div className="text-xs mb-2" style={{ color: COLOR.muted }}>Private, per delegation. Those awaiting a reply come first.</div>
          <div className="flex flex-col gap-2 max-h-80 overflow-y-auto pr-1">
            {/* Ordered with CSS: moving a row in the page would take focus out of its reply box. */}
            {TEAMS.map((t) => {
              const th = gmThreads[t] || [];
              const lastTeamMsg = [...th].reverse().find((m) => m.from === "team");
              const awaiting = lastTeamMsg && !th.some((m) => m.from === "gm" && m.ts > lastTeamMsg.ts);
              return (
                <div key={t} className="shrink-0 p-2 rounded-lg" style={{ order: threadOrder.indexOf(t), background: awaiting ? LIGHTGOLD : "white", border: `1px solid ${COLOR.line}` }}>
                  <div className="text-sm font-bold">{FLAGS[t]} {nameOf(t)} {awaiting && <span style={{ color: RED }}>● awaiting reply</span>}</div>
                  {th.slice(-3).map((m) => (
                    <div key={m.id} className="text-xs py-0.5">
                      <b>{m.from === "gm" ? "You" : nameOf(t)}:</b> {m.text}
                    </div>
                  ))}
                  {th.length === 0 && <div className="text-xs italic opacity-60">No messages.</div>}
                  <div className="flex gap-1 mt-1">
                    <input value={gmReplies[t] || ""} onChange={(e) => { if (!drafting) setHeldOrder(threadOrder); setGmReplies((r) => ({ ...r, [t]: e.target.value.slice(0, 500) })); }}
                      placeholder="Reply…" className="flex-1 px-2 py-1 rounded-lg text-xs" style={DASH_INPUT} />
                    <button onClick={() => replyGm(t)} disabled={!!busy || !(gmReplies[t] || "").trim()}
                      className="px-2 py-1 rounded-lg text-xs font-bold" style={{ background: PRIMARY, color: "#fff" }}>Send</button>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
        <Panel title="Announcement">
          <div className="text-xs mb-2" style={{ color: COLOR.muted }}>Pinned on every screen; not an inject.</div>
          <textarea value={annText} onChange={(e) => setAnnText(e.target.value.slice(0, 300))} rows={2}
            placeholder="e.g. Breakout rooms close in 5 minutes — return to the main hall."
            className="w-full mb-2 px-2 py-1.5 rounded-lg text-sm" style={DASH_INPUT} />
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={postAnnouncement} disabled={!!busy || !annText.trim()} aria-busy={busy === "announce" ? "true" : "false"}
              className="px-4 py-2 rounded-lg font-bold text-sm" style={{ background: PRIMARY, color: "#fff", fontFamily: BODY_HI }}>Post announcement</button>
            <span className="text-xs opacity-70">for</span>
            {[5, 10, 20, 0].map((m) => (
              <button key={m} onClick={() => setAnnMin(m)} className="px-2 py-1 rounded-lg text-xs font-bold"
                style={annMin === m ? chip(true) : chip(false)}>{m === 0 ? "until cleared" : `${m} min`}</button>
            ))}
            <button onClick={clearAnnouncement} disabled={!!busy || !liveAnnouncement(ann, now)} aria-busy={busy === "clearAnnounce" ? "true" : "false"}
              className="px-3 py-2 rounded-lg font-bold text-sm" style={chip(false, true)}>Clear now</button>
          </div>
          {liveAnnouncement(ann, now)
            ? <div className="text-xs italic mt-1 opacity-70">Pinned now: "{liveAnnouncement(ann, now).text}"{liveAnnouncement(ann, now).ttlMs != null ? ` — clears in ${fmt(Math.max(0, liveAnnouncement(ann, now).ts + liveAnnouncement(ann, now).ttlMs - now))}` : " — until cleared"}</div>
            : <div className="text-xs italic mt-1 opacity-70">Nothing pinned.</div>}
        </Panel>
      </div>

      <Panel id="sec-injects" title="News injects">
        <div className="text-xs mb-2" style={{ color: COLOR.muted }}>Some shift the mood automatically.</div>
          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {INJECT_LIB.map((j) => (
              <div key={j.id} className="p-2 rounded-lg flex gap-3 items-start" style={{ background: firedIds.has(j.id) ? LIGHTGOLD : "white", border: `1px solid ${COLOR.line}` }}>
                <button onClick={() => fire(j)} aria-busy={busy === j.id ? "true" : "false"} disabled={!!busy || firedIds.has(j.id)}
                  className="px-2 py-1 rounded-lg text-xs font-bold shrink-0"
                  style={firedIds.has(j.id) ? { background: "#d8d2c4", color: "#6b6b6b" } : { background: PRIMARY, color: "#fff", fontFamily: BODY_HI }}>
                  {firedIds.has(j.id) ? "SENT" : "FIRE"}</button>
                <div>
                  <div className="text-xs tracking-widest pz-label opacity-60" style={{ fontFamily: MONO_FONT }}>
                    <span className="font-bold" style={{ color: CHARCOAL, opacity: 1 }}>{j.id}</span> · {j.tag}{j.mood && ` · MOOD → ${j.mood}`}{firedIds.has(j.id) && " · SENT"}
                  </div>
                  <div className="text-sm font-bold">{j.title}</div>
                  <div className="text-xs opacity-75">{j.body}</div>
                  {j.reaction && <div className="text-xs mt-0.5" style={{ color: COLOR.goldText }}>Reaction: {j.reaction}</div>}
                </div>
              </div>
            ))}
          </div>
        <div className="mt-4"><SubHead>Custom inject</SubHead></div>
          <input value={customTag} onChange={(e) => setCustomTag(e.target.value)} placeholder="Tag (e.g. FLASH)"
            className="w-full mb-2 px-2 py-1.5 rounded-lg text-sm" style={DASH_INPUT} />
          <input value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} placeholder="Headline"
            className="w-full mb-2 px-2 py-1.5 rounded-lg text-sm" style={DASH_INPUT} />
          <textarea value={customBody} onChange={(e) => setCustomBody(e.target.value)} placeholder="Dispatch text" rows={3}
            className="w-full mb-2 px-2 py-1.5 rounded-lg text-sm" style={DASH_INPUT} />
          <button onClick={fireCustom} disabled={!!busy || !customTitle.trim()}
            className="px-4 py-2 rounded-lg font-bold text-sm" style={{ background: PRIMARY, color: "#fff" }}>Send to the wire</button>
      </Panel>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel id="pz-injects" title="Filings">
          <div className="text-xs mb-2" style={{ color: COLOR.muted }}>Newest first{designer ? "; tap one for the scoring detail" : ""}.</div>
<div className="space-y-1 max-h-96 overflow-y-auto text-sm pr-1">
            {[...comms].reverse().map((c) => {
              const ex = c.scored && c.sx ? explainNet(c.sx, c.posture, pub.mood) : null;
              const isOpen = openSx === c.id;
              return (
                <div key={c.id} className="border-b py-1" style={{ borderColor: COLOR.line }}>
                  <div onClick={() => designer && setOpenSx(isOpen ? null : c.id)} style={{ cursor: designer ? "pointer" : "default" }}>
                    <b>{FLAGS[c.team]} {nameOf(c.team)}</b> · W{c.window || "—"} · {c.posture} · re {c.subjectLabel}
                    {c.revisionOf && <b style={{ color: RED }}> (rev)</b>}{c.superseded && <span className="opacity-60"> (superseded)</span>}{c.scored ? <span style={{ fontFamily: MONO_FONT }}>{designer && c.sx ? <> — E{c.sx.e} L{c.sx.l} P{c.sx.p}</> : " —"}{designer && c.sx && c.sx.rel != null && ` R${c.sx.rel}`}{c.sx && c.sx.ad_hominem && (designer ? " ⚠AH" : " ⚠ personal attack")} → net {c.net > 0 ? "+" : ""}{c.net}{c.overridden && " (adjusted)"}</span> : " — scoring…"}
                    <div className="text-xs opacity-70">“{c.text}”</div>
                  </div>
                  {!designer && c.scored && !c.superseded && c.read && <div className="text-xs mt-0.5 opacity-80">{c.read}</div>}
                  {designer && isOpen && c.scored && ex && (
                    <div className="mt-1 p-2 rounded-lg text-xs" style={{ background: LIGHTGOLD }}>
                      {ex.steps.map(([label, note, val], i) => (
                        <div key={i} className="flex justify-between border-b py-0.5" style={{ borderColor: COLOR.line }}>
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
                          placeholder="-10..10" className="w-20 px-1 py-0.5 rounded-lg border" style={DASH_INPUT} />
                        <button onClick={() => applyOverride(c)} disabled={!!busy}
                          className="px-2 py-0.5 rounded-lg font-bold" style={{ background: PRIMARY, color: "#fff" }}>Apply</button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {comms.length === 0 && <div className="opacity-60 italic">No communiqués filed yet.</div>}
          </div>
        </Panel>
        <Panel id="pz-chat" title="Chat monitor">
          <div className="text-xs mb-2" style={{ color: COLOR.muted }}>Read-only; you can post in # table.</div>
            <select value={chatSel} onChange={(e) => setChatSel(e.target.value)} className="w-full px-2 py-1.5 rounded-lg text-sm mb-2" style={DASH_INPUT}>
              {chatChans.map((c) => <option key={c.id} value={c.id}>{c.label} ({(chatLogs[c.key] || []).length})</option>)}
            </select>
            {(() => {
              const c = chatChans.find((x) => x.id === chatSel) || chatChans[0];
              const log = chatLogs[c.key] || [];
              return (
                <div className="space-y-1 max-h-64 overflow-y-auto p-2 rounded-lg" style={{ background: "white", border: `1px solid ${COLOR.line}` }}>
                  {log.length === 0 && <div className="text-xs italic opacity-60">No messages.</div>}
                  {log.map((m) => (
                    <div key={m.id} className="text-xs"><b>{m.from === "gm" ? "You (GM)" : `${FLAGS[m.from] || ""} ${nameOf(m.from)}`}</b> <span className="opacity-60">{new Date(m.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span> {m.text}</div>
                  ))}
                </div>
              );
            })()}
            <div className="flex gap-1 mt-2">
              <input value={chatPost} onChange={(e) => setChatPost(e.target.value.slice(0, CHAT_MAX_LEN))} onKeyDown={(e) => { if (e.key === "Enter") postTable(); }}
                placeholder="Post to # table as the Gamemaster…" className="flex-1 px-2 py-1 rounded-lg text-xs" style={DASH_INPUT} />
              <button onClick={postTable} disabled={!!busy || !chatPost.trim()} className="px-2 py-1 rounded-lg text-xs font-bold" style={{ background: PRIMARY, color: "#fff" }}>Post</button>
            </div>
        </Panel>
      </div>

      <Panel id="sec-cred" title="Public mood and credibility">
        <SubHead note="Players see only the dispatch text, never the label.">Public mood</SubHead>
          <div className="flex flex-wrap gap-2">
            {Object.keys(MOODS).map((m) => (
              <button key={m} onClick={() => setMood(m)} disabled={!!busy}
                className="px-3 py-2 rounded-lg font-bold text-sm"
                style={pub.mood === m ? chip(true) : chip(false)}>
                {m}
              </button>
            ))}
          </div>
          <div className="text-xs italic mt-2 opacity-70">Current dispatch: {MOODS[pub.mood]?.dispatch}{HIDE_INTL_MOOD ? " (hidden from players — they infer it from the wire)" : ""}</div>
          {TEAMS.some((t) => domesticOf(t)) && (
            <>
              <div className="mt-5" />
              <SubHead note={<>Each delegation sees only its own</>}>Domestic audiences</SubHead>
              <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
                {TEAMS.filter((t) => domesticOf(t)).map((t) => {
                  const d = domesticOf(t); const cur = (pub.domestic || {})[t] || "";
                  return (
                    <div key={t} className="p-2 rounded-lg text-xs" style={{ background: PLATE }}>
                      <div className="font-bold mb-1">{FLAGS[t]} {nameOf(t)} — {d.label}</div>
                      <div className="flex flex-wrap gap-1 mb-1">
                        <button onClick={() => setDomestic(t, "")} disabled={!!busy} className="px-2 py-1 rounded-lg font-bold"
                          style={!cur ? chip(true) : chip(false)}>baseline</button>
                        {Object.keys(d.moods || {}).map((k2) => (
                          <button key={k2} onClick={() => setDomestic(t, k2)} disabled={!!busy} className="px-2 py-1 rounded-lg font-bold"
                            style={cur === k2 ? chip(true) : chip(false)}>{k2}</button>
                        ))}
                      </div>
                      <div className="italic opacity-70">{domesticMoodText(t, cur)}</div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        <div className="mt-6"><SubHead note="Set an absolute value; it is logged.">Credibility override</SubHead></div>
          <div className="grid grid-cols-2 gap-1.5 mb-6">
            {TEAMS.map((t) => (
              <div key={t} className="flex items-center gap-2 text-sm">
                <span className="w-28 font-bold truncate" title={nameOf(t)}>{nameOf(t)}</span>
                <input type="number" min="0" max="100" defaultValue={Math.round((pub.cred || {})[t] ?? S.scoring.startCred)}
                  key={`${t}-${Math.round((pub.cred || {})[t] ?? 0)}`}
                  onKeyDown={(e) => { if (e.key === "Enter") setCredAbs(t, e.currentTarget.value); }}
                  onBlur={(e) => { const v = Number(e.currentTarget.value); if (v !== Math.round((pub.cred || {})[t] ?? S.scoring.startCred)) setCredAbs(t, v); }}
                  className="w-16 px-2 py-1 rounded-lg text-sm" style={{ ...DASH_INPUT, fontFamily: MONO_FONT }} />
              </div>
            ))}
          </div>
      </Panel>

      <Panel id="sec-seats" title="Seats and overrides">
        <div className="text-xs mb-2" style={{ color: COLOR.muted }}>Per session — AI seats play by their real matrix and act only while this console is open.</div>
          <div className="grid grid-cols-2 gap-1.5 mb-6">
            {TEAMS.map((t) => (
              <SeatToggle key={t} team={t} value={seatLocal[t] ?? aiCtl[t]} onToggle={() => toggleSeat(t)} />
            ))}
          </div>
          {/* ---- AI capabilities (only shown for seats set to AI) ---- */}
          {TEAMS.some((t) => (seatLocal[t] ?? aiCtl[t]) === "ai") && (
            <div className="mb-6">
              <SubHead note={<>Restrict what an AI seat may do</>}>AI seat capabilities</SubHead>
              {TEAMS.filter((t) => (seatLocal[t] ?? aiCtl[t]) === "ai").map((t) => {
                const caps = aiCapsFor(t, (aiCtl || {}).__caps);
                return (
                  <div key={t} className="flex flex-wrap items-center gap-2 mb-1.5 text-sm">
                    <span className="w-28 font-bold">{nameOf(t)}</span>
                    {["table", "amend", "endorse", "speak"].map((c) => (
                      <button key={c} onClick={() => toggleCap(t, c)} disabled={!!busy}
                        className="px-2 py-1 rounded-lg text-xs font-bold"
                        style={caps[c] ? chip(true) : { ...chip(false), opacity: 0.6 }}>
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
              <SubHead note={<>Force or remove any endorsement; logged. A draft adopts when every other delegation has endorsed it; the author's endorsement is implied</>}>Endorsement override</SubHead>
              {orderDrafts(props.filter((p) => p.active), endo).map((p) => (
                <div key={p.id} className="mb-2 text-xs">
                  <div className="font-bold mb-1">Draft by {nameOf(p.team)} <span className="opacity-60" style={{ fontFamily: MONO_FONT }}>{p.id}</span>
                    {(() => { const lv = props.filter((x) => x.active); const newest = lv.length ? lv.reduce((m, x) => (x.ts > m.ts ? x : m)).id : null; const bd = draftBadge(p, endo, newest);
                      return <span className="ml-2 pz-label" style={{ letterSpacing: "0.12em", color: bd.color }}>{bd.text}</span>; })()}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {TEAMS.filter((t) => t !== p.team).map((t) => {
                      const on = typeof ((endo[p.id] || {})[t]) === "number";
                      return (
                        <button key={t} onClick={() => gmEndorse(t, p.id, !on)} disabled={!!busy}
                          className="px-2 py-1 rounded-lg font-bold"
                          style={on ? { background: GREEN, color: "white" } : chip(false)}>
                          {nameOf(t)}{on ? " ✓" : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
          <SubHead note={<>Failsafe — every action is logged as GM-substituted</>}>Act as delegation</SubHead>
          <div className="p-3 rounded-lg mb-6" style={{ background: "white", border: `1px solid ${COLOR.line}` }}>
            <div className="flex flex-wrap gap-1 mb-3">
              {TEAMS.map((t) => (
                <button key={t} onClick={() => { setSubTeam(t); const mine = props.find((p) => p.team === t && p.active); setSubDraft(mine ? mine.terms : {}); }}
                  className="px-2 py-1 rounded-lg text-xs font-bold"
                  style={subTeam === t ? chip(true) : chip(false)}>{nameOf(t)}</button>
              ))}
            </div>
            <div className="text-xs font-bold tracking-wide opacity-70 mb-1">Table or amend a draft for {nameOf(subTeam)}</div>
            <TermForm terms={subDraft} setTerms={setSubDraft} />
            <button onClick={subTable} disabled={!!busy || !complete(subDraft) || !!flags.adoptedId}
              className="px-3 py-2 rounded-lg font-bold text-sm mb-4" style={{ background: PRIMARY, color: "#fff" }}>
              {props.some((p) => p.team === subTeam && p.active) ? `Amend ${nameOf(subTeam)}'s draft` : `Table for ${nameOf(subTeam)}`}
            </button>
            <div className="text-xs font-bold tracking-wide opacity-70 mb-1">File a statement for {nameOf(subTeam)}</div>
            <div className="flex flex-wrap gap-1 mb-1">
              {POSTURES.map((p) => (
                <button key={p} onClick={() => setSubPosture(p)} className="px-2 py-1 rounded-lg text-xs font-bold"
                  style={subPosture === p ? chip(true) : chip(false)}>{p}</button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1 mb-2">
              {["SITUATION", ...TEAMS.filter((t) => t !== subTeam)].map((sj) => (
                <button key={sj} onClick={() => setSubSubject(sj)} className="px-2 py-1 rounded-lg text-xs"
                  style={subSubject === sj ? chip(true) : chip(false)}>{nameOf(sj)}</button>
              ))}
            </div>
            <textarea value={subText} onChange={(e) => setSubText(e.target.value.slice(0, 400))} rows={3}
              placeholder="Statement text (20–400 characters)"
              className="w-full p-2 rounded-lg text-sm mb-2" style={{ borderColor: COLOR.line }} />
            <button onClick={subFile} disabled={!!busy || !pub.window.open || subText.trim().length < 20}
              className="px-3 py-2 rounded-lg font-bold text-sm" style={{ background: PRIMARY, color: "#fff" }}>
              {pub.window.open ? `File for ${nameOf(subTeam)}` : "No window open"}
            </button>
          </div>
      </Panel>

      <Panel id="sec-end" title="End or export">
      <div className="flex flex-wrap gap-2 mb-6 items-center">
        {game?.status === "completed" ? null : flags.paused
          ? <button onClick={resumeSession} disabled={!!busy} aria-busy={busy === "resumeSession" ? "true" : "false"} className="px-3 py-2 rounded-lg font-bold text-sm" style={{ background: GREEN, color: PAPER }}>▶ Resume session</button>
          : <button onClick={pauseSession} disabled={!!busy} aria-busy={busy === "pauseSession" ? "true" : "false"} className="px-3 py-2 rounded-lg font-bold text-sm" style={{ background: RED, color: PAPER }}>❚❚ Pause session (locks all teams)</button>}
        <button onClick={exportSession} disabled={!!busy} className="px-3 py-2 rounded-lg font-bold text-sm" style={{ background: PRIMARY, color: "#fff", fontFamily: BODY_HI }}>
          Export full session (JSON)
        </button>
        {game && game.status !== "completed" && <>
          <button onClick={pauseForNextClass} disabled={!!busy} aria-busy={busy === "pauseForNextClass" ? "true" : "false"}
            className="px-3 py-2 rounded-lg font-bold text-sm" style={{ background: GOLD, color: CHARCOAL, fontFamily: BODY_HI }}>❚❚ Pause for next class</button>
          <button onClick={() => setConfirmEnd(true)} disabled={!!busy} aria-busy={busy === "endGame" ? "true" : "false"}
            className="px-3 py-2 rounded-lg font-bold text-sm" style={chip(false, true)}>End game</button>
        </>}
        {game?.status === "completed" && <span className="text-sm font-bold" style={{ color: RED }}>This game has ended — results are read-only.</span>}
      </div>
      {game && game.status !== "completed" && flags.paused && (
        <div className="text-sm mb-4 -mt-4" style={{ color: GREEN }}>Students can rejoin now. Press <b>Resume session</b> when everyone is back in.</div>
      )}
      {exportText != null && (
        <div className="p-3 rounded-lg mb-4" style={{ background: PLATE }}>
          <div className="text-xs pz-label mb-2" style={{ opacity: 0.7 }}>SESSION EXPORT · {S.meta.id} · {new Date().toLocaleString()}</div>
          <div className="flex flex-wrap gap-2 mb-2">
            <button onClick={copyExport} className="px-3 py-2 rounded-lg font-bold text-sm" style={{ background: PRIMARY, color: "#fff", fontFamily: BODY_HI }}>Copy to clipboard</button>
            <button onClick={openExportTab} className="px-3 py-2 rounded-lg font-bold text-sm" style={{ background: PRIMARY, color: "#fff", fontFamily: BODY_HI }}>Open in new tab</button>
            <button onClick={() => setExportText(null)} className="px-3 py-2 rounded-lg text-sm" style={chip(false)}>Close</button>
          </div>
          <textarea readOnly value={exportText} onFocus={(e) => e.target.select()} className="w-full text-xs p-2 rounded-lg" rows={6}
            style={{ fontFamily: MONO_FONT, background: "white", color: CHARCOAL, border: 0 }} />
          <div className="text-xs opacity-70 mt-1">Paste into any text file and save it as <b>.json</b>. To play on from it later, choose <b>New game</b> on your dashboard and pick this file.</div>
        </div>
      )}
      <div className="text-xs opacity-70 mb-2" style={{ maxWidth: 520 }}>Pause session is for a short break: it locks every team console and suspends the clock and press window. At the end of class use Pause for next class; the game is saved and resumes from your dashboard. Export keeps a copy for the debrief.</div>
        <div className="mt-4"><SubHead>Game control</SubHead></div>
      <div className="flex flex-wrap gap-2">
        <button onClick={reveal} disabled={!!busy} className="px-3 py-2 rounded-lg font-bold text-sm" style={{ background: PRIMARY, color: "#fff", fontFamily: BODY_HI }}>
          {flags.revealed ? "Hide scores" : "Reveal scores (debrief)"}
        </button>
        {!modeOf(S).implemented && <span className="self-center text-xs" style={{ color: COLOR.goldText }}>Scores are accord rules: not valid for a {modeOf(S).name.toLowerCase()}.</span>}
        <button onClick={collapse} disabled={!!busy || !!flags.adoptedId} className="px-3 py-2 rounded-lg font-bold text-sm" style={{ background: RED, color: PAPER }}>
          Declare collapse
        </button>
        <button onClick={() => setConfirmReset(true)} disabled={!!busy} className="px-3 py-2 rounded-lg font-bold text-sm"
          style={chip(false, true)}>Reset game</button>
        {confirmEnd && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6" style={{ background: "rgba(16,19,20,0.75)" }} onClick={() => setConfirmEnd(false)}>
            <div className="p-5 rounded-lg max-w-md" style={{ background: PAPER, color: CHARCOAL }} onClick={(e) => e.stopPropagation()}>
              <div className="font-bold text-lg mb-2" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.04em" }}>END THIS GAME?</div>
              <div className="text-sm mb-4">The clock stops for good and nobody can make further moves. Students keep read-only access to the results, and the code <b>{game?.code.toUpperCase()}</b> is released. To continue in a later class instead, use <b>Pause for next class</b>.</div>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setConfirmEnd(false)} className="px-3 py-2 rounded-lg font-bold text-sm" style={chip(false)}>Cancel</button>
                <button onClick={() => { setConfirmEnd(false); endGame(); }} className="px-3 py-2 rounded-lg font-bold text-sm" style={{ background: RED, color: PAPER, fontFamily: BODY_HI }}>Yes, end the game</button>
              </div>
            </div>
          </div>
        )}
        {confirmReset && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6" style={{ background: "rgba(16,19,20,0.75)" }} onClick={() => setConfirmReset(false)}>
            <div className="p-5 rounded-lg max-w-md" style={{ background: PAPER, color: CHARCOAL }} onClick={(e) => e.stopPropagation()}>
              <div className="font-bold text-lg mb-2" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.04em" }}>RESET THE WHOLE GAME?</div>
              <div className="text-sm mb-4">Every draft, endorsement, filing, score, inject and message will be erased on every device, and the clock returns to the start. This cannot be undone. If you want to keep a record, export the session first.</div>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setConfirmReset(false)} className="px-3 py-2 rounded-lg font-bold text-sm" style={chip(false)}>Cancel</button>
                <button onClick={() => { setConfirmReset(false); resetAll(true); }} className="px-3 py-2 rounded-lg font-bold text-sm" style={{ background: RED, color: PAPER, fontFamily: BODY_HI }}>Yes, reset everything</button>
              </div>
            </div>
          </div>
        )}
      </div>
      </Panel>

      {INTEGRITY.length > 0 && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer" style={{ color: INTEGRITY.some((f) => f.level === "hard") ? RED : COLOR.goldText }}>
            ◆ Scenario integrity: {INTEGRITY.filter((f) => f.level === "hard").length} hard, {INTEGRITY.filter((f) => f.level === "advisory").length} advisory — cartridge checks, for authoring; open to read
          </summary>
          <div className="mt-1 space-y-0.5 max-h-40 overflow-y-auto">
            {INTEGRITY.map((f, i) => (
              <div key={i}><b style={{ color: f.level === "hard" ? RED : COLOR.goldText }}>{f.level.toUpperCase()}</b> — {f.text}</div>
            ))}
          </div>
        </details>
      )}
      {designer && <details id="sec-calibration" className="mt-6">
        <summary className="cursor-pointer font-bold tracking-wide" style={{ fontFamily: HEAD_FONT, letterSpacing: "0.06em" }}>CALIBRATION LAB & TEST BENCH <span className="font-normal text-xs opacity-60">(authoring tools; not used during play)</span></summary>
        <div className="mt-2">
          <SubHead note={<>Tap a filing to see the full scoring math</>}>Calibration lab</SubHead>
          <div className="text-xs mb-2 opacity-70">Current mood <b>{pub.mood}</b> — weights E×{MOODS[pub.mood]?.we} L×{MOODS[pub.mood]?.wl} P×{MOODS[pub.mood]?.wp}
            {MOODS[pub.mood]?.favored.length ? ` \u00b7 favors ${MOODS[pub.mood].favored.join(", ")}` : ""}
            {MOODS[pub.mood]?.penalized.length ? ` \u00b7 penalizes ${MOODS[pub.mood].penalized.join(", ")}` : ""}</div>
          
          <SubHead note={<>Scores a sample — affects nothing</>}>Test bench</SubHead>
          <textarea value={benchText} onChange={(e) => setBenchText(e.target.value.slice(0, 400))} rows={3}
            placeholder="Paste or write a sample statement…"
            className="w-full mb-1 px-2 py-1.5 rounded-lg text-sm" style={DASH_INPUT} />
          <div className="flex flex-wrap gap-1 mb-2">
            {POSTURES.map((p) => (
              <button key={p} onClick={() => setBenchPosture(p)}
                className="px-2 py-1 rounded-lg text-xs font-bold"
                style={benchPosture === p ? chip(true) : chip(false)}>{p}</button>
            ))}
          </div>
          <button onClick={runBench} disabled={!!busy || benchText.trim().length < 10}
            className="px-4 py-2 rounded-lg font-bold text-sm" style={{ background: PRIMARY, color: "#fff", fontFamily: BODY_HI }}>Score sample</button>
          {benchResult && (
            <div className="mt-2 p-2 rounded-lg text-xs" style={{ background: LIGHTGOLD }}>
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

          <SubHead note={<>{exemplars.length}/8 — sent with every future scoring call</>}>Calibration examples</SubHead>
          <div className="text-xs opacity-70 mb-2">Grade a statement yourself; the scorer is instructed to match your standard. Persists across games.</div>
          <textarea value={exForm.text} onChange={(e) => setExForm({ ...exForm, text: e.target.value.slice(0, 400) })} rows={2}
            placeholder="Statement text…" className="w-full mb-1 px-2 py-1.5 rounded-lg text-sm" style={DASH_INPUT} />
          <div className="flex gap-2 items-center mb-1 text-xs">
            {["e", "l", "p"].map((k) => (
              <label key={k} className="flex items-center gap-1">
                <b>{k.toUpperCase()}</b>
                <select value={exForm[k]} onChange={(e) => setExForm({ ...exForm, [k]: e.target.value })}
                  className="px-1 py-0.5 rounded-lg border" style={DASH_INPUT}>
                  {[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            ))}
            <label className="flex items-center gap-1"><input type="checkbox" checked={exForm.ad}
              onChange={(e) => setExForm({ ...exForm, ad: e.target.checked })} /> ad hominem</label>
          </div>
          <input value={exForm.note} onChange={(e) => setExForm({ ...exForm, note: e.target.value.slice(0, 200) })}
            placeholder="Why you graded it this way (optional but helps)"
            className="w-full mb-2 px-2 py-1.5 rounded-lg text-sm" style={DASH_INPUT} />
          <button onClick={addExemplar} disabled={!!busy || exForm.text.trim().length < 10}
            className="px-4 py-2 rounded-lg font-bold text-sm" style={{ background: PRIMARY, color: "#fff" }}>Add calibration example</button>
          <div className="mt-2 space-y-1 max-h-40 overflow-y-auto">
            {exemplars.map((x) => (
              <div key={x.id} className="text-xs p-1.5 rounded-lg flex justify-between gap-2" style={{ background: "white", border: `1px solid ${COLOR.line}` }}>
                <span><b style={{ fontFamily: MONO_FONT }}>E{x.e} L{x.l} P{x.p}{x.ad ? " ⚠" : ""}</b> “{x.text.slice(0, 70)}{x.text.length > 70 ? "…" : ""}”</span>
                <button onClick={() => dropExemplar(x.id)} className="font-bold shrink-0" style={{ color: RED }}>remove</button>
              </div>
            ))}
          </div>
        </div>
      </details>}
      </main>
      </div>
    </div>
  );
}

/* ================= TEAM ================= */
function TermForm({ terms, setTerms }) {
  const Seg = ({ label, opts, val, onPick }) => (
    <div className="mb-3">
      <Eyebrow>{label}</Eyebrow>
      <div className="flex flex-wrap gap-1.5">
        {opts.map((o, i) => (
          <button key={o} onClick={() => onPick(i)} aria-pressed={val === i}
            className={`${CHIP} text-left`} style={chip(val === i)}>{o}</button>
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
  const who = (m) => (m.from === "gm" ? "Gamemaster" : m.from === "team" || m.from === me ? "You" : `${FLAGS[m.from] || ""} ${nameOf(m.from)}`.trim());
  const mine = (m) => m.from === "team" || m.from === me;
  const hhmm = (ts) => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const blurb = active.kind === "channel" ? "Everyone at the table and the Gamemaster can read this channel."
    : active.kind === "gm" ? "A private line to the Gamemaster for rules questions and in-game requests. No delegation can see it."
    : `Private between you and ${active.label}. The Gamemaster can monitor it.`;
  const title = active.kind === "channel" ? "# table" : active.kind === "gm" ? "Gamemaster" : `${FLAGS[active.with] || ""} ${active.label}`.trim();
  const canSend = canAct && text.trim().length > 0 && !busy;
  return (
    <div className="md:flex md:gap-4 md:items-stretch">
      <div className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible mb-3 md:mb-0 md:shrink-0 pz-chat-list">
        {chans.map((c) => {
          const n = unreadOf(c);
          const on = c.id === active.id;
          return (
            <button key={c.id} onClick={() => setChanId(c.id)} aria-current={on ? "true" : undefined}
              className="flex shrink-0 items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm whitespace-nowrap"
              style={{ ...chip(on), fontWeight: n ? 700 : 500, textAlign: "left" }}>
              <span>{c.kind === "channel" ? "# table" : c.kind === "gm" ? "◆ Gamemaster" : `${FLAGS[c.with] || ""} ${c.label}`}</span>
              {n ? <span className="px-1.5 rounded-full text-xs font-bold" style={{ background: RED, color: PAPER }}>{n}</span> : null}
            </button>
          );
        })}
      </div>
      <div className="flex-1 flex flex-col" style={{ minWidth: 0 }}>
        <div className="font-bold">{title}</div>
        <div className="text-xs opacity-70 mb-2">{blurb}</div>
        <div className="rounded p-2 space-y-2 overflow-y-auto" style={{ background: "#fff", border: `1px solid ${COLOR.line}`, height: "min(55vh, 32rem)" }}>
          {msgs.length === 0 && <div className="opacity-60 italic text-sm p-2">No messages yet. Say something.</div>}
          {msgs.map((m) => (
            <div key={m.id} className={`flex ${mine(m) ? "justify-end" : ""}`}>
              <div className="px-3 py-1.5 rounded text-sm" style={{ maxWidth: "80%", background: m.from === "gm" ? COLOR.ink : mine(m) ? COLOR.goldSoft : COLOR.paper, color: m.from === "gm" ? COLOR.paper : COLOR.ink }}>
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
            className="flex-1 px-3 py-2 rounded-lg text-sm" style={DASH_INPUT} />
          <button onClick={send} disabled={!canSend} className={BTN} style={BTN_PRIMARY}>Send</button>
        </div>
      </div>
    </div>
  );
}

/* How a delegation feels about one option, for colouring draft terms. Private:
   only that delegation's own screen uses it. */
const PREFERENCE = {
  best: { bg: COLOR.greenText, fg: "#fff" },
  good: { bg: COLOR.greenSoft, fg: COLOR.greenText },
  fair: { bg: COLOR.goldSoft, fg: COLOR.goldText },
  bad: { bg: COLOR.redSoft, fg: COLOR.redText },
};
function preference(team, iss, v) {
  if (DELEG[team].redLines?.[iss.id]?.includes(v)) return { ...PREFERENCE.bad, short: "Red", text: "Your red line" };
  const cell = S.matrix[team][iss.id];
  if (iss.type !== "ranked") {
    return v === cell ? { ...PREFERENCE.best, short: "Yes", text: "Your position" } : { ...PREFERENCE.bad, short: "No", text: "Not your position" };
  }
  const rank = cell[v], last = iss.options.length;
  const nth = `${rank}${["th", "st", "nd", "rd"][rank % 100 > 10 && rank % 100 < 14 ? 0 : rank % 10] || "th"}`;
  const tone = rank === 1 ? PREFERENCE.best : rank === last ? PREFERENCE.bad : rank === 2 ? PREFERENCE.good : PREFERENCE.fair;
  return { ...tone, short: nth, text: rank === last ? "Your last choice" : `Your ${nth} choice` };
}
const LEGEND = [["best", "your 1st choice"], ["good", "2nd"], ["fair", "in between"], ["bad", "last choice or red line"]];

/* A selectable option button: terms, postures, subjects. */
const chip = (on, danger) => (on
  ? { background: danger ? COLOR.red : COLOR.ink, color: danger ? "#fff" : COLOR.gold, border: `1px solid ${danger ? COLOR.red : COLOR.ink}` }
  : { background: "#fff", color: danger ? COLOR.redText : COLOR.ink, border: `1px solid ${danger ? COLOR.red : COLOR.field}` });
const CHIP = "px-3 py-2 rounded-lg text-sm font-semibold";
const Eyebrow = ({ children, color = COLOR.muted }) => <div className="mb-1.5" style={{ fontSize: 12, fontWeight: 600, color }}>{children}</div>;

/* A dispatch (news inject) or another delegation's statement, as the wire shows it. */
function WireItem({ item: w }) {
  if (w.kind === "inject") {
    const shift = !!w.moodShift;
    return (
      <article className="rounded-xl p-4" style={shift ? { background: COLOR.red, color: "#fff" } : CARD}>
        <div style={{ fontFamily: MONO_FONT, fontSize: 11, fontWeight: 700, color: shift ? "#fff" : COLOR.redText }}>{w.tag}{shift ? "" : " · NEWS"}</div>
        <div className="mt-1" style={{ fontWeight: 600 }}>{w.title}</div>
        <div className="text-sm mt-1">{w.body}</div>
        {w.reaction && <div className="text-sm mt-2"><b>How it's playing:</b> {w.reaction}</div>}
      </article>
    );
  }
  return (
    <article className="rounded-xl p-4" style={{ background: COLOR.ink, color: COLOR.paper, border: w.net <= -5 ? `2px solid ${COLOR.red}` : "none" }}>
      <div style={{ fontFamily: MONO_FONT, fontSize: 11, fontWeight: 700, color: COLOR.gold }}>
        {FLAGS[w.team]} {MINISTRY[w.team].wire} · {w.posture.toUpperCase()} · re: {w.subjectLabel}
      </div>
      <div className="text-sm mt-1">“{w.text}”</div>
      <div className="text-xs mt-1" style={{ fontWeight: 600, color: w.net <= -5 ? "#ff8a70" : COLOR.onDarkSoft }}>{receptionLabel(w.net)}</div>
    </article>
  );
}

function TeamView({ team, sh, observer }) {
  const canAct = !observer;
  const { clock, props, endo, flags, pub, comms, injects, pull } = sh;
  const [tab, setTab] = useState("table");
  const [moreOpen, setMoreOpen] = useState(false); // phone: the tabs behind "More"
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
  const chans = channelsFor(P, team, TEAMS, (t) => (sh.aiCtl || {})[t] !== "ai")
    .map((c) => (c.kind === "dm" ? { ...c, label: nameOf(c.with) } : c));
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
      pushToast(added ? `◆ ${nameOf(added.team).toUpperCase()} TABLED A DRAFT` : "◆ A DRAFT ON THE TABLE CHANGED", GOLD);
    }
    prevPropSig.current = propSig;
  }, [propSig, pushToast, props, team]);

  const lastCommTs = otherComms.length ? Math.max(...otherComms.map((c) => c.ts)) : 0;
  const prevCommTs = React.useRef(lastCommTs);
  useEffect(() => {
    if (lastCommTs > prevCommTs.current) {
      const c = otherComms.find((x) => x.ts === lastCommTs);
      SOUNDS.comm(); pushToast(`◆ ${c ? nameOf(c.team).toUpperCase() : "A DELEGATION"} ISSUES A COMMUNIQUÉ`, LIGHTGOLD);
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
    if (s.type === "team") return `the ${nameOf(s.team)} delegation`;
    const p = ps.find((x) => x.id === s.id);
    return `${s.stance === "for" ? "IN SUPPORT OF" : "AGAINST"} the ${p ? nameOf(p.team) : "?"} draft`;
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

  const goTab = (k) => {
    setTab(k); setMsg(""); setMoreOpen(false);
    if (k === "draft" && mine) setDraft(mine.terms);
    if (k === "wire") setSeenWireTs(Date.now());
    window.scrollTo({ top: 0 });
  };
  const needsFiling = winOpen && !filedThisWindow;
  const walkAway = noDealPct(team);
  const worth = (terms) => dealPct(team, terms, true); // what it would score if adopted
  const worthColor = (terms) => (worth(terms) > walkAway ? COLOR.greenText : COLOR.redText);
  const TAB_HUE = { table: HUE.blue, draft: HUE.teal, ministry: HUE.violet, wire: HUE.orange, chat: HUE.pink, calc: HUE.green };
  const tabHue = TAB_HUE[tab] || HUE.blue;
  const navItems = [
    ["table", "The table", "Table", 0],
    ["draft", mine ? "Amend your draft" : "Draft a proposal", mine ? "Amend" : "Draft", 0],
    ["ministry", "Ministry", "Ministry", needsFiling ? "file" : 0],
    ["wire", "Wire", "Wire", unseenCount],
    ["chat", "Chat", "Chat", chatUnread],
    ["calc", "Calculator", "Calculator", 0],
  ];
  const badge = (n) => n ? (
    <span className="rounded-full px-2 text-xs" style={{ fontWeight: 700, background: n === "file" ? COLOR.gold : COLOR.red, color: n === "file" ? COLOR.ink : "#fff" }}>{n}</span>
  ) : null;
  const home = domesticOf(team);
  const behindMore = ["chat", "calc"];
  const heading = (text, aside) => (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h1 className="text-xl" style={{ margin: 0, letterSpacing: 0, color: tabHue.text, borderLeft: `5px solid ${tabHue.solid}`, paddingLeft: 10 }}>{text}</h1>
      {aside && <div className="text-sm" style={{ color: COLOR.muted }}>{aside}</div>}
    </div>
  );
  const note = (text) => <p className="text-sm" style={{ color: COLOR.muted }}>{text}</p>;
  const banner = (style, children) => <div className="px-4 md:px-6 py-2.5 text-sm" style={style}>{children}</div>;

  return (
    <div className="ac min-h-screen pb-20 md:pb-8" style={{ "--hue": tabHue.solid, background: COLOR.paper, color: COLOR.ink, fontFamily: BODY_FONT, fontSize: 14, lineHeight: 1.45, textAlign: "left", colorScheme: "light" }}>
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 md:px-6 py-3" style={{ background: COLOR.deep, color: COLOR.paper, borderBottom: `5px solid ${tabHue.solid}` }}>
        <div>
          <div style={{ fontSize: 17, fontWeight: 700 }}>{FLAGS[team]} {nameOf(team)}</div>
          <div style={{ fontSize: 12, color: COLOR.gold }}>
            {observer ? "Observer, view only: your delegate acts for the team" : `${MINISTRY[team].title}${isMed ? " · mediator, you score on closure too" : ""}`} · confidential
          </div>
        </div>
        <span className="order-last w-full md:order-none md:w-auto inline-flex items-center justify-end gap-3 md:ml-auto"><TextSize dark /><SyncDot sync={sh.sync} dark /></span>
        <div className="flex items-center gap-x-5 ml-auto md:ml-0">
          <div className="text-right">
            <div style={{ fontSize: 11, color: COLOR.onDarkMuted }}>Credibility</div>
            <div style={{ fontFamily: MONO_FONT, fontWeight: 700, fontSize: 18, color: myCred >= 50 ? COLOR.paper : "#ff8a70" }}>{myCred}</div>
          </div>
          <div className="text-right">
            <div style={{ fontSize: 11, color: COLOR.onDarkMuted }}>Time to close</div>
            <div style={{ fontFamily: MONO_FONT, fontWeight: 700, fontSize: 26, lineHeight: 1.15, color: rem < 600000 ? "#ff8a70" : COLOR.gold }}>{fmt(rem)}</div>
          </div>
        </div>
      </header>
      <ToastStack toasts={toasts} />

      {/* v1.5 — Session paused: holding screen locks the console */}
      {flags.paused && !observer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6" style={{ background: "rgba(16,19,20,0.96)" }}>
          <div className="text-center max-w-md">
            <div className="text-xs tracking-widest pz-label mb-3" style={{ color: COLOR.gold }}>{S.meta.gateTagline}</div>
            <div className="text-2xl font-bold mb-3" style={{ color: COLOR.paper }}>The session is paused.</div>
            <div className="text-sm" style={{ color: COLOR.onDarkSoft }}>
              Talks resume when the facilitator restarts the clock. Your drafts, endorsements and statements are saved.
              {clock.remainingMs != null && <div className="mt-3" style={{ color: COLOR.gold, fontFamily: MONO_FONT }}>Time remaining when play resumes: {fmt(clock.remainingMs)}</div>}
            </div>
          </div>
        </div>
      )}
      {/* Inject acknowledgement interstitial — the Pulse may not be ignored */}
      {unackedInjects.length > 0 && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4" style={{ background: "rgba(16,19,20,0.88)" }}>
          <div className="w-full max-w-md rounded-xl overflow-hidden" role="alertdialog" aria-label="Breaking news" style={{ background: COLOR.paper }}>
            <div className="px-4 py-2.5 text-sm" style={{ fontWeight: 700, ...(unackedInjects[0].moodShift ? { background: COLOR.red, color: "#fff" } : { background: COLOR.gold, color: COLOR.deep }) }}>
              {unackedInjects[0].moodShift ? "The public mood has shifted. Read before continuing." : "Breaking news. Read before continuing."}
            </div>
            <div className="p-4">
              <div className="mb-1" style={{ fontFamily: MONO_FONT, fontSize: 11, fontWeight: 700, color: COLOR.redText }}>{unackedInjects[0].tag}</div>
              <div className="mb-1" style={{ fontWeight: 700, fontSize: 16 }}>{unackedInjects[0].title}</div>
              <div className="text-sm mb-3">{unackedInjects[0].body}</div>
              {unackedInjects[0].reaction && <div className="text-sm mb-3 p-3 rounded-lg" style={{ background: COLOR.goldSoft, color: COLOR.goldText }}><b>How it's playing:</b> {unackedInjects[0].reaction}</div>}
              {unackedInjects.length > 1 && (
                <div className="text-xs mb-2" style={{ color: COLOR.muted }}>{unackedInjects.length - 1} more dispatch{unackedInjects.length > 2 ? "es" : ""} on the wire.</div>
              )}
              <button onClick={() => setAckTs(unackedInjects[0].ts)} className="w-full py-3 rounded-lg" style={BTN_PRIMARY}>Acknowledged</button>
            </div>
          </div>
        </div>
      )}

      {seatIsAi && banner({ background: COLOR.ink, color: COLOR.gold, fontWeight: 600 }, "This seat is AI-controlled. Ask the facilitator to hand it to you before making moves.")}
      {liveAnnouncement(ann, now) && banner({ background: COLOR.ink, color: COLOR.paper }, <><b style={{ color: COLOR.gold }}>Gamemaster: </b>{liveAnnouncement(ann, now).text}</>)}
      {needsFiling && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 md:px-6 py-2.5" style={{ background: COLOR.goldSoft, borderBottom: `1px solid ${COLOR.gold}` }}>
          <span style={{ fontWeight: 600 }}>Press window {winN} is open, {fmt(pub.window.endsAt - now)} left.</span>
          <span style={{ color: COLOR.goldText }}>Your ministry hasn't filed yet.{MISSED_FILING_PENALTY ? ` Missing it costs ${MISSED_FILING_PENALTY} credibility.` : ""}</span>
          {tab !== "ministry" && <button onClick={() => goTab("ministry")} className={`${BTN}`} style={{ ...BTN_PRIMARY, marginLeft: "auto" }}>Write statement</button>}
        </div>
      )}
      {unseenCount > 0 && tab !== "wire" && (
        <button onClick={() => goTab("wire")} className="w-full px-4 py-2 text-sm text-center" style={{ background: COLOR.redSoft, color: COLOR.redText, fontWeight: 600 }}>
          {unseenCount} new dispatch{unseenCount > 1 ? "es" : ""} on the wire. Read
        </button>
      )}

      <div className="md:flex md:items-start">
        <nav aria-label="Sections" className="hidden md:flex flex-col gap-1.5 shrink-0 px-3 py-5" style={{ width: "14rem", position: "sticky", top: 0 }}>
          {navItems.map(([k, long, , n]) => (
            <button key={k} onClick={() => goTab(k)} aria-current={tab === k ? "true" : undefined}
              className="flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left"
              style={tab === k ? { background: TAB_HUE[k].solid, color: "#fff", fontWeight: 700, boxShadow: "none" }
                : { background: TAB_HUE[k].soft, color: TAB_HUE[k].text, fontWeight: 600, boxShadow: `inset 5px 0 0 ${TAB_HUE[k].solid}` }}>
              <span>{long}</span>{badge(n)}
            </button>
          ))}
        </nav>

        <div className="flex flex-wrap items-start gap-4 px-4 md:pl-2 md:pr-6 py-5" style={{ flex: 1, minWidth: 0, maxWidth: "76rem" }}>
          <main className="flex flex-col gap-4" style={{ flex: "999 1 min(100%, 30rem)", minWidth: 0 }}>
            {msg && <div className="rounded-lg px-3 py-2 text-sm" role="status" style={{ background: COLOR.goldSoft, color: COLOR.goldText, fontWeight: 600 }}>{msg}</div>}
            {adopted && <div className="rounded-lg px-3 py-2 text-center" style={{ background: COLOR.gold, color: COLOR.deep, fontWeight: 700 }}>A deal has been adopted. Await the debrief.</div>}

            {tab === "table" && <>
              {heading("The table", `${live.length} draft${live.length === 1 ? "" : "s"} live · a draft is adopted when all ${N_TEAMS} endorse`)}
              {live.length === 0 && <div className="rounded-xl p-5" style={CARD}>No drafts on the table yet. Be the first to table one.</div>}
              {live.map((p) => {
                const es = endorserList(endo, p.id);
                const pend = pendingList(endo, p.id);
                const iEndorsed = es.includes(team);
                const iPending = pend.includes(team);
                const own = p.team === team;
                const sent = pub.sentiment[p.id];
                const bd = draftBadge(p, endo, newestDraftId);
                const tone = bd.color === RED ? [COLOR.redSoft, COLOR.redText] : bd.color === GREEN ? [COLOR.greenSoft, COLOR.greenText] : bd.color === GOLD ? [COLOR.gold, COLOR.deep] : [COLOR.line, COLOR.ink];
                const crossed = crossedRedLines(team, p.terms);
                return (
                  <article key={p.id} className="rounded-xl p-4 flex flex-col gap-3" style={{ ...CARD, ...(flags.adoptedId === p.id && { outline: `3px solid ${COLOR.gold}` }) }}>
                    <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
                      <div>
                        <div style={{ fontSize: 16, fontWeight: 600 }}>{FLAGS[p.team]} {nameOf(p.team)} draft{own ? " (yours)" : ""}</div>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          <span style={{ fontSize: 13, color: COLOR.muted }}>{es.length + 1} of {N_TEAMS} endorsed{pend.length > 0 && ` (+${pend.length} pending)`}</span>
                          <span className="rounded-full px-2 py-0.5" style={{ fontSize: 11, fontWeight: 600, background: tone[0], color: tone[1] }}>{bd.text}</span>
                        </div>
                      </div>
                      <div className="text-right" style={{ marginLeft: "auto" }}>
                        <div style={{ fontSize: 12, color: COLOR.muted }}>Worth to you</div>
                        <div style={{ fontFamily: MONO_FONT, fontWeight: 700, fontSize: 24, lineHeight: 1.15, color: worthColor(p.terms) }}>{worth(p.terms)}</div>
                        {walkAway > 0 && <div style={{ fontSize: 12, color: COLOR.muted }}>walk-away {walkAway}</div>}
                      </div>
                    </div>
                    <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 10rem), 1fr))" }}>
                      {ISSUES.map((iss) => {
                        const v = p.terms[iss.id];
                        if (v == null) return null;
                        const pref = preference(team, iss, v);
                        return (
                          <div key={iss.id} className="rounded-lg px-3 py-2" style={{ background: pref.bg, color: pref.fg }}>
                            <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.06em" }}>{shortLabel(iss).toUpperCase()}</div>
                            <div style={{ fontSize: 13, fontWeight: 600 }}>{iss.options[v]}</div>
                            <div style={{ fontSize: 12 }}>{pref.text}</div>
                          </div>
                        );
                      })}
                    </div>
                    {sent != null && <div className="text-xs" style={{ color: COLOR.muted }}>Global public: <b>{sent}% support</b></div>}
                    {iPending && (
                      <div className="text-sm rounded-lg px-3 py-2" style={{ background: COLOR.goldSoft, color: COLOR.goldText, fontWeight: 600 }}>
                        This draft was amended after you endorsed it. Reaffirm or withdraw.
                      </div>
                    )}
                    {!own && crossed.length > 0 && (
                      <div className="text-sm" style={{ color: COLOR.redText, fontWeight: 600 }}>Crosses your red line ({crossed.join("; ")}). Your capital will not sign.</div>
                    )}
                    {own && <div className="text-xs" style={{ color: COLOR.muted }}>You cannot endorse your own draft.</div>}
                    {!own && !adopted && (
                      <div className="flex flex-wrap gap-2">
                        <button onClick={() => endorse(p.id, !iEndorsed || iPending)} disabled={busy || !canAct || crossed.length > 0}
                          className={`${BTN} flex-1 sm:flex-none`} style={iEndorsed && !iPending ? chip(false, true) : BTN_PRIMARY}>
                          {iPending ? "Reaffirm endorsement" : iEndorsed ? "Withdraw endorsement" : "Endorse"}
                        </button>
                        {iPending && (
                          <button onClick={() => endorse(p.id, false)} disabled={busy || !canAct} className={`${BTN} flex-1 sm:flex-none`} style={chip(false, true)}>Withdraw</button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
              {live.length > 0 && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs" style={{ color: COLOR.muted }}>
                  {LEGEND.map(([k, text]) => (
                    <span key={k} className="inline-flex items-center gap-1.5">
                      <span style={{ width: 12, height: 12, borderRadius: 3, background: PREFERENCE[k].bg, border: `1px solid ${PREFERENCE[k].fg === "#fff" ? PREFERENCE[k].bg : PREFERENCE[k].fg}` }} />{text}
                    </span>
                  ))}
                </div>
              )}
            </>}

            {tab === "draft" && <>
              {heading(mine ? "Amend your draft" : "Draft a proposal")}
              {note(mine
                ? (S.mechanics.amendmentPolicy === "reconfirm"
                  ? "Amending replaces your current draft. Existing endorsers keep their endorsement as pending and are asked to reaffirm, which is much cheaper than starting over."
                  : "Amending replaces your current draft and clears all endorsements it has gathered.")
                : "Your draft appears on the main screen. Terms are public; your preferences are not.")}
              <section className="rounded-xl p-4" style={CARD}>
                <TermForm terms={draft} setTerms={setDraft} />
                {complete(draft) && (
                  <div className="text-sm rounded-lg px-3 py-2 mb-3" style={{ background: COLOR.goldSoft, color: COLOR.goldText, fontWeight: 600 }}>
                    Worth {worth(draft)} of 100 to you if adopted{walkAway > 0 ? `; your walk-away is ${walkAway}` : ""}. Only you can see this.{DELEG[team].priority ? ` Your priority issue (${shortLabel(ISSUES.find((i) => i.id === DELEG[team].priority))}) counts ${PRIORITY_W}×.` : ""}
                  </div>
                )}
                <button onClick={submit} disabled={!complete(draft) || busy || adopted || !canAct} aria-busy={busy ? "true" : "false"}
                  className="w-full py-3 rounded-lg" style={BTN_PRIMARY}>
                  {mine ? "Amend draft" : "Table this draft"}
                </button>
                {mine && !adopted && canAct && (
                  <button onClick={() => act(async () => {
                      const r = await opWithdrawDraft(team);
                      if (!r.ok) throw Object.assign(new Error("wd"), { friendly: r.reason === "adopted" ? "That draft has been adopted and cannot be withdrawn." : "No live draft to withdraw." });
                    }, "Draft withdrawn from the table.")}
                    disabled={busy} aria-busy={busy ? "true" : "false"} className="w-full py-2.5 rounded-lg mt-2 text-sm font-semibold" style={chip(false, true)}>
                    Withdraw my draft
                  </button>
                )}
                {observer && <div className="text-xs mt-2 text-center" style={{ color: COLOR.muted }}>View-only access: compose and price packages freely; your delegate tables them.</div>}
              </section>
            </>}

            {tab === "ministry" && <>
              {heading(MINISTRY[team].title, `Press window ${winN} of ${TOTAL_WINDOWS}`)}
              {note(`One statement per press window. A global public reads them, and its mood shifts with events. A statement that lands builds your credibility (${CRED_W_PCT}% of your final score) and moves opinion on the deal; empty rhetoric, tone-deaf spin or trolling backfires. Silence during a window costs you too.`)}
              <section className={`rounded-xl p-4 text-sm ${winOpen ? "sticky top-0 z-20" : ""}`} style={{ background: winOpen ? COLOR.goldSoft : COLOR.surface, border: `1px solid ${winOpen ? COLOR.gold : COLOR.line}` }}>
                <Eyebrow color={winOpen ? COLOR.goldText : COLOR.muted}>The public pulse{winOpen ? " · window open: read this before you file" : ""}</Eyebrow>
                {HIDE_INTL_MOOD ? (
                  <>
                    <div className="text-xs mb-1" style={{ fontWeight: 700 }}>At home{home ? `: ${home.label}` : ""}</div>
                    <span>{domesticMoodText(team, (pub.domestic || {})[team])}</span>
                    <div className="text-xs mt-1" style={{ color: COLOR.muted }}>The international public that reads your statements is not described here. Read the wire and watch how other delegations' statements are received; misjudging that public costs credibility.</div>
                  </>
                ) : (<>
                  <span>{MOODS[pub.mood]?.dispatch}</span>
                  <div className="text-xs mt-1" style={{ color: COLOR.muted }}>This is the scenario's public mood, set by events on the wire, not a summary of what other delegations posted. Statements that misjudge it pay for it.</div>
                </>)}
              </section>
              {!winOpen && <div className="text-sm" style={{ color: COLOR.muted }}>No press window is open. Draft now; file when the window opens.</div>}
              {winOpen && filedThisWindow && !revising && <div className="text-sm" style={{ fontWeight: 600, color: COLOR.greenText }}>Your ministry has filed for window {winN}. ✓</div>}
              {revisable && !revising && (
                <section className="rounded-xl p-4" style={{ background: COLOR.goldSoft }}>
                  <div className="text-sm" style={{ fontWeight: 700 }}>The press read is in. You have {revisionLeft}s to decide whether to revise; once you start, you have until the window closes.</div>
                  <div className="text-sm mt-1">{revisable.read}</div>
                  <button onClick={() => { setRevising(revisable.id); setCommText(revisable.text); setPosture(revisable.posture); setSubject(asSubject(revisable.subject)); setCommHint(""); }}
                    className={`${BTN} mt-2`} style={BTN_PRIMARY}>Revise this statement</button>
                  <div className="text-xs mt-1" style={{ color: COLOR.goldText }}>The revision replaces the original's effect{REVISION.factor != null && REVISION.factor < 1 ? ` at ${Math.round(REVISION.factor * 100)}%` : ""}. Same window; you may change the posture and subject.</div>
                </section>
              )}
              {revising && <div className="text-sm" style={{ fontWeight: 700, color: COLOR.redText }}>Revising: file before the window closes. <button onClick={() => { setRevising(null); setCommText(""); setPosture(null); setSubject(null); }} className="ml-2 px-2 py-1 rounded-lg text-xs" style={chip(false)}>Cancel</button></div>}

              <section className="rounded-xl p-4" style={CARD}>
                <Eyebrow>Posture: what is your statement trying to do?</Eyebrow>
                <div className="text-xs mb-2" style={{ color: COLOR.muted }}>This describes your statement's intent, not the public mood. The press pool judges how well your text delivers on the posture you declare, and how that move lands with the public right now.</div>
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {POSTURES.map((p) => <button key={p} onClick={() => setPosture(p)} aria-pressed={posture === p} className={CHIP} style={chip(posture === p)}>{p}</button>)}
                </div>

                <Eyebrow>Subject: who or what is it about? (choose one)</Eyebrow>
                <div className="text-xs mb-2" style={{ color: COLOR.muted }}>Every scored statement moves your credibility. Statements for or against a draft also move public opinion on it, weighted by your credibility.</div>
                <div className="flex flex-wrap gap-1.5 mb-4">
                  <button onClick={() => setSubject({ type: "general" })} aria-pressed={subject?.type === "general"} className={CHIP} style={chip(subject?.type === "general")}>The situation</button>
                  {TEAMS.filter((t) => t !== team).map((t) => {
                    const on = subject?.type === "team" && subject.team === t;
                    return <button key={t} onClick={() => setSubject({ type: "team", team: t })} aria-pressed={on} className={CHIP} style={chip(on)}>{FLAGS[t]} {nameOf(t)}</button>;
                  })}
                  {live.map((p) => ["for", "against"].map((stance) => {
                    const on = subject?.type === "prop" && subject.id === p.id && subject.stance === stance;
                    return (
                      <button key={`${p.id}-${stance}`} onClick={() => setSubject({ type: "prop", id: p.id, stance })} aria-pressed={on} className={CHIP} style={chip(on, stance === "against")}>
                        {stance === "for" ? "For" : "Against"} {nameOf(p.team)} draft
                      </button>
                    );
                  }))}
                </div>

                <Eyebrow>Statement ({commText.length}/400)</Eyebrow>
                <textarea value={commText} onChange={(e) => setCommText(e.target.value.slice(0, 400))} rows={5} aria-label="Statement"
                  placeholder={MINISTRY[team].speaker + " states…"} className="w-full rounded-lg px-3 py-2 text-sm mb-3" style={DASH_INPUT} />

                {/* Readiness checklist — visible before the button so the missing
                    step is named rather than silently blocking the press. */}
                <div className="text-xs mb-2 flex flex-wrap gap-x-4 gap-y-1">
                  {[["posture", !!posture], ["subject", !!subject], [`text ${Math.min(commText.trim().length, 400)}/400`, commText.trim().length >= 20]].map(([text, ok]) => (
                    <span key={text} style={{ color: ok ? COLOR.greenText : COLOR.redText, fontWeight: 600 }}>{ok ? "✓" : "○"} {text}</span>
                  ))}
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
                  aria-busy={busy ? "true" : "false"} className="w-full py-3 rounded-lg"
                  style={commReady && winOpen && (!filedThisWindow || revising) && !adopted && canAct ? BTN_PRIMARY : { ...BTN_PRIMARY, background: COLOR.muted }}>
                  {busy ? "Filing" : revising ? "File revised statement" : filedThisWindow ? `Filed for window ${winN}` : winOpen ? "File statement" : "Wait for a press window"}
                </button>
                {commHint && <div className="text-sm mt-2 rounded-lg px-3 py-2" role="alert" style={{ background: COLOR.redSoft, color: COLOR.redText }}>{commHint}</div>}
                {observer && <div className="text-xs mt-2 text-center" style={{ color: COLOR.muted }}>View-only access: only your delegate files for the ministry.</div>}
              </section>

              {myComms.length > 0 && (
                <section className="rounded-xl p-4" style={CARD}>
                  <Eyebrow>Your ministry's record</Eyebrow>
                  {[...myComms].reverse().map((c) => (
                    <div key={c.id} className="text-sm py-2.5" style={{ borderTop: `1px solid ${COLOR.line}` }}>
                      <div className="text-xs" style={{ color: COLOR.muted }}>Window {c.window} · {c.posture} · re {c.subjectLabel}</div>
                      <div>“{c.text}”</div>
                      <div className="text-xs mt-0.5" style={{ fontWeight: 700, color: c.scored && c.net <= -5 ? COLOR.redText : COLOR.ink }}>
                        {c.superseded ? "Superseded by your revision." : c.scored ? receptionLabel(c.net) : "The press pool is reading…"}{c.revisionOf && " (revised statement)"}
                      </div>
                      {c.scored && !c.superseded && c.read && <div className="text-xs mt-0.5" style={{ color: COLOR.muted }}>{c.read}</div>}
                    </div>
                  ))}
                </section>
              )}
            </>}

            {tab === "wire" && <>
              {heading("Wire")}
              {note("Breaking news and every other delegation's official statements, for your delegation's private review.")}
              {wireItems.length === 0 && <div className="rounded-xl p-5" style={CARD}>Nothing on the wire yet.</div>}
              {wireItems.map((w) => <WireItem key={w.id} item={w} />)}
            </>}

            {tab === "chat" && <>
              {heading("Chat")}
              <section className="rounded-xl p-4" style={CARD}>
                <ChatPanel chans={chans} chat={chat} active={activeChan} setChanId={setChanId} unreadOf={unreadOf}
                  me={team} text={chatText} setText={setChatText} send={sendChat} busy={chatBusy} err={chatErr} canAct={canAct} />
              </section>
            </>}

            {tab === "calc" && <>
              {heading("Calculator")}
              {note("Test any package against your confidential preferences. Nothing here is shared or submitted.")}
              <section className="rounded-xl p-4" style={CARD}>
                <TermForm terms={calc} setTerms={setCalc} />
                {calcScore && (
                  <div className="rounded-lg p-4" style={{ background: COLOR.ink, color: COLOR.paper }}>
                    <div className="flex flex-wrap items-baseline gap-x-3">
                      <span style={{ fontFamily: MONO_FONT, fontWeight: 700, fontSize: 28, color: COLOR.gold }}>{worth(calc)}</span>
                      <span className="text-sm">of 100 if adopted{walkAway > 0 ? ` · walk-away ${walkAway}` : ""}</span>
                    </div>
                    <div className="text-xs mb-2" style={{ color: COLOR.onDarkSoft }}>
                      {isMed
                        ? `Your preferences are worth ${Math.round((1 - S.scoring.mediatorClosureShare) * 100)} of the 100; closing any deal is worth the other ${Math.round(S.scoring.mediatorClosureShare * 100)}. `
                        : ""}Final score = {DEAL_W_PCT}% deal + {CRED_W_PCT}% credibility. Points by issue ({calcScore.total} of {maxScoreFor(team)}):
                    </div>
                    <div className="grid sm:grid-cols-2 gap-x-5 text-sm">
                      {calcScore.parts.map(([n, v, mx]) => (
                        <div key={n} className="flex justify-between gap-2 py-1" style={{ borderBottom: "1px solid #3a4142" }}>
                          <span>{n}</span><span style={{ fontFamily: MONO_FONT, fontWeight: 700, color: v === mx ? COLOR.gold : v === 0 ? "#ff8a70" : COLOR.paper }}>{v}/{mx}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </>}
          </main>

          {tab === "table" && (
            <aside className="flex flex-col gap-4" style={{ flex: "1 1 15rem", maxWidth: "min(100%, 22rem)" }}>
              {home && (
                <section className="rounded-xl p-4" style={CARD}>
                  <Eyebrow>Your home audience</Eyebrow>
                  <div style={{ fontWeight: 600 }}>{home.label}</div>
                  <div className="text-sm">{domesticMoodText(team, (pub.domestic || {})[team])}</div>
                </section>
              )}
              <section className="rounded-xl p-4 flex flex-col gap-3" style={CARD}>
                <Eyebrow>Latest on the wire</Eyebrow>
                {wireItems.length === 0 && <div className="text-sm">Nothing yet.</div>}
                {wireItems.slice(0, 2).map((w) => (
                  <div key={w.id}>
                    <div style={{ fontFamily: MONO_FONT, fontSize: 11, fontWeight: 700, color: w.ts > seenWireTs ? COLOR.redText : COLOR.muted }}>
                      {w.kind === "inject" ? w.tag : MINISTRY[w.team].wire}{w.ts > seenWireTs ? " · NEW" : ""}
                    </div>
                    <div className="text-sm" style={{ fontWeight: 600 }}>{w.kind === "inject" ? w.title : `“${w.text}”`}</div>
                  </div>
                ))}
                {wireItems.length > 0 && <button onClick={() => goTab("wire")} className="text-sm self-start" style={TEXT_LINK}>Read all {wireItems.length} dispatch{wireItems.length === 1 ? "" : "es"}</button>}
              </section>
            </aside>
          )}
        </div>
      </div>

      {/* Phones: a bar along the bottom, with the less used tabs behind "More". */}
      <nav aria-label="Sections" className="md:hidden fixed bottom-0 left-0 right-0 z-30" style={{ background: COLOR.surface, borderTop: `1px solid ${COLOR.line}` }}>
        {moreOpen && (
          <div className="flex flex-col p-2" style={{ borderBottom: `1px solid ${COLOR.line}` }}>
            {navItems.filter(([k]) => behindMore.includes(k)).map(([k, long, , n]) => (
              <button key={k} onClick={() => goTab(k)} aria-current={tab === k ? "true" : undefined}
                className="flex items-center justify-between rounded-lg px-3 py-3 text-left" style={tab === k ? { background: TAB_HUE[k].solid, color: "#fff", fontWeight: 700, boxShadow: "none" } : { background: TAB_HUE[k].soft, color: TAB_HUE[k].text, fontWeight: 600, boxShadow: `inset 5px 0 0 ${TAB_HUE[k].solid}` }}>
                <span>{long}</span>{badge(n)}
              </button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-5 px-1 pb-2">
          {[...navItems.filter(([k]) => !behindMore.includes(k)), ["more", "More", "More", chatUnread]].map(([k, , short, n]) => {
            const on = k === "more" ? moreOpen || behindMore.includes(tab) : tab === k && !moreOpen;
            return (
              <button key={k} onClick={() => (k === "more" ? setMoreOpen((o) => !o) : goTab(k))}
                aria-current={k !== "more" && tab === k ? "true" : undefined} aria-expanded={k === "more" ? moreOpen : undefined}
                className="relative flex items-center justify-center py-3 text-xs"
                style={{ background: on ? TAB_HUE[k]?.soft || COLOR.line : "transparent", color: on ? (TAB_HUE[k]?.text || COLOR.ink) : COLOR.ink, fontWeight: on ? 700 : 500, borderRadius: 0, boxShadow: "none",
                  borderTop: `4px solid ${on ? (TAB_HUE[k]?.solid || COLOR.ink) : TAB_HUE[k] ? TAB_HUE[k].soft : COLOR.line}` }}>
                <span>{short}</span>{n ? <span className="absolute" style={{ top: 0, right: 2, transform: "scale(0.85)" }}>{badge(n)}</span> : null}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

/* ============ PROFESSOR DASHBOARD ============
   The professor's games with their status, New game, and the buttons that open
   one (?game=<id>, see GameEntry). Starting or resuming flips the game to live
   first, so students can join and write again. */
const STATUS_CHIP = {
  lobby: { label: "Not started", bg: COLOR.gold, fg: COLOR.deep, edge: COLOR.gold },
  live: { label: "Live", bg: COLOR.green, fg: "#fff", edge: COLOR.green },
  paused: { label: "Paused", bg: HUE.orange.solid, fg: "#fff", edge: HUE.orange.solid },
  completed: { label: "Finished", bg: HUE.violet.soft, fg: HUE.violet.text, edge: HUE.violet.solid },
};
const STATUS_ORDER = { live: 0, paused: 1, lobby: 2, completed: 3 };
const CARD = { background: COLOR.surface, border: `1px solid ${COLOR.line}`, color: COLOR.ink };
const BTN_PRIMARY = { background: PRIMARY, color: "#fff", fontWeight: 600 };
const BTN_SECONDARY = { background: "#fff", color: COLOR.ink, border: `2px solid ${PRIMARY}`, fontWeight: 600 };
const BTN_GOLD = { background: COLOR.gold, color: COLOR.deep, fontWeight: 700 };
const DASH_INPUT = { background: "#fff", color: COLOR.ink, border: `1px solid ${COLOR.field}` };
const TEXT_LINK = { background: "none", border: 0, padding: 0, color: COLOR.ink, fontWeight: 600, textDecoration: "underline", cursor: "pointer" };
const BTN = "rounded-lg px-4 py-2.5 text-sm";          // button shape on the dashboard
const H2 = { margin: 0, fontSize: "1rem", lineHeight: 1.4, letterSpacing: 0, color: COLOR.ink };

/* A card with its own heading, for the dashboard's sections. */
function DashField({ label, ...props }) {
  return (
    <label className="flex flex-col gap-1.5 mb-3">
      <span style={{ fontSize: 13, fontWeight: 600 }}>{label}</span>
      <input {...props} required className="w-full rounded-lg px-3 py-2.5" style={DASH_INPUT} />
    </label>
  );
}
function Panel({ id, title, actions, children }) {
  const hue = SECTION_HUE[id] || HUE.blue;
  return (
    <section id={id} className="rounded-xl p-4 sm:p-5 text-sm" style={{ ...CARD, borderTop: `6px solid ${hue.solid}`, "--hue": hue.solid }}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3 -mx-4 sm:-mx-5 -mt-4 sm:-mt-5 px-4 sm:px-5 py-2.5" style={{ background: hue.soft }}>
          <h2 style={{ ...H2, color: hue.text, fontSize: "1.05rem" }}>{title}</h2>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}
const Problem = ({ children, className = "mb-3" }) => <div className={`${className} text-sm`} role="alert" style={{ color: COLOR.redText }}>{children}</div>;

function StatusChip({ status }) {
  const c = STATUS_CHIP[status] || STATUS_CHIP.completed;
  return (
    <span className="rounded-full px-2.5 py-0.5 text-xs whitespace-nowrap" style={{ background: c.bg, color: c.fg, fontWeight: 600 }}>
      {c.label}
    </span>
  );
}
const shortDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");
const projectorUrl = (gameId) => `${appPath()}?game=${encodeURIComponent(gameId)}&view=projector`;

/* The cartridge a new game will use: the built-in template, or a library entry
   loaded into the engine (seat toggles, clock default and export import all
   read the loaded scenario). */
const BUILTIN_CHOICE = { id: null, key: BUILTIN, title: "Built-in template", cartridge: SCENARIO };
async function loadLibraryChoice(entry) {
  const { body } = await api("GET", `/scenarios/${encodeURIComponent(entry.scenarioId)}`);
  return { id: entry.scenarioId, key: `lib:${entry.scenarioId}@${entry.updatedAt}`, title: entry.title, cartridge: body };
}

function NewGameForm({ initialScenarioId, onCreated, onCancel }) {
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

  // The scenario asked for, else the newest in the library, else the template.
  useEffect(() => {
    api("GET", "/scenarios")
      .then(({ scenarios }) => { setLibrary(scenarios); return choose(scenarios.find((x) => x.scenarioId === initialScenarioId) || scenarios[0] || null); })
      .catch((e) => { setLibrary([]); setErr(e.message); choose(null); });
  }, [choose, initialScenarioId]);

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

  const label = (text) => <div className="mb-1.5" style={{ fontSize: 13, fontWeight: 600 }}>{text}</div>;
  return (
    <Panel title="New game">
      <label className="block mb-3">
        {label("Scenario")}
        <select value={choice ? choice.id || "" : ""} disabled={!library || busy}
          onChange={(e) => choose(library.find((x) => x.scenarioId === e.target.value) || null)}
          className="w-full rounded-lg px-3 py-2.5" style={DASH_INPUT}>
          {(library || []).map((x) => {
            const m = x.summary?.mode && GAME_MODES[x.summary.mode];
            return <option key={x.scenarioId} value={x.scenarioId}>{x.title}{m && !m.implemented ? ` (${m.name}, not scored yet)` : ""}</option>;
          })}
          <option value="">{BUILTIN_CHOICE.title}</option>
        </select>
        {library && library.length === 0 && (
          <span className="block mt-1 text-xs" style={{ color: COLOR.muted }}>Build or upload a scenario below to run your own case.</span>
        )}
        {choice && <ScoringNotice s={S} compact />}
      </label>
      {!choice ? <div className="mb-4" style={{ color: COLOR.muted }}>Loading scenarios…</div> : <>
        <DashField label="Name (e.g. course and section)" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
        <DashField label="Clock (minutes)" type="number" min={5} max={300} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        {label("Seats (you can switch these during play)")}
        <div className="grid gap-2 mb-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
          {TEAMS.map((t) => (
            <SeatToggle key={t} team={t} value={seats[t]} onToggle={() => setSeats((s) => ({ ...s, [t]: s[t] === "ai" ? "human" : "ai" }))} />
          ))}
        </div>
        {label("Continue from a saved export (optional)")}
        <div className="mb-4">
          <input type="file" accept="application/json,.json" aria-label="Session export file"
            onChange={(e) => pickFile(e.target.files && e.target.files[0])} />
          {fromFile && <div className="mt-2" style={{ color: COLOR.goldText }}>{fromFile.name}: {fromFile.summary}</div>}
        </div>
      </>}
      <div className="flex gap-2 flex-wrap">
        <button onClick={create} disabled={busy || !choice} aria-busy={busy ? "true" : "false"} className={BTN} style={BTN_PRIMARY}>Create game</button>
        <button onClick={onCancel} disabled={busy} className={BTN} style={BTN_SECONDARY}>Cancel</button>
      </div>
      {err && <Problem className="mt-3">{err}</Problem>}
    </Panel>
  );
}

/* The join word, large enough to read across a room. */
function JoinCode({ code }) {
  return (
    <div className="rounded-xl px-5 py-4 text-center" style={{ background: COLOR.deep, flex: "1 1 220px" }}>
      <div style={{ fontSize: 12, letterSpacing: "0.12em", color: COLOR.onDarkMuted }}>JOIN CODE</div>
      <div style={{ fontFamily: MONO_FONT, fontWeight: 700, fontSize: "clamp(2rem, 7vw, 2.75rem)", letterSpacing: "0.1em", lineHeight: 1.3, color: COLOR.gold, wordBreak: "break-all" }}>
        {code.toUpperCase()}
      </div>
      <div style={{ fontSize: 13, color: COLOR.onDarkMuted }}>Students sign in and type this word under Join a game.</div>
    </div>
  );
}
const ON_DARK_OUTLINE = { border: `1px solid ${COLOR.onDarkMuted}`, color: COLOR.paper, fontWeight: 600, textDecoration: "none", background: "transparent" };

/* Shown right after creating a game. */
function ShareCode({ game, onOpen, onDone }) {
  return (
    <div className="rounded-2xl p-5 sm:p-6 flex flex-wrap items-center gap-5" style={{ background: COLOR.night, color: COLOR.paper, borderLeft: `8px solid ${COLOR.gold}` }}>
      <div style={{ flex: "999 1 300px" }}>
        <div style={{ fontSize: 13, color: COLOR.onDarkMuted }}>Game created</div>
        <div className="text-2xl" style={{ fontWeight: 700 }}>{game.title}</div>
        <div className="flex gap-2 flex-wrap mt-4">
          <button onClick={onOpen} className={BTN} style={BTN_GOLD}>Start game</button>
          <a href={projectorUrl(game.gameId)} target="_blank" rel="noreferrer" className={BTN} style={ON_DARK_OUTLINE}>Open projector</a>
          <button onClick={onDone} className={BTN} style={ON_DARK_OUTLINE}>Back to games</button>
        </div>
      </div>
      <JoinCode code={game.code} />
    </div>
  );
}

/* `newGame` is null, or the open New game form ({ scenarioId } preselects one). */
function ProfessorGames({ newGame, setNewGame }) {
  const [games, setGames] = useState(null);
  const [err, setErr] = useState("");
  const [opening, setOpening] = useState("");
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

  const detail = (g) => [
    g.setup?.minutes && `${g.setup.minutes} minute clock`,
    `created ${shortDate(g.createdAt)}`,
    g.updatedAt !== g.createdAt && `updated ${shortDate(g.updatedAt)}`,
  ].filter(Boolean).join(" · ");
  const buttons = (g, onDark) => (actions[g.status] || []).map(([label, primary]) => primary
    ? <button key={label} onClick={() => open(g)} disabled={!!opening} aria-busy={opening === g.gameId ? "true" : "false"}
        className={BTN} style={onDark ? BTN_GOLD : BTN_SECONDARY}>{label}</button>
    : <a key={label} href={projectorUrl(g.gameId)} target="_blank" rel="noreferrer"
        className={BTN} style={onDark ? ON_DARK_OUTLINE : { ...BTN_SECONDARY, textDecoration: "none" }}>{label}</a>);
  const count = (status, word) => { const n = (games || []).filter((g) => g.status === status).length; return n ? `${n} ${word}` : null; };
  const tally = [count("live", "live"), count("paused", "paused"), count("lobby", "not started"), count("completed", "finished")].filter(Boolean).join(", ");
  const live = (games || []).filter((g) => g.status === "live");
  const others = (games || []).filter((g) => g.status !== "live");

  return (
    <section id="sec-games" className="flex flex-col gap-4" style={{ "--hue": HUE.blue.solid }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl" style={{ margin: 0, letterSpacing: 0, color: HUE.blue.text, borderLeft: `5px solid ${HUE.blue.solid}`, paddingLeft: 10 }}>Your games</h1>
          {tally && <div style={{ color: COLOR.muted }}>{tally}</div>}
        </div>
        {!newGame && !created && (
          <button onClick={() => setNewGame({})} className={`${BTN} inline-flex items-center gap-2`} style={BTN_PRIMARY}>
            {/* Drawn, not typed, so it stays crisp and whole at any text size. */}
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ flexShrink: 0 }}>
              <path d="M9 3v12M3 9h12" />
            </svg>
            New game
          </button>
        )}
      </div>
      {newGame && <NewGameForm key={newGame.scenarioId || "any"} initialScenarioId={newGame.scenarioId}
        onCancel={() => setNewGame(null)} onCreated={(g) => { setNewGame(null); setCreated(g); load(); }} />}
      {created && <ShareCode game={created} onOpen={() => open(created)} onDone={() => setCreated(null)} />}
      {err && <Problem className="">{err}</Problem>}
      {games === null && !err && <div style={{ color: COLOR.muted }}>Loading your games…</div>}
      {games && games.length === 0 && !newGame && !created && (
        <div className="rounded-xl p-5" style={CARD}>No games yet. Choose <b>New game</b> to set one up and get a code for your class.</div>
      )}
      {live.map((g) => (
        <article key={g.gameId} className="rounded-2xl p-5 sm:p-6 flex flex-wrap items-center gap-5" style={{ background: COLOR.night, color: COLOR.paper, borderLeft: `8px solid ${COLOR.green}` }}>
          <div style={{ flex: "999 1 300px" }}>
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip status={g.status} />
              <span style={{ fontSize: 13, color: COLOR.onDarkMuted }}>{g.scenarioTitle || BUILTIN_CHOICE.title}</span>
            </div>
            <div className="text-xl mt-1.5" style={{ fontWeight: 700 }}>{g.title}</div>
            <div style={{ fontSize: 13, color: COLOR.onDarkMuted }}>{detail(g)}</div>
            <div className="flex flex-wrap gap-2 mt-4">{buttons(g, true)}</div>
          </div>
          <JoinCode code={g.code} />
        </article>
      ))}
      {others.length > 0 && (
        <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))" }}>
          {others.map((g) => (
            <article key={g.gameId} className="rounded-xl p-4 flex flex-col gap-2" style={{ ...CARD, borderLeft: `6px solid ${STATUS_CHIP[g.status]?.edge || COLOR.line}` }}>
              <div className="flex items-center gap-2"><StatusChip status={g.status} />
                {g.status !== "completed" && <span style={{ fontSize: 12, color: COLOR.muted }}>Code <b style={{ fontFamily: MONO_FONT, color: COLOR.ink }}>{g.code.toUpperCase()}</b></span>}
              </div>
              <div style={{ fontSize: 16, fontWeight: 600 }}>{g.title}</div>
              <div style={{ fontSize: 13, color: COLOR.muted }}>{g.scenarioTitle || BUILTIN_CHOICE.title}</div>
              <div style={{ fontSize: 13, color: COLOR.muted }}>{detail(g)}</div>
              <div className="flex flex-wrap gap-2 mt-auto pt-1">{buttons(g, false)}</div>
            </article>
          ))}
        </div>
      )}
    </section>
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

  const joinWith = useCallback(async (code) => {
    setJoining(true); setJoinErr("");
    try {
      const { game } = await api("POST", "/games/join", { code });
      openGame(game.gameId);
    } catch (e) { setJoinErr(e.message); setJoining(false); load(); }
  }, [load]);
  const join = (e) => {
    e.preventDefault();
    const code = word.trim();
    if (!code) { setJoinErr("Type the word your professor shared."); return; }
    joinWith(code);
  };
  // A word typed on the sign-in screen goes straight into that game.
  useEffect(() => {
    const code = takeJoinWord();
    if (code) { setWord(code); joinWith(code); }
  }, [joinWith]);

  return (
    <>
      <Panel title="Join a game">
        <form onSubmit={join} className="flex gap-2 flex-wrap">
          <input value={word} onChange={(e) => setWord(e.target.value)} placeholder="e.g. southern"
            aria-label="Game code" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            className="flex-1 rounded-lg px-3 py-3 text-lg" style={{ ...DASH_INPUT, fontFamily: MONO_FONT, fontWeight: 700, letterSpacing: "0.08em", minWidth: 200 }} />
          <button type="submit" disabled={joining} aria-busy={joining ? "true" : "false"} className={BTN} style={BTN_PRIMARY}>Join</button>
        </form>
        {joinErr && <Problem className="mt-3">{joinErr}</Problem>}
      </Panel>

      <h1 className="text-2xl" style={{ margin: 0, letterSpacing: 0, color: COLOR.ink }}>Your games</h1>
      {err && <Problem className="">{err}</Problem>}
      {games === null && !err && <div style={{ color: COLOR.muted }}>Loading your games…</div>}
      {games && games.length === 0 && <div style={{ color: COLOR.muted }}>Games you join will be listed here.</div>}
      <div className="flex flex-col gap-3">
        {(games || []).map((g) => (
          <article key={g.gameId} className="rounded-xl p-4 flex items-center gap-3 flex-wrap" style={CARD}>
            <div className="flex-1" style={{ minWidth: 200 }}>
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span style={{ fontSize: 16, fontWeight: 600 }}>{g.title}</span>
                <StatusChip status={g.status} />
              </div>
              <div style={{ fontSize: 13, color: COLOR.muted }}>
                {g.ownerName} · {g.scenarioTitle || BUILTIN_CHOICE.title} · {seatLabel(g.membership.delegation)} · joined {shortDate(g.membership.joinedAt)}
              </div>
            </div>
            {(g.status === "live" || g.status === "lobby") && (
              <button onClick={() => openGame(g.gameId)} className={BTN} style={BTN_PRIMARY}>Enter</button>
            )}
            {g.status === "paused" && <span className="text-sm" style={{ color: COLOR.muted }}>Your professor will resume it.</span>}
            {g.status === "completed" && (
              <button onClick={() => openGame(g.gameId)} className={BTN} style={BTN_SECONDARY}>View results</button>
            )}
          </article>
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
    <details className="rounded-xl p-4 sm:p-5 text-sm" style={CARD}>
      <summary className="cursor-pointer" style={{ fontWeight: 600 }}>Settings</summary>
      <div className="mt-3">
        <div className="mb-1" style={{ fontWeight: 600 }}>Designer view {on ? "· on" : "· off"}</div>
        <div className="text-xs mb-3" style={{ color: COLOR.muted }}>Shows scoring detail and authoring tools in the console, in this browser only.</div>
        {on
          ? <button onClick={disable} className={BTN} style={BTN_SECONDARY}>Turn off</button>
          : <div className="flex gap-2 flex-wrap">
              <input type="password" value={key} onChange={(e) => setKey(e.target.value)} onKeyDown={(e) => e.key === "Enter" && enable()}
                placeholder="Designer key" aria-label="Designer key" className="rounded-lg px-3 py-2.5" style={{ ...DASH_INPUT, minWidth: 200 }} />
              <button onClick={enable} className={BTN} style={BTN_PRIMARY}>Turn on</button>
            </div>}
        {msg && <Problem className="mt-2">{msg}</Problem>}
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
    <div className="mb-4 rounded-lg p-3" style={{ border: `1px solid ${hard.length ? COLOR.red : COLOR.gold}` }}>
      <div className="text-xs mb-1" style={{ color: COLOR.muted, fontFamily: MONO_FONT }}>{fileName}{replacing && <> · replaces “{replacing.title}”</>}</div>
      {c.meta?.title && <div className="mb-1" style={{ fontWeight: 600 }}>{c.meta.title}</div>}
      {!hard.length && <>
        <div className="mb-2 text-xs" style={{ color: COLOR.muted }}>{summarize(c).text} · {c.meta.deadlineMinutes} min clock</div>
        <ScoringNotice s={c} compact />
        <div className="mb-2">{c.delegations.map((d) => <span key={d.id} className="inline-block mr-3">{d.flag} {d.name}{d.mediator ? " (mediator)" : ""}</span>)}</div>
        <details className="mb-2 text-xs">
          <summary className="cursor-pointer">Issues and injects</summary>
          <div className="mt-2">
            <div className="mb-1"><b>Issues:</b> {c.issues.map((i) => i.short || i.label).join(" · ")}</div>
            <div><b>Injects:</b> {c.injects.length ? c.injects.map((j) => `${j.id} ${j.title}`).join(" · ") : "none"}</div>
          </div>
        </details>
      </>}
      {hard.length > 0 && (
        <div className="mb-2" role="alert" style={{ color: COLOR.redText }}>
          <div className="mb-1" style={{ fontWeight: 700 }}>Fix {hard.length === 1 ? "this" : `these ${hard.length} problems`} in the file, then upload it again:</div>
          <ul className="list-disc pl-5">{hard.slice(0, 12).map((f, i) => <li key={i}>{f.text}</li>)}</ul>
          {hard.length > 12 && <div>…and {hard.length - 12} more.</div>}
        </div>
      )}
      {advisory.length > 0 && (
        <details className="mb-2 text-xs">
          <summary className="cursor-pointer" style={{ color: COLOR.goldText }}>{advisory.length} design note{advisory.length === 1 ? "" : "s"} (won't stop the game)</summary>
          <ul className="list-disc pl-5 mt-1">{advisory.map((f, i) => <li key={i}>{f.text}</li>)}</ul>
        </details>
      )}
      <div className="flex gap-2 flex-wrap">
        {!hard.length && (
          <button onClick={onSave} disabled={busy} aria-busy={busy ? "true" : "false"} className={BTN} style={BTN_PRIMARY}>
            {replacing ? "Replace in library" : "Save to library"}
          </button>
        )}
        <button onClick={onEdit} disabled={busy} className={BTN} style={BTN_SECONDARY}>{hard.length ? "Fix in editor" : "Open in editor"}</button>
        <button onClick={onCancel} disabled={busy} className={BTN} style={BTN_SECONDARY}>Cancel</button>
      </div>
    </div>
  );
}

/* The editor and the AI builder name their accent GOLD and their text PAPER;
   on this light ground those are the dark gold and the ink. */
const EDITOR_UI = { GOLD: COLOR.goldText, PAPER: COLOR.ink, CARD, BTN_PRIMARY, BTN_SECONDARY, INPUT: DASH_INPUT, MONO_FONT, HEAD_FONT, BODY_HI };

function ScenarioLibrary({ me, onStartGame }) {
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
    <label className={primary ? `${BTN} cursor-pointer inline-block` : "cursor-pointer text-sm"} style={primary ? BTN_SECONDARY : TEXT_LINK}>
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
    if (editing?.fromChat) clearChat(me.userId); // finished: the next chat starts fresh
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

  const start = (next) => () => { setDone(""); setPending(null); next(); };
  const link = (x, label, onClick) => (
    <button onClick={onClick} disabled={busy === x.scenarioId} className="text-sm" style={TEXT_LINK}>{label}</button>
  );
  const home = !editing && !chatting;
  return (
    <Panel id="sec-scenarios" title="Scenario library" actions={home && (
      <div className="flex flex-wrap gap-2">
        <button onClick={start(() => setChatting(true))} className={BTN} style={BTN_PRIMARY}>Build with AI</button>
        <button onClick={start(() => setEditing({ initial: blankCartridge(SCENARIO), replacing: null }))} className={BTN} style={BTN_SECONDARY}>New scenario</button>
        {fileInput((f) => pick(f), "Upload cartridge", true)}
      </div>
    )}>
      {editing ? (
        <ScenarioEditor key={editing.replacing?.scenarioId || "new"} initial={editing.initial} replacing={editing.replacing} userId={me.userId} ui={EDITOR_UI}
          onSaved={saved} onCancel={() => setEditing(null)} />
      ) : chatting ? (
        /* The AI builder drafts the cartridge, then hands it to the editor —
           it never saves on its own, so a professor reviews it first. */
        <ScenarioChat ui={EDITOR_UI} userId={me.userId} onCancel={() => setChatting(false)}
          onBuilt={(cartridge) => { setChatting(false); setDone(""); setPending(null); setEditing({ initial: cartridge, replacing: null, fromChat: true }); }} />
      ) : <>
        {pending && <CartridgePreview pending={pending} busy={busy === "save"} onSave={save} onCancel={() => setPending(null)}
          onEdit={() => { setEditing({ initial: pending.cartridge, replacing: pending.replacing }); setPending(null); }} />}
        {done && <div className="mb-3 rounded-lg p-3" role="status" style={{ background: COLOR.greenSoft, color: COLOR.greenText }}>{done}</div>}
        {err && <Problem>{err}</Problem>}
        {list === null && !err && <div style={{ color: COLOR.muted }}>Loading…</div>}
        {list && list.length === 0 && <div style={{ color: COLOR.muted }}>No scenarios yet. Build or upload one to start games from it.</div>}
        {(list || []).map((x) => {
          const mine = x.ownerId === me.userId;
          const mode = x.summary?.mode && GAME_MODES[x.summary.mode];
          const scored = !mode || mode.implemented;
          return (
            <div key={x.scenarioId} className="flex items-center gap-x-4 gap-y-2 flex-wrap py-3" style={{ borderTop: `1px solid ${COLOR.line}` }}>
              <div style={{ flex: "999 1 300px" }}>
                <div style={{ fontWeight: 600, fontSize: 15 }}>{x.title}</div>
                <div style={{ fontSize: 13, color: COLOR.muted }}>
                  {(x.summary?.delegations || []).map((d) => d.flag).join(" ")} {x.summary?.delegations?.length} delegations · {x.summary?.issues} issues · {x.summary?.injects} injects
                  {" · "}{mine ? "uploaded by you" : `by ${x.ownerName}`} {shortDate(x.updatedAt)}
                </div>
              </div>
              <span className="rounded-full px-2.5 py-0.5 text-xs" style={{ fontWeight: 600, background: scored ? COLOR.greenSoft : COLOR.goldSoft, color: scored ? COLOR.greenText : COLOR.goldText }}>
                {scored ? "Ready to play" : "Not scored yet"}
              </span>
              <div className="flex items-center gap-3 flex-wrap">
                {mine && link(x, "Edit", () => openEditor(x, false))}
                {link(x, "Copy", () => openEditor(x, true))}
                {link(x, "Download", () => download(x))}
                {mine && fileInput((f) => pick(f, x), "Replace", false)}
                {mine && link(x, "Delete", () => remove(x))}
                <button onClick={() => onStartGame(x.scenarioId)} className="rounded-lg px-3 py-1.5 text-sm" style={BTN_SECONDARY}>Start a game</button>
              </div>
            </div>
          );
        })}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-3 text-xs" style={{ borderTop: `1px solid ${COLOR.line}`, color: COLOR.muted }}>
          <span>Uploads can be .js or .json. Every professor can use what you save.</span>
          <button onClick={() => downloadJson("template.json", normalizeCartridge(SCENARIO))} className="text-xs" style={TEXT_LINK}>Download template</button>
        </div>
      </>}
    </Panel>
  );
}

/* Professors: everyone who signs in with the professor role. Any professor can
   invite by email (they get a link to send) or remove an invited professor;
   professors from the deployment config are fixed. */
const inviteUrl = (email) => `${location.origin}${appPath()}#invite=${encodeURIComponent(email)}`;
const PROF_STATUS = { active: "Signed in", invited: "Invited" };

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
    <Panel id="sec-professors" title="Professors">
      <form onSubmit={invite} className="mb-4">
        <div className="mb-1.5" style={{ fontSize: 13, fontWeight: 600 }}>Invite a professor</div>
        <div className="flex gap-2 flex-wrap">
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colleague@university.edu"
            aria-label="New professor's email" className="flex-1 rounded-lg px-3 py-2.5" style={{ ...DASH_INPUT, minWidth: 200 }} />
          <button type="submit" disabled={busy === "invite"} aria-busy={busy === "invite" ? "true" : "false"} className={BTN} style={BTN_PRIMARY}>Invite</button>
        </div>
      </form>
      {sent && (
        <div className="mb-4 rounded-lg p-3" role="status" style={{ background: COLOR.goldSoft }}>
          <div className="mb-2">
            <b>{sent.email}</b> can now sign in as a professor. {sent.copied ? "The invite link is copied: " : "Send them this link: "}
            paste it into an email to them.
          </div>
          <div className="flex gap-2 flex-wrap items-center">
            <input readOnly value={sent.url} onFocus={(e) => e.target.select()} aria-label="Invite link"
              className="flex-1 rounded-lg px-2 py-1.5 text-xs" style={{ ...DASH_INPUT, fontFamily: MONO_FONT, minWidth: 200 }} />
            <button onClick={async () => setSent({ ...sent, copied: await copy(sent.url) })} className={BTN} style={BTN_SECONDARY}>
              {sent.copied ? "Copied" : "Copy link"}
            </button>
          </div>
          <div className="mt-2 text-xs" style={{ color: COLOR.goldText }}>If they already have a student account, they need to sign out and back in.</div>
        </div>
      )}
      {err && <Problem>{err}</Problem>}
      {list === null && !err && <div style={{ color: COLOR.muted }}>Loading…</div>}
      {(list || []).map((p) => (
        <div key={p.email} className="flex items-center gap-3 flex-wrap py-2.5" style={{ borderTop: `1px solid ${COLOR.line}` }}>
          <span className="flex-1" style={{ minWidth: 180, wordBreak: "break-all" }}>
            {p.email}
            {p.invitedByName && <span className="text-xs" style={{ color: COLOR.muted }}> · invited by {p.invitedByName} {shortDate(p.invitedAt)}</span>}
          </span>
          <span className="rounded-full px-2.5 py-0.5 text-xs" style={{ background: COLOR.line, fontWeight: 600 }}>
            {p.root ? "Admin" : PROF_STATUS[p.status] || p.status}
          </span>
          {!p.root && p.email !== (me.email || "").toLowerCase() && (
            <button onClick={() => remove(p)} disabled={busy === p.email} aria-busy={busy === p.email ? "true" : "false"}
              className="text-sm" style={TEXT_LINK}>Remove</button>
          )}
        </div>
      ))}
    </Panel>
  );
}

/* Signed-in landing page: the professor or student dashboard. */
const PROF_SECTIONS = [["sec-games", "Games"], ["sec-scenarios", "Scenarios"], ["sec-professors", "Professors"]];
function AccountHome({ user, notice, onDismiss }) {
  const prof = user.role === "professor";
  useEffect(() => { if (prof) takeJoinWord(); }, [prof]); // only students join by word
  const sections = prof ? PROF_SECTIONS : [];
  const [active, jump] = useScrollSpy(sections.map(([id]) => id));
  const [newGame, setNewGame] = useState(null);
  const startGame = (scenarioId) => { setNewGame({ scenarioId }); jump("sec-games"); };
  return (
    <div className="ac min-h-screen" style={{ background: COLOR.paper, color: COLOR.ink, fontFamily: BODY_FONT, fontSize: 14, lineHeight: 1.5, textAlign: "left", colorScheme: "light" }}>
      <AppHeader name={user.name} role={prof ? "Professor" : "Student"} onSignOut={signOut} sections={sections} active={active} onSection={jump} />
      <main className="mx-auto flex flex-col gap-6 px-4 md:px-8 py-7" style={{ maxWidth: "72rem" }}>
        {notice && (
          <div className="rounded-lg p-3 flex items-start gap-3" role="status" style={{ background: COLOR.goldSoft, color: COLOR.goldText }}>
            <span className="flex-1">{notice}</span>
            <button onClick={onDismiss} aria-label="Dismiss" style={{ background: "none", padding: 0, color: COLOR.goldText }}>✕</button>
          </div>
        )}
        {prof ? <ProfessorGames newGame={newGame} setNewGame={setNewGame} /> : <StudentGames />}
        {prof && <ScenarioLibrary me={user} onStartGame={startGame} />}
        {prof && <ProfessorsPanel me={user} />}
        {prof && DESIGNER_HASH && <DesignerSetting />}
      </main>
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

/* A full page for when there is no game screen to show yet. */
function GamePage({ children, onLeave }) {
  return (
    <main className="ac min-h-screen flex flex-col items-center justify-center gap-6 px-4 py-8"
      style={{ background: COLOR.paper, color: COLOR.ink, fontFamily: BODY_FONT, fontSize: 15, lineHeight: 1.5, textAlign: "left", colorScheme: "light" }}>
      <div className="flex items-center gap-3"><Wordmark h="40px" /><span style={{ color: COLOR.muted, fontSize: 17 }}>accord</span></div>
      <div className="w-full flex flex-col gap-4" style={{ maxWidth: 480 }}>
        {children}
        {onLeave && <button onClick={onLeave} className="self-center text-sm" style={TEXT_LINK}>Back to your games</button>}
      </div>
    </main>
  );
}

function GameMessage({ title, message, onLeave }) {
  return (
    <GamePage onLeave={onLeave}>
      <div className="rounded-xl p-6 text-center" role="status" style={{ ...CARD, borderTop: `4px solid ${COLOR.gold}` }}>
        {title && <h1 className="text-xl" style={{ margin: "0 0 8px", letterSpacing: 0, color: COLOR.ink }}>{title}</h1>}
        <div>{message}</div>
      </div>
    </GamePage>
  );
}

/* A student who has joined but has no delegation yet. GameEntry keeps checking,
   and swaps this for their screen as soon as the professor seats them. */
const WAIT_STEPS = [
  ["done", "You joined the game", null],
  ["now", "Wait for your professor to give you a delegation", "Keep this page open. Your screen opens by itself."],
  ["next", "Read your delegation's position, then negotiate", null],
];
const HOW_TO_PLAY = [
  "Your delegation has private priorities. Only you see how much each deal is worth to you.",
  "Table a draft proposal, or endorse another delegation's. A draft is adopted when every delegation endorses it.",
  "When a press window opens, file a public statement from your ministry. It changes your credibility.",
  "Watch the clock. If it runs out with no adopted deal, your delegation gets only its walk-away value, plus the credibility it earned.",
];
function WaitingRoom({ game, onLeave }) {
  return (
    <GamePage onLeave={onLeave}>
      <section className="rounded-xl p-6" style={{ ...CARD, borderTop: `4px solid ${COLOR.gold}` }}>
        <div style={{ fontSize: 13, color: COLOR.muted }}>{game.title}</div>
        <h1 className="text-2xl" style={{ margin: "2px 0 16px", letterSpacing: 0, color: COLOR.ink }}>You're in</h1>
        <ol className="flex flex-col gap-3 list-none p-0 m-0">
          {WAIT_STEPS.map(([state, text, hint], i) => (
            <li key={text} className="flex gap-3" aria-current={state === "now" ? "step" : undefined}>
              <span aria-hidden="true" className="shrink-0 flex items-center justify-center rounded-full" style={{
                width: 28, height: 28, fontFamily: MONO_FONT, fontWeight: 700, fontSize: 13,
                background: state === "done" ? COLOR.green : state === "now" ? COLOR.gold : "transparent",
                color: state === "done" ? "#fff" : COLOR.ink,
                border: state === "next" ? `2px solid ${COLOR.field}` : "none",
              }}>{state === "done" ? "✓" : i + 1}</span>
              <span style={{ paddingTop: 2 }}>
                <span style={{ fontWeight: state === "now" ? 700 : 500 }}>{text}</span>
                {hint && <span className="block text-sm" style={{ color: COLOR.muted }}>{hint}</span>}
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-4 text-sm flex items-center gap-2" role="status" style={{ color: COLOR.goldText }}>
          <span aria-hidden="true" className="inline-block rounded-full animate-pulse" style={{ width: 8, height: 8, background: COLOR.gold }} />
          Waiting for your delegation…
        </div>
      </section>
      <section className="rounded-xl p-6 text-sm" style={CARD}>
        <h2 style={{ ...H2, marginBottom: 8 }}>While you wait: how the game works</h2>
        <ul className="list-disc pl-5 flex flex-col gap-1.5 m-0">
          {HOW_TO_PLAY.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </section>
    </GamePage>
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
          const unseated = !membership.delegation && game.status !== "paused" && game.status !== "completed";
          setState({ phase: "wait", message: wait, game, unseated });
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
  if (state.phase === "wait") {
    return state.unseated
      ? <WaitingRoom game={state.game} onLeave={onLeave} />
      : <GameMessage title={state.game.title} message={state.message} onLeave={onLeave} />;
  }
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
  history.pushState(null, "", `${appPath()}${qs ? `?${qs}` : ""}`);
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
