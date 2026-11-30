/* Lambda entry points: index.api (HTTP routes) and index.worker (one job). */
import { randomUUID } from "node:crypto";
import { LambdaClient, InvokeCommand } from "@aws-sdk/client-lambda";
import { makeApi } from "./api.mjs";
import { makeWorker } from "./worker.mjs";
import { bedrockClient, makeAsk } from "./model.mjs";
import { dynamoStore } from "./db.mjs";

const { JOBS_TABLE, WORKER_FUNCTION, MODEL_ID, FALLBACK_MODEL_ID, AWS_REGION } = process.env;
const store = dynamoStore(JOBS_TABLE);
const lambda = new LambdaClient({});

export const api = makeApi(store, {
  newId: randomUUID,
  invoke: (jobId) => lambda.send(new InvokeCommand({
    FunctionName: WORKER_FUNCTION,
    InvocationType: "Event",
    Payload: JSON.stringify({ jobId }),
  })),
});

let run;
export const worker = (event) => {
  run ??= makeWorker(store, makeAsk(bedrockClient({ region: AWS_REGION, fallbackModel: FALLBACK_MODEL_ID }), MODEL_ID));
  return run(event);
};
