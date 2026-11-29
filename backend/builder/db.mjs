/* DynamoDB store for builder jobs and daily usage counts, in one table keyed by
   id. Both expire through the ttl attribute. */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";

export function dynamoStore(TableName, client = DynamoDBDocumentClient.from(new DynamoDBClient({}))) {
  const send = (command) => client.send(command);
  // A condition that doesn't hold is an expected answer, not an error.
  const attempt = async (command) => {
    try { await send(command); return true; }
    catch (e) { if (e.name === "ConditionalCheckFailedException") return false; throw e; }
  };
  return {
    countUse: (key, limit, ttl) => attempt(new UpdateCommand({
      TableName,
      Key: { id: `usage#${key}` },
      UpdateExpression: "SET #ttl = :ttl ADD #n :one",
      ConditionExpression: "attribute_not_exists(#n) OR #n < :limit",
      ExpressionAttributeNames: { "#ttl": "ttl", "#n": "uses" },
      ExpressionAttributeValues: { ":ttl": ttl, ":one": 1, ":limit": limit },
    })),
    // input and result are stored as JSON text so any shape round-trips.
    createJob: ({ input, ...job }) => send(new PutCommand({ TableName, Item: { ...job, input: JSON.stringify(input) } })),
    async getJob(id) {
      if (id.startsWith("usage#")) return null;
      const { Item } = await send(new GetCommand({ TableName, Key: { id }, ConsistentRead: true }));
      if (!Item) return null;
      return { ...Item, input: JSON.parse(Item.input), result: Item.result && JSON.parse(Item.result) };
    },
    claimJob: (id) => attempt(new UpdateCommand({
      TableName,
      Key: { id },
      UpdateExpression: "SET #s = :running",
      ConditionExpression: "#s = :pending",
      ExpressionAttributeNames: { "#s": "status" },
      ExpressionAttributeValues: { ":running": "running", ":pending": "pending" },
    })),
    finishJob: (id, { status, result, error }) => send(new UpdateCommand({
      TableName,
      Key: { id },
      UpdateExpression: "SET #s = :s, #o = :o",
      ExpressionAttributeNames: { "#s": "status", "#o": status === "done" ? "result" : "error" },
      ExpressionAttributeValues: { ":s": status, ":o": status === "done" ? JSON.stringify(result) : error },
    })),
  };
}
