/* The two shapes the model must answer in (structured outputs). Everything is
   required and closed, and ids are plain keys: src/cartridge.js
   (cartridgeFromSpec) turns a spec into a cartridge. */

export const TOPIC_IDS = ["framing", "delegations", "issues", "options", "priorities", "timing", "audience", "events"];
export const POSTURES = ["Reassure", "Pressure", "Defend", "Condemn", "Signal flexibility"]; // same list as src/cartridge.js

const text = (description) => ({ type: "string", ...(description && { description }) });
const int = (description) => ({ type: "integer", ...(description && { description }) });
const list = (items, description) => ({ type: "array", items, ...(description && { description }) });
const object = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });

const choice = object({
  label: text("A few words naming the choice."),
  detail: text("The full content of the choice in one to three sentences."),
});

export const QUESTION_SCHEMA = object({
  done: { type: "boolean", description: "True when enough is settled to write the scenario." },
  topic: { type: "string", enum: TOPIC_IDS },
  covered: list({ type: "string", enum: TOPIC_IDS }, "Topics already settled by the idea, notes or answers."),
  question: text("The next question, or when done, one sentence saying the draft is ready to write."),
  why: text("One sentence on how this choice shapes the game."),
  recommended: choice,
  alternative: choice,
});

const postureList = list({ type: "string", enum: POSTURES });

export const SPEC_SCHEMA = object({
  title: text(),
  minutes: int("Length of the session in minutes, 5 to 300."),
  windowMinutes: int("Length of each press window in minutes."),
  context: text("The setting in one phrase; the press room grades statements against it."),
  issues: list(object({
    key: text("Short lowercase identifier, unique, letters only."),
    label: text(),
    options: list(object({
      text: text("The position."),
      short: text("At most 14 characters."),
    }), "Ordered from one extreme to the other."),
  })),
  delegations: list(object({
    name: text(),
    flag: text("One flag emoji."),
    mediator: { type: "boolean" },
    ministryTitle: text("The office that speaks for the delegation."),
    speaker: text("How that office is named in a sentence, starting with 'The'."),
    audience: text("The home audience this delegation answers to."),
    audienceDispatch: text("Two or three sentences on what that audience currently thinks."),
    noDealPct: int("How good no agreement is for them, 0 to 100."),
    priority: text("Key of the issue that matters most to them."),
    rankings: list(object({
      issue: text("An issue key."),
      order: list(int(), "Every option index of that issue, starting at 0, most preferred first."),
    }), "One entry per issue."),
    redLines: list(object({
      issue: text("An issue key."),
      options: list(int(), "Option indexes this delegation refuses to sign."),
    })),
  })),
  moods: list(object({
    name: text("One or two words."),
    dispatch: text("What the international public currently thinks."),
    we: { type: "number", description: "Weight on evidence, 0.5 to 1.5." },
    wl: { type: "number", description: "Weight on logic, 0.5 to 1.5." },
    wp: { type: "number", description: "Weight on persuasion, 0.5 to 1.5." },
    favored: postureList,
    penalized: postureList,
  })),
  defaultMood: text("Name of the mood in force at the start."),
  injects: list(object({
    tag: text("Dateline such as 'FLASH — GENEVA'."),
    title: text("Headline."),
    body: text("The dispatch, two to four sentences."),
    reaction: text("How the press reacts, one or two sentences."),
    mood: text("A mood name this news shifts the public to, or an empty string."),
  })),
  schedule: list(object({
    at: int("Minutes remaining on the clock when this fires."),
    kind: { type: "string", enum: ["inject", "window", "announce", "note"] },
    inject: int("For kind inject, the position of the inject in the injects list starting at 0; otherwise -1."),
    text: text("For announce or note, the message; otherwise an empty string."),
  })),
});
