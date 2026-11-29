/* Build a scenario by chatting: the professor says what game they want, the AI
   asks one question at a time with a recommended answer, an alternative and a
   box for their own, then writes a draft. The draft opens in the editor like an
   upload would; nothing is saved from here. Talks to backend/builder. */
import React, { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { cartridgeFromSpec, checkCartridge, specProblems } from "./cartridge.js";
import {
  TOPICS, MAX_IDEA_CHARS, MAX_NOTES_CHARS, MAX_ANSWER_CHARS, MAX_QUESTIONS,
  emptyChat, answerQuestion, rewind, canDraft, choiceText, wireBrief, runJob,
  loadChat, saveChat, clearChat,
} from "./builder.js";

const ERR = "#ff8a70";
const LINE = "#3a3f40";

const problemsIn = (spec) => {
  const cartridge = cartridgeFromSpec(spec);
  const problems = [...specProblems(spec), ...checkCartridge(cartridge).filter((f) => f.level === "hard").map((f) => f.text)];
  return { cartridge, problems };
};

/* Enter sends, Shift+Enter starts a new line. */
const onEnter = (e, send) => {
  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
};

/* One of the two suggested answers. */
function Choice({ choice, tag, primary, onPick, ui }) {
  if (!choice?.label) return null;
  return (
    <button onClick={() => onPick(choiceText(choice))} className="text-left p-3 rounded"
      style={{ ...ui.BTN_SECONDARY, ...(primary && { border: `2px solid ${ui.GOLD}` }), display: "block", width: "100%" }}>
      <span className="block text-xs tracking-widest" style={{ color: primary ? ui.GOLD : "#c9c4b8", fontFamily: ui.MONO_FONT }}>{tag}</span>
      <span className="block font-bold mt-1" style={{ fontFamily: ui.BODY_HI }}>{choice.label}</span>
      {choice.detail && <span className="block mt-1" style={{ opacity: 0.8 }}>{choice.detail}</span>}
    </button>
  );
}

export default function ScenarioChat({ ui, onBuilt, onCancel }) {
  const [chat, setChat] = useState(() => loadChat() || emptyChat());
  const [idea, setIdea] = useState("");
  const [own, setOwn] = useState("");
  const [busy, setBusy] = useState("");   // status line while a request runs
  const [error, setError] = useState(null); // { message, retry }
  const request = useRef(null);
  const end = useRef(null);
  const { brief, question } = chat;
  const started = !!brief.idea;

  useEffect(() => { if (brief.idea) saveChat(chat); }, [chat, brief.idea]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [brief.answers.length, question, busy]);

  /* One request at a time; a stopped or replaced one reports nothing. */
  const run = async (status, work, retry) => {
    request.current?.abort();
    const ctl = new AbortController();
    request.current = ctl;
    setBusy(status); setError(null);
    try {
      await work(ctl.signal);
    } catch (e) {
      if (!ctl.signal.aborted) setError({ message: e.message, retry });
    }
    if (request.current === ctl) setBusy("");
  };

  const ask = (from) => {
    if (from.brief.answers.length >= MAX_QUESTIONS) return;
    run(from.brief.answers.length ? "Thinking about the next question" : "Reading your idea", async (signal) => {
      const next = await runJob(api, { kind: "question", brief: wireBrief(from.brief) }, { signal });
      setChat((c) => ({ ...c, question: next }));
    }, () => ask(from));
  };

  const draft = () => {
    const from = chat;
    run("Writing the scenario. This takes a few minutes; keep this page open", async (signal) => {
      const sent = wireBrief(from.brief);
      let spec = await runJob(api, { kind: "draft", brief: sent }, { signal });
      let result = problemsIn(spec);
      if (result.problems.length) {
        setBusy("Checking the draft and fixing problems");
        try {
          const fixed = await runJob(api, { kind: "draft", brief: sent, repair: { spec, problems: result.problems } }, { signal });
          const again = problemsIn(fixed);
          if (again.problems.length <= result.problems.length) { spec = fixed; result = again; }
        } catch (e) {
          // The first draft is still usable: the editor lists what is wrong with it.
          if (signal.aborted) throw e;
        }
      }
      // Saved directly: opening the editor unmounts this chat before an effect could.
      saveChat({ ...(loadChat() || from), spec });
      onBuilt(result.cartridge);
    }, draft);
  };

  const start = () => {
    const text = idea.trim();
    if (!text) return;
    const next = { ...emptyChat(), brief: { ...brief, idea: text } };
    setChat(next);
    ask(next);
  };

  const answer = (text) => {
    const next = answerQuestion(chat, text);
    if (next === chat) return;
    setOwn("");
    setChat(next);
    ask(next);
  };

  const stop = () => { request.current?.abort(); setBusy(""); setError(null); };

  const change = (index) => { stop(); setOwn(chat.brief.answers[index].answer); setChat(rewind(chat, index)); };

  const startOver = () => {
    if (!window.confirm("Clear this chat and start over?")) return;
    stop(); clearChat(); setChat(emptyChat()); setIdea(""); setOwn("");
  };

  const field = { ...ui.INPUT, width: "100%", resize: "vertical" };
  const lab = { fontFamily: ui.MONO_FONT, fontSize: 11, letterSpacing: "0.12em", opacity: 0.75 };
  const mine = { background: "#31383a", borderRadius: 8, marginLeft: "auto", maxWidth: "85%", width: "fit-content" };
  const theirs = { border: `1px solid ${LINE}`, borderRadius: 8, maxWidth: "85%", width: "fit-content" };
  const canWrite = started && canDraft(chat);

  const notes = (
    <details className="mt-3">
      <summary className="cursor-pointer text-xs" style={{ opacity: 0.75 }}>
        Add your own notes or sources{brief.notes ? ` (${brief.notes.length.toLocaleString()} characters)` : " (optional)"}
      </summary>
      <textarea value={brief.notes} maxLength={MAX_NOTES_CHARS} rows={5} aria-label="Notes or sources"
        onChange={(e) => setChat((c) => ({ ...c, brief: { ...c.brief, notes: e.target.value } }))}
        style={field} className="px-3 py-2 rounded mt-2"
        placeholder="Paste background, recent events or a reading. The AI relies on these over its own memory." />
    </details>
  );

  return (
    <div>
      <div className="flex items-baseline justify-between flex-wrap gap-2 mb-1">
        <h3 className="font-bold tracking-wide" style={{ fontFamily: ui.HEAD_FONT, letterSpacing: "0.06em" }}>BUILD WITH AI</h3>
        {started && brief.answers.length > 0 && <span className="text-xs" style={{ opacity: 0.7 }}>{brief.answers.length} answered</span>}
      </div>
      <p className="text-xs mb-3" style={{ opacity: 0.7 }}>
        The AI works from what it learned in training and can't search the web, so it may be out of date or wrong.
        Check the facts and rankings in the editor before class.
      </p>

      {!started ? (
        <>
          <label className="block">
            <span style={lab}>WHAT GAME DO YOU WANT TO BUILD?</span>
            <textarea value={idea} onChange={(e) => setIdea(e.target.value)} onKeyDown={(e) => onEnter(e, start)}
              maxLength={MAX_IDEA_CHARS} rows={3} style={field} className="px-3 py-2 rounded mt-1"
              placeholder="I want to build a game about peace talks between Armenia and Azerbaijan" />
          </label>
          {notes}
        </>
      ) : (
        <>
          <div className="flex flex-col gap-2" role="log" aria-label="Chat">
            <div className="px-3 py-2" style={mine}>{brief.idea}</div>
            {brief.answers.map((a, i) => (
              <React.Fragment key={i}>
                <div className="px-3 py-2" style={theirs}>{a.question}</div>
                <div className="px-3 py-2" style={mine}>
                  <div style={{ whiteSpace: "pre-wrap" }}>{a.answer}</div>
                  <button onClick={() => change(i)} className="text-xs mt-1 underline"
                    style={{ background: "none", border: 0, padding: 0, color: ui.GOLD }}>Change</button>
                </div>
              </React.Fragment>
            ))}
          </div>

          {question && !busy && (
            <div className="mt-3">
              <div className="px-3 py-2" style={theirs}>
                {!question.done && <div className="text-xs mb-1" style={lab}>{(TOPICS[question.topic] || "").toUpperCase()}</div>}
                <div className="font-bold" style={{ fontFamily: ui.BODY_HI }}>{question.question}</div>
                {!question.done && question.why && <div className="text-xs mt-1" style={{ opacity: 0.75 }}>{question.why}</div>}
              </div>
              {!question.done && (
                <div className="flex flex-col gap-2 mt-2">
                  <Choice choice={question.recommended} tag="RECOMMENDED" primary onPick={answer} ui={ui} />
                  <Choice choice={question.alternative} tag="ALTERNATIVE" onPick={answer} ui={ui} />
                  <div className="p-3 rounded" style={{ border: `1px solid ${LINE}` }}>
                    <label className="block">
                      <span style={lab}>OR WRITE YOUR OWN</span>
                      <textarea value={own} onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => onEnter(e, () => answer(own))}
                        maxLength={MAX_ANSWER_CHARS} rows={2} style={field} className="px-3 py-2 rounded mt-1"
                        placeholder="Type your own answer" />
                    </label>
                    <button onClick={() => answer(own)} disabled={!own.trim()} className="px-3 py-2 rounded text-sm mt-2"
                      style={ui.BTN_SECONDARY}>Use my answer</button>
                  </div>
                </div>
              )}
            </div>
          )}

          {!question && !busy && !error && brief.answers.length >= MAX_QUESTIONS && (
            <div className="mt-3" role="status">That's every question. The scenario is ready to write.</div>
          )}
          {notes}
        </>
      )}

      {busy && <div className="mt-3" role="status" style={{ color: ui.GOLD }}>{busy}…</div>}
      {error && (
        <div className="mt-3 p-3 rounded" role="alert" style={{ border: `1px solid ${ERR}`, color: ERR }}>
          {error.message}
          <button onClick={error.retry} className="px-3 py-1 rounded text-xs ml-3" style={ui.BTN_SECONDARY}>Try again</button>
        </div>
      )}
      <div ref={end} />

      <div className="flex gap-2 flex-wrap mt-5 pt-3" style={{ borderTop: "1px solid #34393a" }}>
        {!started && (
          <button onClick={start} disabled={!idea.trim()} className="px-3 py-2 rounded text-sm font-bold" style={ui.BTN_PRIMARY}>Start</button>
        )}
        {canWrite && !busy && (
          <button onClick={draft} className="px-3 py-2 rounded text-sm font-bold" style={ui.BTN_PRIMARY}>
            {question && !question.done ? "Draft it now" : "Write the scenario"}
          </button>
        )}
        {started && !busy && !question && !error && brief.answers.length < MAX_QUESTIONS && (
          <button onClick={() => ask(chat)} className="px-3 py-2 rounded text-sm" style={ui.BTN_SECONDARY}>Continue the questions</button>
        )}
        {chat.spec && !busy && (
          <button onClick={() => onBuilt(cartridgeFromSpec(chat.spec))} className="px-3 py-2 rounded text-sm" style={ui.BTN_SECONDARY}>
            Open the last draft
          </button>
        )}
        {busy && <button onClick={stop} className="px-3 py-2 rounded text-sm" style={ui.BTN_SECONDARY}>Stop waiting</button>}
        {started && <button onClick={startOver} className="px-3 py-2 rounded text-sm" style={ui.BTN_SECONDARY}>Start over</button>}
        <button onClick={onCancel} className="px-3 py-2 rounded text-sm" style={ui.BTN_SECONDARY}>Close</button>
      </div>
    </div>
  );
}
