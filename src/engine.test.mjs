/* Unit tests for the scoring and AI-seat logic in engine.js.
   They use a small made-up cartridge, so they always run (unlike the
   Istanbul tests, which need the private scenario file). Run: npm test */
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeCartridge } from "./cartridge.js";
import {
  loadEngine, scoreTerms, dealPct, blendedPct, crossedRedLines, noDealPct, maxScoreFor,
  noDealScore, asSubject, idealTerms, aiValue, aiReserve, aiDecide, remainingOf, endorserList, pendingList, leadingProposal,
  AI_DEFAULTS, MAX_LIVE_DRAFTS,
} from "./engine.js";

/* Three delegations, two ranked issues with three options each (weight 3).
   A wants option 0 on both and counts territory twice.
   B wants option 2 on both and will never sign territory option 0.
   M is a mediator whose favourite is the middle option. */
const FIXTURE = {
  meta: { id: "test", title: "Engine test", deadlineMinutes: 10 },
  delegations: [
    { id: "A", name: "Alpha", priority: "t", noDealPct: 80 },
    { id: "B", name: "Bravo", redLines: { t: [0] } },
    { id: "M", name: "Mediator", mediator: true },
  ],
  issues: [
    { id: "t", label: "TERRITORY?", type: "ranked", options: ["North", "Split", "South"] },
    { id: "s", label: "SANCTIONS?", type: "ranked", options: ["Keep", "Phase", "Lift"] },
  ],
  matrix: {
    A: { t: [1, 2, 3], s: [1, 2, 3] },
    B: { t: [3, 2, 1], s: [3, 2, 1] },
    M: { t: [2, 1, 3], s: [2, 1, 3] },
  },
};
loadEngine(normalizeCartridge(FIXTURE));

const TOTAL = 10 * 60 * 1000;
const NOW = 1_000_000_000;

/* A snapshot with remFrac of the clock left, plus any drafts/endorsements. */
function snap({ remFrac = 1, props = [], endo = {}, window = null, comms = [], flags = {}, running = true } = {}) {
  return {
    props, endo, comms,
    pub: { window: window || { n: 0, open: false, endsAt: null } },
    flags: { adoptedId: null, collapsed: false, ...flags },
    clock: running
      ? { running: true, endsAt: NOW + remFrac * TOTAL, remainingMs: remFrac * TOTAL }
      : { running: false, endsAt: null, remainingMs: remFrac * TOTAL },
  };
}
const draft = (team, terms, id = `${team}-1`, ts = 1) => ({ id, team, terms, active: true, ts });
const mem = () => ({ lastTableTs: 0, remarked: {} });
const types = (actions) => actions.map((a) => a.type);

/* ---------- scoring ---------- */

test("loadEngine applies cartridge defaults", () => {
  assert.equal(MAX_LIVE_DRAFTS, 4);
  assert.equal(maxScoreFor("A"), 9);   // territory 3 x 2 + sanctions 3
  assert.equal(maxScoreFor("B"), 6);
});

test("first choice everywhere scores 100, last choice everywhere scores 0", () => {
  assert.equal(dealPct("A", { t: 0, s: 0 }, false), 100);
  assert.equal(dealPct("A", { t: 2, s: 2 }, false), 0);
  assert.equal(dealPct("B", { t: 2, s: 2 }, false), 100);
});

test("the priority issue counts twice", () => {
  assert.equal(dealPct("A", { t: 0, s: 2 }, false), 67);  // 6 of 9
  assert.equal(dealPct("A", { t: 2, s: 0 }, false), 33);  // 3 of 9
  assert.equal(dealPct("A", { t: 1, s: 1 }, false), 50);  // middle choices: 3 + 1.5 of 9
});

test("scoreTerms reports points per issue", () => {
  const { total, parts } = scoreTerms("A", { t: 1, s: 0 });
  assert.equal(total, 6);
  assert.deepEqual(parts.map((p) => [p[1], p[2]]), [[3, 6], [3, 3]]);
});

test("an unset issue scores nothing", () => {
  assert.equal(scoreTerms("A", { t: 0, s: null }).total, 6);
});

test("a mediator earns its closure share only when a deal is adopted", () => {
  assert.equal(dealPct("M", { t: 1, s: 1 }, false), 50);   // 100 x (1 - 0.5)
  assert.equal(dealPct("M", { t: 1, s: 1 }, true), 100);
  assert.equal(dealPct("M", { t: 0, s: 0 }, true), 75);    // half value, plus the share
});

test("final score blends deal and credibility at 80/20", () => {
  assert.equal(blendedPct("A", { t: 0, s: 0 }, true, 50), 90);
  assert.equal(blendedPct("A", { t: 0, s: 0 }, true, 100), 100);
  assert.equal(blendedPct("A", { t: 0, s: 0 }, true), 90);  // falls back to startCred 50
});

test("red lines are detected and make a package worthless to the AI", () => {
  assert.equal(crossedRedLines("B", { t: 0, s: 2 }).length, 1);
  assert.equal(crossedRedLines("B", { t: 1, s: 2 }).length, 0);
  assert.equal(aiValue("B", { t: 0, s: 2 }), -1);
});

test("no-deal value comes from the cartridge and defaults to 0", () => {
  assert.equal(noDealPct("A"), 80);
  assert.equal(noDealPct("B"), 0);
});

/* ---------- clock and endorsement helpers ---------- */

test("remainingOf counts down while running and holds while paused", () => {
  assert.equal(remainingOf({ running: true, endsAt: NOW + 5000, remainingMs: 99 }, NOW), 5000);
  assert.equal(remainingOf({ running: true, endsAt: NOW - 5000, remainingMs: 99 }, NOW), 0);
  assert.equal(remainingOf({ running: false, endsAt: null, remainingMs: 1234 }, NOW), 1234);
});

test("endorsements: a number is confirmed, {pending:true} is awaiting reconfirmation", () => {
  const endo = { p1: { A: 123, B: { ts: 1, pending: true } } };
  assert.deepEqual(endorserList(endo, "p1"), ["A"]);
  assert.deepEqual(pendingList(endo, "p1"), ["B"]);
  assert.deepEqual(endorserList(endo, "missing"), []);
});

test("the leading draft is the most endorsed, newest breaking ties", () => {
  const props = [draft("A", {}, "a", 1), draft("B", {}, "b", 2), draft("M", {}, "m", 3)];
  assert.equal(leadingProposal(props, { a: { B: 1, M: 1 }, b: { A: 1 } }).p.id, "a");
  assert.equal(leadingProposal(props, {}).p.id, "m");
  assert.equal(leadingProposal([], {}), null);
});

/* ---------- AI seats ---------- */

test("AI reservation falls from 0.75 to 0.60 and never drops below no-deal value", () => {
  assert.equal(aiReserve(1), AI_DEFAULTS.reserveStart);
  assert.equal(aiReserve(0), AI_DEFAULTS.reserveEnd);
  assert.ok(Math.abs(aiReserve(0.5) - 0.675) < 1e-9);
  assert.equal(aiReserve(0, "A"), 0.8);   // A walks away below 80
});

test("idealTerms picks each delegation's first choice", () => {
  assert.deepEqual(idealTerms("A"), { t: 0, s: 0 });
  assert.deepEqual(idealTerms("B"), { t: 2, s: 2 });
  assert.deepEqual(idealTerms("M"), { t: 1, s: 1 });
});

test("AI does nothing when the clock is stopped, time is up, or a deal is adopted", () => {
  assert.deepEqual(aiDecide("A", snap({ running: false }), NOW, mem(), TOTAL), []);
  assert.deepEqual(aiDecide("A", snap({ remFrac: 0 }), NOW, mem(), TOTAL), []);
  assert.deepEqual(aiDecide("A", snap({ flags: { adoptedId: "x" } }), NOW, mem(), TOTAL), []);
  assert.deepEqual(aiDecide("A", snap({ flags: { collapsed: true } }), NOW, mem(), TOTAL), []);
});

test("AI opens by tabling its ideal draft, staggered by seat", () => {
  const a = aiDecide("A", snap(), NOW, mem(), TOTAL);          // seat 0 may table at once
  assert.deepEqual(a, [{ type: "table", terms: { t: 0, s: 0 } }]);
  assert.deepEqual(aiDecide("B", snap(), NOW, mem(), TOTAL), []); // seat 1 waits 20 s
  const later = snap({ remFrac: 1 - 20000 / TOTAL });
  assert.deepEqual(types(aiDecide("B", later, NOW, mem(), TOTAL)), ["table"]);
});

test("AI respects the draft cap", () => {
  const full = ["x1", "x2", "x3", "x4"].map((id) => draft("B", { t: 2, s: 2 }, id));
  const acts = aiDecide("A", snap({ remFrac: 0.9, props: full }), NOW, mem(), TOTAL);
  assert.ok(!types(acts).includes("table"));
});

test("AI endorses a rival draft it values and objects on the record to one it doesn't", () => {
  const good = aiDecide("A", snap({ props: [draft("B", { t: 0, s: 0 })] }), NOW, mem(), TOTAL);
  assert.ok(good.some((a) => a.type === "endorse" && a.pid === "B-1"));

  const bad = aiDecide("A", snap({ props: [draft("B", { t: 2, s: 2 })] }), NOW, mem(), TOTAL);
  assert.ok(!types(bad).includes("endorse"));
  const floor = bad.find((a) => a.type === "floor");
  assert.equal(floor.draftId, "B-1");
  assert.match(floor.text, /^Alpha signals it cannot accept the current Bravo text on territory/);
});

test("AI objects only once per draft version", () => {
  const m = mem(); m.remarked["B-1"] = true;
  const acts = aiDecide("A", snap({ props: [draft("B", { t: 2, s: 2 })] }), NOW, m, TOTAL);
  assert.ok(!types(acts).includes("floor"));
});

test("AI withdraws an endorsement once the draft falls well below its reservation", () => {
  const props = [draft("A", { t: 1, s: 1 })];                 // worth 0.5 to B
  const acts = aiDecide("B", snap({ remFrac: 0.5, props, endo: { "A-1": { B: 1 } } }), NOW, mem(), TOTAL);
  assert.ok(acts.some((a) => a.type === "withdraw" && a.pid === "A-1"));
});

test("near the end AI signs the best draft that beats walking away", () => {
  const props = [draft("A", { t: 1, s: 1 })];                 // worth 0.5 to B: below reserve, above the floor
  const mid = aiDecide("B", snap({ remFrac: 0.5, props }), NOW, mem(), TOTAL);
  assert.ok(!mid.some((a) => a.type === "endorse"));
  const late = aiDecide("B", snap({ remFrac: 0.05, props }), NOW, mem(), TOTAL);
  assert.ok(late.some((a) => a.type === "endorse" && a.pid === "A-1"));
});

test("AI never endorses across a red line, even at the last minute", () => {
  const props = [draft("A", { t: 0, s: 2 })];                 // B's red line on territory
  const acts = aiDecide("B", snap({ remFrac: 0.01, props }), NOW, mem(), TOTAL);
  assert.ok(!acts.some((a) => a.type === "endorse"));
});

test("AI amends its own draft toward the leader, but freezes late in the game", () => {
  const props = [draft("A", { t: 0, s: 0 }, "A-1", 1), draft("B", { t: 2, s: 2 }, "B-1", 2)];
  const early = aiDecide("A", snap({ remFrac: 0.4, props }), NOW, mem(), TOTAL);
  assert.ok(types(early).includes("amend"));
  const late = aiDecide("A", snap({ remFrac: 0.2, props }), NOW, mem(), TOTAL);
  assert.ok(!types(late).includes("amend"));
});

test("AI files exactly one statement per open press window", () => {
  const window = { n: 1, open: true, endsAt: NOW + 60000 };
  const acts = aiDecide("A", snap({ window }), NOW, mem(), TOTAL);
  const file = acts.find((a) => a.type === "file");
  assert.deepEqual(file, { type: "file", subject: { type: "general" }, posture: "Defend", leadTeam: null });
  const again = aiDecide("A", snap({ window, comms: [{ team: "A", window: 1 }] }), NOW, mem(), TOTAL);
  assert.ok(!types(again).includes("file"));
});

test("a collapse scores the no-deal value plus credibility", () => {
  assert.equal(noDealScore("A", 50), 74); // 0.8 × 80 + 0.2 × 50
  assert.equal(noDealScore("B", 100), 20);
  assert.equal(noDealScore("B"), 10); // no credibility yet: the starting value
});

test("subjects stored as plain text become objects", () => {
  assert.deepEqual(asSubject("SITUATION"), { type: "general" });
  assert.deepEqual(asSubject("B"), { type: "team", team: "B" });
  const prop = { type: "prop", id: "p", stance: "for" };
  assert.equal(asSubject(prop), prop);
});
