/* ============================================================
   ENGINE — scoring and AI-seat decisions, with no React and no storage.
   Moved out of App.jsx so it can be unit-tested with `node --test`.

   The values below are derived from the loaded cartridge. They are `let`
   exports, so App.jsx always reads the current value (ES modules export
   live bindings), but only loadEngine() here may assign them.
   ============================================================ */
import { rankPoints } from "./cartridge.js";

export let S;
/* Draft cap. Cartridges may set mechanics.maxLiveDrafts; when they leave it null
   the engine defaults to 4. Singapore ran uncapped and the table drowned. */
export let MAX_LIVE_DRAFTS;
export let TEAMS;
export let N_TEAMS;
export let DELEG;
export let MEDIATORS;
export let MATRIX;
export let ISSUES;
export let PRIORITY_W;
export let MAX_SCORE;
export let RED_LINE_MODE;
export let TERM_FIELDS;
export let EMPTY_TERMS;
export let DEAL_W_PCT;
export let CRED_W_PCT;
export let AI_CFG;

/* Load a NORMALIZED cartridge (normalizeCartridge output) into the engine.
   App.jsx's applyScenario calls this first, then derives its UI values from S. */
export function loadEngine(normalized) {
  S = normalized;
  MAX_LIVE_DRAFTS = S.mechanics.maxLiveDrafts == null ? 4 : S.mechanics.maxLiveDrafts;
  TEAMS = S.delegations.map((d) => d.id);
  N_TEAMS = TEAMS.length;
  DELEG = Object.fromEntries(S.delegations.map((d) => [d.id, d]));
  MEDIATORS = TEAMS.filter((t) => DELEG[t].mediator);
  MATRIX = S.matrix;
  ISSUES = S.issues;
  PRIORITY_W = (S.scoring && S.scoring.priorityWeight) || 2;
  MAX_SCORE = ISSUES.reduce((s, i) => s + issueWeight(i), 0);
  RED_LINE_MODE = (S.mechanics && S.mechanics.redLineMode) || "hard";
  TERM_FIELDS = ISSUES.map((i) => i.id);
  EMPTY_TERMS = Object.fromEntries(TERM_FIELDS.map((f) => [f, null]));
  DEAL_W_PCT = Math.round(S.scoring.dealWeight * 100);
  CRED_W_PCT = Math.round(S.scoring.credWeight * 100);
  AI_CFG = { ...AI_DEFAULTS, ...(S.mechanics.ai || {}) };
}

/* What screens print. The id is what's stored; it can be hyphenated. */
export const nameOf = (team) => DELEG?.[team]?.name || team;
/* A statement's subject as an object. Statements the console filed for a team
   were once stored as plain text: "SITUATION" or a delegation id. */
export const asSubject = (s) => (typeof s !== "string" ? s : s === "SITUATION" ? { type: "general" } : { type: "team", team: s });

export const issueWeight = (iss) => (iss.type === "ranked" ? iss.options.length : (iss.weight ?? 2));
/* v1.5 — Priority issue. A delegation's `priority` issue (cartridge field on the
   delegation) counts at scoring.priorityWeight (default 2×). Everything else is 1×.
   MAX_SCORE is therefore per-team. */
export const issueWeightFor = (team, iss) => issueWeight(iss) * ((DELEG[team] && DELEG[team].priority === iss.id) ? PRIORITY_W : 1);
export const maxScoreFor = (team) => ISSUES.reduce((s, i) => s + issueWeightFor(team, i), 0);
/* v1.5 — Per-delegation no-deal value: the deal-score a delegation is treated as
   holding if talks collapse (cartridge `noDealPct` on the delegation, 0–100).
   Replaces the universal collapse-to-zero. */
export const noDealPct = (team) => Math.max(0, Math.min(100, (DELEG[team] && DELEG[team].noDealPct) || 0));
/* The final score when talks collapse: the no-deal value stands in for the deal. */
export const noDealScore = (team, cred) => Math.round(S.scoring.dealWeight * noDealPct(team) + S.scoring.credWeight * (cred ?? S.scoring.startCred));
/* v1.5 — Red lines. cartridge delegation.redLines = { issueId: [optionIdx,...] }.
   mechanics.redLineMode "hard" (default when redLines exist): the delegation
   cannot endorse a package containing its red line; the console says why.
   This replaces the old red-line-as-cheap-concession calibration. */
export function crossedRedLines(team, terms) {
  const rl = (DELEG[team] && DELEG[team].redLines) || {};
  const out = [];
  for (const iss of ISSUES) {
    const v = terms && terms[iss.id];
    if (v != null && Array.isArray(rl[iss.id]) && rl[iss.id].includes(v)) out.push(`${shortLabel(iss)}: ${iss.pillOptions ? iss.pillOptions[v] : iss.options[v]}`);
  }
  return out;
}
export const complete = (t) => TERM_FIELDS.every((f) => t && t[f] !== null && t[f] !== undefined);
export const shortLabel = (iss) => iss.short || (iss.label.charAt(0) + iss.label.slice(1).toLowerCase().replace(/\?$/, ""));

/* ---- Deal scoring (generic) ---- */
export function scoreTerms(team, t) {
  const m = MATRIX[team];
  const parts = [];
  for (const iss of ISSUES) {
    const w = issueWeightFor(team, iss);
    const v = t[iss.id];
    let pts = 0;
    if (v != null) {
      if (iss.type === "ranked") pts = rankPoints(iss.options.length, m[iss.id][v], w); // v1.6: last choice earns 0
      else pts = v === m[iss.id] ? w : 0;
    }
    parts.push([shortLabel(iss), pts, w]);
  }
  const total = parts.reduce((s2, p) => s2 + p[1], 0);
  return { total, parts };
}
export function dealPct(team, terms, adopted) {
  const base = scoreTerms(team, terms).total / maxScoreFor(team);
  const share = S.scoring.mediatorClosureShare;
  if (MEDIATORS.includes(team)) return Math.round(base * 100 * (1 - share) + (adopted ? share * 100 : 0));
  return Math.round(base * 100);
}
export function blendedPct(team, terms, adopted, cred) {
  return Math.round(S.scoring.dealWeight * dealPct(team, terms, adopted) + S.scoring.credWeight * (cred ?? S.scoring.startCred));
}

export function termsLabel(t) {
  return ISSUES.map((iss) => {
    const v = t[iss.id];
    if (iss.pillOptions) return iss.pillOptions[v];
    return (iss.pillPrefix || "") + iss.options[v] + (iss.pillSuffix || "");
  });
}

export function remainingOf(clock, now) {
  if (clock.running && clock.endsAt) return Math.max(0, clock.endsAt - now);
  return clock.remainingMs;
}

/* ---- Endorsement helpers ----
   Value semantics: number = confirmed (ts); {ts, pending:true} = pending reconfirmation. */
export function endorserList(endo, propId) {
  return Object.entries(endo[propId] || {}).filter(([, v]) => typeof v === "number").map(([k]) => k);
}
export function pendingList(endo, propId) {
  return Object.entries(endo[propId] || {}).filter(([, v]) => v && typeof v === "object" && v.pending).map(([k]) => k);
}
export function leadingProposal(props, endo) {
  const live = props.filter((p) => p.active);
  if (!live.length) return null;
  return live.map((p) => ({ p, n: endorserList(endo, p.id).length }))
    .sort((a, b) => b.n - a.n || b.p.ts - a.p.ts)[0];
}

/* ============ AI-CORE-BEGIN ============
   Pure decision logic for AI-played seats. No React, no storage —
   takes a state snapshot, returns actions. Same matrix, same
   scoreTerms/dealPct as humans; the only "policy" is when to table,
   concede, endorse, and speak. Deterministic (testable). */

export const AI_DEFAULTS = {
  tickMs: 12000,         // host evaluation cadence (rate-limit headroom)
  /* Reservation recalibrated after Singapore. At 0.40 the floor sat below
     ~90% of the package space, so AI seats endorsed almost everything in the
     final quarter. 0.60 keeps them selective to the end. */
  reserveStart: 0.75,    // opening reservation value (fraction of own deal %)
  reserveEnd: 0.60,      // reservation as the clock hits zero
  hysteresis: 0.07,      // withdraw only if value drops this far below reserve
  minAmendGapMs: 90000,  // never amend own draft more often than this
  tableStaggerMs: 20000, // seat i first tables at ~i * this after clock start
  freezeFrac: 0.25,      // below this remaining fraction, stop amending — converge
  desperationFrac: 0.12, // below this, endorse the best draft if it beats collapse…
  collapseFloor: 0.15,   // …by at least this (anything beats zero)
};

/* Per-seat capability toggles for AI-controlled delegations. Default: all on.
   The facilitator can restrict a seat to (say) endorse-only mid-session. */
export const AI_CAPS_ALL = { table: true, endorse: true, amend: true, speak: true };
export function aiCapsFor(team, capsMap) { return { ...AI_CAPS_ALL, ...((capsMap || {})[team] || {}) }; }

export function idealTerms(team) {
  const m = MATRIX[team];
  const t = {};
  for (const iss of ISSUES) {
    t[iss.id] = iss.type === "ranked" ? m[iss.id].indexOf(1) : m[iss.id];
  }
  return t;
}
/* Value of a signable deal to this seat, 0..1 — dealPct with adoption
   assumed, so mediators' closure share applies automatically. */
export function aiValue(team, terms) {
  if (RED_LINE_MODE === "hard" && crossedRedLines(team, terms).length) return -1; // v1.5: red line → never acceptable
  return dealPct(team, terms, true) / 100;
}
export function aiReserve(remFrac, team) {
  const t = AI_CFG.reserveEnd + (AI_CFG.reserveStart - AI_CFG.reserveEnd) * Math.max(0, Math.min(1, remFrac));
  /* v1.5 — an AI seat never accepts less than its no-deal value. */
  return team ? Math.max(t, noDealPct(team) / 100) : t;
}
/* Points this seat loses by moving one issue from its own pick to a target pick. */
export function concessionCost(team, issId, fromV, toV) {
  const iss = ISSUES.find((i) => i.id === issId);
  const m = MATRIX[team];
  const pts = (v) => (v == null ? 0 : iss.type === "ranked" ? iss.options.length + 1 - m[issId][v] : (v === m[issId] ? issueWeight(iss) : 0));
  return pts(fromV) - pts(toV);
}
/* Compose this seat's draft: own ideal, conceding toward the leading
   rival draft (public information only), cheapest concessions first,
   deeper as the clock runs down. */
export function composeAiDraft(team, snapshot, remFrac) {
  const { props, endo } = snapshot;
  const mineIdeal = idealTerms(team);
  const lead = leadingProposal(props.filter((p) => p.team !== team), endo);
  if (!lead) return mineIdeal;
  const target = lead.p.terms;
  const diffs = ISSUES
    .filter((iss) => mineIdeal[iss.id] !== target[iss.id])
    .map((iss) => ({ id: iss.id, cost: concessionCost(team, iss.id, mineIdeal[iss.id], target[iss.id]) }))
    .sort((a, b) => a.cost - b.cost);
  const depth = Math.round((1 - remFrac) * diffs.length * 0.9);
  const t = { ...mineIdeal };
  diffs.slice(0, depth).forEach((d) => { t[d.id] = target[d.id]; });
  return t;
}
/* The issue where a draft hurts this seat most vs its ideal — for the
   on-record objection line. */
export function worstIssueFor(team, terms) {
  let worst = null, worstCost = -1;
  const ideal = idealTerms(team);
  for (const iss of ISSUES) {
    if (terms[iss.id] === ideal[iss.id]) continue;
    const c = concessionCost(team, iss.id, ideal[iss.id], terms[iss.id]);
    if (c > worstCost) { worstCost = c; worst = iss; }
  }
  return worst;
}

/* Main per-tick decision. snapshot: {props, endo, pub, comms, flags, clock};
   mem: host-local per-team memory {lastTableTs, remarked:{draftId:true}}.
   Returns a list of actions the host executes via the shared ops. */
export function aiDecide(team, snapshot, now, mem, totalMs) {
  const { props, endo, pub, comms, flags, clock } = snapshot;
  const actions = [];
  if (flags.adoptedId || flags.collapsed) return actions;
  if (!clock.running) return actions;
  const rem = remainingOf(clock, now);
  if (rem <= 0) return actions;
  const remFrac = rem / totalMs;
  const reserve = aiReserve(remFrac, team);
  const live = props.filter((p) => p.active);
  const others = live.filter((p) => p.team !== team);
  const mine = live.find((p) => p.team === team);

  /* 1 — Endorsements: endorse any rival draft at/above reservation;
     reaffirm pendings the same way; withdraw (with hysteresis) below. */
  for (const p of others) {
    const v = aiValue(team, p.terms);
    const confirmed = endorserList(endo, p.id).includes(team);
    const pending = pendingList(endo, p.id).includes(team);
    if (v >= reserve && (!confirmed || pending)) actions.push({ type: "endorse", pid: p.id });
    else if (confirmed && v < reserve - AI_CFG.hysteresis) actions.push({ type: "withdraw", pid: p.id });
    else if (pending && v < reserve) actions.push({ type: "withdraw", pid: p.id });
  }

  /* 1b — Desperation floor: in the last stretch sign the best available
     draft if it is worth at least a small floor. */
  if (remFrac < AI_CFG.desperationFrac && others.length) {
    const best = others.map((p) => ({ p, v: aiValue(team, p.terms) })).sort((a, b) => b.v - a.v)[0];
    if (best.v >= AI_CFG.collapseFloor && !endorserList(endo, best.p.id).includes(team)) {
      actions.push({ type: "endorse", pid: best.p.id });
    }
  }

  /* 2 — Table / amend own draft: staggered opening, concession-composed,
     frozen late so endorsements can accumulate. */
  const seatIdx = TEAMS.indexOf(team);
  const started = clock.endsAt ? clock.endsAt - totalMs : now;
  const mayTable = now - started >= seatIdx * AI_CFG.tableStaggerMs;
  if (!mine && mayTable &&
      (MAX_LIVE_DRAFTS == null || live.length < MAX_LIVE_DRAFTS)) {
    actions.push({ type: "table", terms: composeAiDraft(team, snapshot, remFrac) });
  } else if (mine && remFrac > AI_CFG.freezeFrac) {
    const proposed = composeAiDraft(team, snapshot, remFrac);
    const differs = ISSUES.some((iss) => proposed[iss.id] !== mine.terms[iss.id]);
    const wellEndorsed = endorserList(endo, mine.id).length >= N_TEAMS - 2;
    const cooled = now - (mem.lastTableTs || 0) >= AI_CFG.minAmendGapMs;
    if (differs && !wellEndorsed && cooled) actions.push({ type: "amend", terms: proposed });
  }

  /* 3 — On-record objection: once per rival draft version it declines,
     name the costliest issue on the conference floor. */
  const lead = leadingProposal(others, endo);
  if (lead && aiValue(team, lead.p.terms) < reserve && !mem.remarked[lead.p.id]) {
    const iss = worstIssueFor(team, lead.p.terms);
    if (iss) actions.push({
      type: "floor", draftId: lead.p.id,
      text: `${DELEG[team].name} signals it cannot accept the current ${nameOf(lead.p.team)} text on ${iss.label.toLowerCase().replace(/\?$/, "")}.`,
    });
  }

  /* 4 — Press window: file once per window, like any ministry must. */
  const winOpen = pub.window.open && pub.window.endsAt > now;
  if (winOpen && !comms.some((c) => c.team === team && c.window === pub.window.n)) {
    let subject, stance;
    if (lead) {
      stance = aiValue(team, lead.p.terms) >= reserve ? "for" : "against";
      subject = { type: "prop", id: lead.p.id, stance };
    } else {
      subject = { type: "general" };
    }
    const posture = subject.type === "general" ? "Defend" : (subject.stance === "for" ? "Reassure" : "Pressure");
    actions.push({ type: "file", subject, posture, leadTeam: lead ? lead.p.team : null });
  }
  return actions;
}
/* ============ AI-CORE-END ============ */