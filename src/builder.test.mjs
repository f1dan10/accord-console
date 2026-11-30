import { test } from "node:test";
import assert from "node:assert/strict";
import { cartridgeFromSpec, specProblems, checkCartridge, rawDealPct } from "./cartridge.js";
import { emptyChat, answerQuestion, rewind, canDraft, wireBrief, runJob } from "./builder.js";

const spec = () => ({
  title: "The Geneva Talks",
  minutes: 45,
  windowMinutes: 5,
  context: "a ceasefire negotiation",
  issues: [
    { key: "border", label: "Border", options: [{ text: "Old line", short: "Old line" }, { text: "Joint commission", short: "Commission" }, { text: "New line", short: "New line" }] },
    { key: "transit", label: "Transit corridor", options: [{ text: "Open under host control", short: "Host control" }, { text: "Closed", short: "Closed" }] },
  ],
  delegations: [
    {
      name: "North", flag: "🇳", mediator: false, ministryTitle: "Foreign Ministry", speaker: "", audience: "Northern public", audienceDispatch: "Wary.",
      noDealPct: 40, priority: "border",
      rankings: [{ issue: "border", order: [0, 1, 2] }, { issue: "transit", order: [1, 0] }],
      redLines: [{ issue: "border", options: [2] }],
    },
    {
      name: "South", flag: "🇸", mediator: true, ministryTitle: "Ministry of External Affairs", speaker: "", audience: "", audienceDispatch: "",
      noDealPct: 30, priority: "transit",
      rankings: [{ issue: "border", order: [2, 1, 0] }, { issue: "transit", order: [0, 1] }],
      redLines: [],
    },
  ],
  moods: [{ name: "War weary", dispatch: "Tired.", we: 1, wl: 1.2, wp: 1, favored: ["Reassure", "Made up"], penalized: ["Condemn"] }],
  defaultMood: "War weary",
  injects: [
    { tag: "WIRE", title: "", body: "No headline", reaction: "", mood: "" },
    { tag: "FLASH", title: "Talks open", body: "They have opened.", reaction: "Quiet.", mood: "War weary" },
  ],
  schedule: [
    { at: 44, kind: "inject", inject: 1, text: "" },
    { at: 30, kind: "window", inject: -1, text: "" },
    { at: 20, kind: "announce", inject: -1, text: "Ten minutes to file." },
    { at: 10, kind: "inject", inject: 0, text: "" },
  ],
});

const hard = (s) => checkCartridge(s).filter((f) => f.level === "hard");

test("a complete spec becomes a cartridge with nothing blocking", () => {
  assert.deepEqual(specProblems(spec()), []);
  const s = cartridgeFromSpec(spec());
  assert.deepEqual(hard(s), []);
  assert.equal(s.meta.title, "THE GENEVA TALKS");
  assert.equal(s.meta.deadlineMinutes, 45);
  // order lists option indices best first; the matrix stores each option's rank.
  assert.deepEqual(s.matrix.South.border, [3, 2, 1]);
  assert.deepEqual(s.matrix.North.transit, [2, 1]);
  assert.deepEqual(s.delegations[0].redLines, { border: [2] });
  assert.equal(s.delegations[0].priority, "border");
  assert.equal(rawDealPct(s, "North", { border: 0, transit: 1 }), 100);
});

test("moods, injects and schedule references stay consistent", () => {
  const s = cartridgeFromSpec(spec());
  assert.deepEqual(Object.keys(s.publicDiplomacy.moods), ["WAR-WEARY"]);
  assert.deepEqual(s.publicDiplomacy.moods["WAR-WEARY"].favored, ["Reassure"]);
  assert.equal(s.publicDiplomacy.defaultMood, "WAR-WEARY");
  assert.deepEqual(s.injects.map((j) => [j.id, j.title, j.mood]), [["W1", "Talks open", "WAR-WEARY"]]);
  // The slot for the dropped inject goes with it.
  assert.deepEqual(s.schedule.items.map((i) => i.at), [44, 30, 20]);
  assert.equal(s.schedule.items[0].inject, "W1");
  assert.equal(s.publicDiplomacy.windows.total, 1);
});

test("bad rankings are reported and still produce a well formed matrix", () => {
  const bad = spec();
  bad.delegations[0].rankings = [{ issue: "border", order: [2, 2, 9] }];
  assert.equal(specProblems(bad).length, 2);
  const s = cartridgeFromSpec(bad);
  assert.deepEqual(s.matrix.North.border, [2, 3, 1]);
  assert.deepEqual(s.matrix.North.transit, [1, 2]);
  assert.deepEqual(hard(s).filter((f) => /Matrix/.test(f.text)), []);
});

test("names that can't be ids, repeats and refuse-everything red lines are handled", () => {
  const odd = spec();
  odd.delegations[0].name = "Հայաստան";
  odd.delegations[1].name = "observer";
  odd.issues[1].key = "border";
  odd.delegations[0].redLines = [{ issue: "border", options: [0, 1, 2] }];
  const s = cartridgeFromSpec(odd);
  assert.deepEqual(s.delegations.map((d) => d.id), ["Delegation1", "Delegation2"]);
  assert.equal(new Set(s.issues.map((i) => i.id)).size, 2);
  assert.equal(s.delegations[0].name, "Հայաստան");
  assert.deepEqual(s.delegations[0].redLines, {});
});

test("an empty spec opens in the editor with problems rather than throwing", () => {
  const s = cartridgeFromSpec({});
  assert.ok(hard(s).length > 0);
  assert.equal(s.schedule, undefined);
});

const asking = (topic, extra = {}) => ({ done: false, topic, covered: [], question: `About ${topic}?`, ...extra });

test("answers build the brief and rewinding drops later ones", () => {
  let chat = { ...emptyChat(), question: asking("delegations") };
  chat.brief.idea = "A summit";
  chat = answerQuestion(chat, "  Two states  ");
  assert.equal(canDraft(chat), false);
  chat = answerQuestion({ ...chat, question: asking("issues") }, "Border and transit");
  assert.equal(canDraft(chat), true);
  assert.deepEqual(wireBrief(chat.brief).answers[0], { topic: "delegations", question: "About delegations?", answer: "Two states" });
  const back = rewind(chat, 0);
  assert.equal(back.brief.answers.length, 0);
  assert.equal(back.question.topic, "delegations");
});

test("an overlong question is trimmed before it is sent back", () => {
  const chat = answerQuestion({ ...emptyChat(), question: asking("issues", { question: "q".repeat(1500) }) }, "Water");
  assert.equal(wireBrief(chat.brief).answers[0].question.length, 1000);
});

test("a reply that arrives after cancelling is dropped", async () => {
  const ctl = new AbortController();
  const request = async (method) => {
    if (method === "POST") return { jobId: "j3" };
    ctl.abort();
    return { status: "done", result: 7 };
  };
  await assert.rejects(runJob(request, {}, { signal: ctl.signal, wait: async () => {} }), { name: "AbortError" });
});

test("a blank answer changes nothing; covered topics allow an early draft", () => {
  const chat = { ...emptyChat(), question: asking("timing", { covered: ["delegations", "issues"] }) };
  assert.equal(answerQuestion(chat, "   "), chat);
  assert.equal(canDraft(chat), true);
});

test("runJob polls until done, rides out a blip and surfaces a failure", async () => {
  const replies = [new Error("blip"), { status: "running" }, { status: "done", result: 7 }];
  const request = async (method) => {
    if (method === "POST") return { jobId: "j1" };
    const r = replies.shift();
    if (r instanceof Error) throw r;
    return r;
  };
  const wait = async () => {};
  assert.equal(await runJob(request, {}, { wait }), 7);
  const failing = async (method) => (method === "POST" ? { jobId: "j2" } : { status: "failed", error: "Declined." });
  await assert.rejects(runJob(failing, {}, { wait }), /Declined/);
});
