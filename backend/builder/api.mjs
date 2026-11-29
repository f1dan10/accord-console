/* The builder's two routes. API Gateway gives up after 30 seconds and writing
   a scenario takes minutes, so POST starts a job for the worker and the
   browser polls GET for the result. Professors only. */
import { TOPIC_IDS } from "./schema.mjs";
import { MAX_QUESTIONS } from "./prompt.mjs";

export const LIMITS = {
  idea: 2000,            // src/builder.js enforces the first three too
  notes: 20_000,
  answer: 2000,
  question: 1000,
  spec: 100_000,
  problems: 50,
  problem: 500,
};
/* Per professor per day, so a stuck browser or a shared password can't run up the bill. */
export const DAILY = { question: 200, draft: 20 };
export const STALE_MS = 11 * 60 * 1000;
const KEEP_SECONDS = 24 * 60 * 60;

const json = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const fail = (status, error) => { throw Object.assign(new Error(error), { status }); };
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function professor(event) {
  const c = event.requestContext?.authorizer?.jwt?.claims || {};
  if (!c.sub || c.token_use !== "id") fail(401, "Please sign in again.");
  if (c.role !== "professor") fail(403, "Only professors can build scenarios.");
  return c.sub;
}

const textField = (value, name, max, required) => {
  if (value === undefined && !required) return "";
  if (typeof value !== "string" || (required && !value.trim())) fail(400, `${name} is required.`);
  if (value.length > max) fail(400, `${name} is longer than ${max} characters.`);
  return value.trim();
};

/* Only the expected fields are kept, so nothing else reaches the model. */
function readInput(event) {
  let body;
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body || "", "base64").toString() : event.body;
    body = JSON.parse(raw || "{}");
  } catch { fail(400, "The request wasn't valid JSON."); }
  if (!isObj(body) || !Object.hasOwn(DAILY, body.kind)) fail(400, "Unknown request kind.");
  const b = isObj(body.brief) ? body.brief : fail(400, "The brief is missing.");
  const answers = b.answers ?? [];
  if (!Array.isArray(answers) || answers.length > MAX_QUESTIONS) fail(400, `At most ${MAX_QUESTIONS} answers.`);
  const brief = {
    idea: textField(b.idea, "The idea", LIMITS.idea, true),
    notes: textField(b.notes, "The notes", LIMITS.notes, false),
    answers: answers.map((a) => {
      if (!isObj(a) || !TOPIC_IDS.includes(a.topic)) fail(400, "An answer has an unknown topic.");
      return {
        topic: a.topic,
        question: textField(a.question, "A question", LIMITS.question, true),
        answer: textField(a.answer, "An answer", LIMITS.answer, true),
      };
    }),
  };
  if (body.kind !== "draft" || body.repair === undefined) return { kind: body.kind, brief };
  const { spec, problems } = isObj(body.repair) ? body.repair : {};
  if (!isObj(spec) || JSON.stringify(spec).length > LIMITS.spec) fail(400, "The draft to repair is missing or too large.");
  if (!Array.isArray(problems) || !problems.length) fail(400, "There are no problems to repair.");
  return {
    kind: body.kind,
    brief,
    repair: { spec, problems: problems.slice(0, LIMITS.problems).map((p) => String(p).slice(0, LIMITS.problem)) },
  };
}

export function makeApi(store, { invoke, newId, now = Date.now, daily = DAILY }) {
  const routes = {
    "POST /builder/jobs": async (userId, event) => {
      const input = readInput(event);
      const ts = now();
      const ttl = Math.floor(ts / 1000) + KEEP_SECONDS;
      const day = new Date(ts).toISOString().slice(0, 10);
      if (!(await store.countUse(`${userId}#${day}#${input.kind}`, daily[input.kind], ttl))) {
        fail(429, "You've reached today's limit for the AI builder. It resets at midnight UTC.");
      }
      const jobId = newId();
      await store.createJob({ id: jobId, ownerId: userId, status: "pending", input, createdAt: ts, ttl });
      try { await invoke(jobId); }
      catch (e) {
        console.error("worker invoke failed", e);
        await store.finishJob(jobId, { status: "failed", error: "Couldn't start the AI request. Try again." });
        fail(502, "Couldn't start the AI request. Try again.");
      }
      return json(202, { jobId });
    },
    "GET /builder/jobs/{jobId}": async (userId, event) => {
      const job = await store.getJob(event.pathParameters?.jobId || "");
      if (!job || job.ownerId !== userId) fail(404, "Not found.");
      if (job.status === "done") return json(200, { status: "done", result: job.result });
      if (job.status === "failed") return json(200, { status: "failed", error: job.error });
      // A worker that timed out or crashed never reports back.
      if (now() - job.createdAt > STALE_MS) return json(200, { status: "failed", error: "The AI took too long. Try again." });
      return json(200, { status: job.status });
    },
  };

  return async (event) => {
    const route = routes[event.routeKey];
    if (!route) return json(404, { error: "Not found." });
    try {
      return await route(professor(event), event);
    } catch (e) {
      if (e.status) return json(e.status, { error: e.message });
      console.error("builder api error", event.routeKey, e);
      return json(500, { error: "Something went wrong. Try again." });
    }
  };
}
