/* Runs one job: asks the model and stores the answer. It never throws, since a
   Lambda retry would pay for the same request again. */
import { QUESTION_SCHEMA, SPEC_SCHEMA } from "./schema.mjs";
import { QUESTION_SYSTEM, DRAFT_SYSTEM, questionPrompt, draftPrompt } from "./prompt.mjs";
import { ModelError } from "./model.mjs";

export function requestFor({ kind, brief, repair }) {
  if (kind === "question") {
    return { system: QUESTION_SYSTEM, prompt: questionPrompt(brief), schema: QUESTION_SCHEMA, effort: "low", maxTokens: 8000 };
  }
  return { system: DRAFT_SYSTEM, prompt: draftPrompt(brief, repair), schema: SPEC_SCHEMA, effort: "high", maxTokens: 64_000 };
}

export function makeWorker(store, ask) {
  return async ({ jobId }) => {
    // Claiming is conditional, so a repeated delivery does nothing.
    if (!(await store.claimJob(jobId))) return;
    try {
      const job = await store.getJob(jobId);
      const result = await ask(requestFor(job.input));
      await store.finishJob(jobId, { status: "done", result });
    } catch (e) {
      if (!(e instanceof ModelError)) console.error("builder job failed", jobId, e);
      await store.finishJob(jobId, {
        status: "failed",
        error: e instanceof ModelError ? e.message : "Something went wrong. Try again.",
      });
    }
  };
}
