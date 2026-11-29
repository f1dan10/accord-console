/* One structured-output request to Claude on Amazon Bedrock. */
import { betaRefusalFallbackMiddleware } from "@anthropic-ai/sdk";
import { AnthropicBedrock } from "@anthropic-ai/bedrock-sdk";

/* An error whose message is safe and useful to show the professor. */
export class ModelError extends Error {}

export function bedrockClient({ region, fallbackModel }) {
  return new AnthropicBedrock({
    awsRegion: region,
    timeout: 9 * 60 * 1000, // inside the worker's 10 minute limit
    maxRetries: 1,
    // Bedrock has no server-side fallback: a refused request is retried here.
    middleware: fallbackModel ? [betaRefusalFallbackMiddleware([{ model: fallbackModel }])] : [],
  });
}

function explain(err) {
  if (err?.status === 403 || err?.status === 404) {
    return "The AI model isn't available to this AWS account. Check Bedrock model access.";
  }
  if (err?.status === 429 || err?.status >= 500) return "The AI service is busy. Try again in a minute.";
  return "The AI request failed. Try again.";
}

export function makeAsk(client, model) {
  return async ({ system, prompt, schema, effort, maxTokens }) => {
    let message;
    try {
      // Streamed so a long draft can't hit an idle HTTP timeout.
      message = await client.beta.messages.stream({
        model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: "user", content: prompt }],
        output_config: { effort, format: { type: "json_schema", schema } },
      }).finalMessage();
    } catch (err) {
      console.error("model call failed", err?.status, err?.message);
      throw new ModelError(explain(err));
    }
    console.log("model usage", message.model, message.stop_reason, JSON.stringify(message.usage));
    if (message.stop_reason === "refusal") throw new ModelError("The AI declined this request. Try describing the scenario differently.");
    if (message.stop_reason === "max_tokens") throw new ModelError("The AI's answer was cut off. Try again, or ask for fewer delegations or issues.");
    // After a fallback, only what follows the last switch is the answer.
    const from = message.content.findLastIndex((b) => b.type === "fallback") + 1;
    const out = message.content.slice(from).filter((b) => b.type === "text").map((b) => b.text).join("");
    try { return JSON.parse(out); }
    catch { throw new ModelError("The AI's answer couldn't be read. Try again."); }
  };
}
