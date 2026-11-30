/* The AI scenario builder's client side. The server keeps no conversation:
   the "brief" held here (the opening idea and each answered question) is sent
   with every request, so going back to an earlier answer is just dropping the
   ones after it. */

export const MAX_IDEA_CHARS = 2000;      // backend/builder/api.mjs enforces the same caps
export const MAX_ANSWER_CHARS = 2000;
export const MAX_QUESTIONS = 15;
export const MAX_QUESTION_CHARS = 1000;  // the API's cap on a question sent back to it

export const TOPICS = {
  framing: "Setting",
  delegations: "Who plays",
  issues: "Issues",
  options: "Options",
  priorities: "Priorities and red lines",
  timing: "Timing",
  audience: "Public mood",
  events: "Breaking news",
};

export const emptyChat = () => ({ brief: { idea: "", answers: [] }, question: null });

export const choiceText = (c) => (c?.detail ? `${c.label}: ${c.detail}` : c?.label || "");

export function answerQuestion(chat, text) {
  const answer = String(text || "").trim().slice(0, MAX_ANSWER_CHARS);
  if (!answer || !chat.question) return chat;
  const { topic, question } = chat.question;
  return {
    brief: { ...chat.brief, answers: [...chat.brief.answers, { topic, question, answer, asked: chat.question }] },
    question: null,
  };
}

/* Return to question `index`: it is asked again and later answers are dropped. */
export function rewind(chat, index) {
  const a = chat.brief.answers[index];
  if (!a) return chat;
  return { brief: { ...chat.brief, answers: chat.brief.answers.slice(0, index) }, question: a.asked };
}

/* A draft is worth offering once who plays and what they negotiate are known,
   whether the professor answered those questions or said so up front. */
export function canDraft(chat) {
  if (chat.question?.done) return true;
  if (chat.brief.answers.length >= MAX_QUESTIONS) return true;
  const settled = new Set([...(chat.question?.covered || []), ...chat.brief.answers.map((a) => a.topic)]);
  return settled.has("delegations") && settled.has("issues");
}

/* The brief as the API takes it, without the stored copies of each question. */
export const wireBrief = (brief) => ({
  idea: brief.idea,
  // Nothing limits how long the model's question is, so it is trimmed to fit.
  answers: brief.answers.map(({ topic, question, answer }) => ({ topic, question: question.slice(0, MAX_QUESTION_CHARS), answer })),
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* Start a background job and wait for its result. `request` is api() from
   api.js. A few failed polls are ridden out, since the job keeps running. */
export async function runJob(request, payload, { signal, pollMs = 1500, timeoutMs = 11 * 60 * 1000, wait = sleep } = {}) {
  const { jobId } = await request("POST", "/builder/jobs", payload);
  const deadline = Date.now() + timeoutMs;
  let misses = 0;
  const stopIfCancelled = () => { if (signal?.aborted) throw new DOMException("Cancelled", "AbortError"); };
  while (Date.now() < deadline) {
    await wait(pollMs);
    stopIfCancelled();
    let job;
    try { job = await request("GET", `/builder/jobs/${encodeURIComponent(jobId)}`); misses = 0; }
    catch (e) {
      if (++misses >= 4 || e.status === 404) throw e;
      continue;
    }
    stopIfCancelled(); // cancelled while this reply was on its way
    if (job.status === "done") return job.result;
    if (job.status === "failed") throw new Error(job.error || "The AI request failed. Try again.");
  }
  throw new Error("The AI took too long. Try again.");
}

/* ---- saved chat ---- one unfinished conversation per account, kept in this
   browser, so people who share a computer don't see each other's. */
const storeKey = (userId) => `accord-builder-chat:${userId}`;

export function loadChat(userId) {
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey(userId)));
    return saved?.brief?.idea && Array.isArray(saved.brief.answers) ? saved : null;
  } catch { return null; }
}
export function saveChat(userId, chat) {
  try { localStorage.setItem(storeKey(userId), JSON.stringify(chat)); } catch { /* private window: the chat just isn't kept */ }
}
export function clearChat(userId) {
  try { localStorage.removeItem(storeKey(userId)); } catch { /* nothing to clear */ }
}
