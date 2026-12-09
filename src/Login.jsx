/* Sign in / sign up against the Cognito user pool (src/auth.js). The role on
   the token (professor | student) comes from the backend's allow-list. */
import React, { useState } from "react";
import { authConfigured, signIn, signUp, confirmSignUp, resendCode, forgotPassword, resetPassword } from "./auth.js";
import { keepJoinWord } from "./pendingJoin.js";
import { appPath } from "./appPath.js";
import Wordmark from "./Wordmark.jsx";
import { COLOR, FONT, MONO, HUE } from "./theme.js";

const INPUT = { minHeight: 48, border: `1px solid ${COLOR.field}`, borderRadius: 8, padding: "0 14px", fontSize: 15, background: "#fff", color: COLOR.ink, width: "100%" };
const LINK = { color: COLOR.ink, background: "none", border: 0, padding: 0, cursor: "pointer", textDecoration: "underline", fontWeight: 600 };

function Field({ label, hint, style, required = true, ...props }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span style={{ fontSize: 13, fontWeight: 600 }}>
        {label}{hint && <span style={{ fontWeight: 400, color: COLOR.muted }}> {hint}</span>}
      </span>
      <input {...props} required={required} style={{ ...INPUT, ...style }} />
    </label>
  );
}

const TITLES = {
  signin: "Sign in", signup: "Create your account", confirm: "Confirm your email",
  forgot: "Reset your password", reset: "Choose a new password",
};
const ACTIONS = {
  signin: "Sign in", signup: "Create account", confirm: "Confirm",
  forgot: "Send reset code", reset: "Set password and sign in",
};

/* A professor invite link is <site>#invite=<email>. The email rides in the
   fragment so it never reaches the server or its logs. Read once, then cleared. */
function takeInvite() {
  const m = location.hash.match(/^#invite=(.+)$/);
  if (!m) return null;
  history.replaceState(null, "", `${appPath()}${location.search}`);
  try { return decodeURIComponent(m[1]); } catch { return null; }
}

/* Help on the sign-in page. At the Nov 17 play test professors got stuck
   signing in (wrong email, the code in spam, an invite link not opened), so
   the steps for each kind of user are one tap away from the form. */
function SignInHelp({ invited }) {
  const heading = (text) => <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.1em", color: COLOR.muted, marginBottom: 4 }}>{text}</div>;
  const step = (n, text) => (
    <li className="mb-1"><b style={{ fontFamily: MONO }}>{n}.</b> {text}</li>
  );
  return (
    <details className="text-sm rounded-xl p-4" open={invited}
      style={{ background: COLOR.surface, border: `1px solid ${COLOR.line}` }}>
      <summary className="cursor-pointer" style={{ fontWeight: 600 }}>How to sign in</summary>
      <div className="mt-3">
        {heading("PROFESSORS")}
        <ol className="mb-3 list-none p-0">
          {step(1, <>Open the <b>invite link</b> another professor sent you. It fills in your email, so use that exact address.</>)}
          {step(2, <>Choose <b>Create account</b>: your full name and a password of 8+ characters with a number.</>)}
          {step(3, <>We email you a <b>6-digit code</b>. Enter it to confirm. No email after a minute? Check spam, or choose <b>Send a new code</b>.</>)}
          {step(4, <>You land on your dashboard. Choose <b>New game</b>, pick a scenario, and give students the <b>join word</b> it shows.</>)}
        </ol>
        {heading("STUDENTS")}
        <ol className="mb-3 list-none p-0">
          {step(1, <>Choose <b>Create an account</b> and confirm your email with the 6-digit code.</>)}
          {step(2, <>Enter the <b>join word</b> your professor gives you, then wait in the lobby to be given a delegation.</>)}
        </ol>
        {heading("IF SOMETHING'S WRONG")}
        <ul className="list-none p-0" style={{ fontSize: 13, color: COLOR.muted }}>
          <li className="mb-1"><b>Signed in but no professor tools?</b> You were probably invited under a different email, or you made your account before the invite. Sign out and back in; if that doesn't fix it, ask the professor who invited you to check the address.</li>
          <li className="mb-1"><b>“Incorrect username or password”:</b> check the email for typos, or use <b>Forgot your password?</b></li>
          <li className="mb-1"><b>Already have an account?</b> Sign in instead of creating a new one. Each email can only have one account.</li>
        </ul>
      </div>
    </details>
  );
}

export default function Login({ onSignedIn }) {
  const [invite] = useState(takeInvite);
  const [mode, setMode] = useState(invite ? "signup" : "signin");
  const [email, setEmail] = useState(invite || "");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [joinWord, setJoinWord] = useState("");
  /* No join word on a game link: the game opens instead of the student home, so
     the word would sit unused and pull them into a game when they next go home. */
  const [gameLink] = useState(() => new URLSearchParams(location.search).has("game"));
  const askWord = !invite && !gameLink;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(authConfigured ? "" : "Sign-in isn't configured for this build (VITE_COGNITO_* missing).");
  const [info, setInfo] = useState(invite ? "You've been invited as a professor. Create your account with this email, or sign in if you already have one." : "");

  const go = (m, msg = "") => { setMode(m); setErr(""); setInfo(msg); setCode(""); };
  const run = async (fn) => {
    setBusy(true); setErr("");
    try { await fn(); }
    catch (e) {
      if (e.code === "UserNotConfirmedException") {
        resendCode(email).catch(() => {});
        go("confirm", `Your email isn't confirmed yet. We sent a new code to ${email.trim()}.`);
      } else setErr(e.message || "Something went wrong.");
    } finally { setBusy(false); }
  };
  const passwordOk = () => {
    if (password.length >= 8 && /\d/.test(password)) return true;
    setErr("Use at least 8 characters, including a number."); return false;
  };

  const submit = (e) => {
    e.preventDefault();
    // Kept before signing in: the student home reads it as soon as it appears.
    if (mode === "signin" || mode === "signup") keepJoinWord(askWord ? joinWord : "");
    if (mode === "signin") run(async () => onSignedIn(await signIn(email, password)));
    if (mode === "signup" && passwordOk()) run(async () => {
      await signUp({ email, password, name });
      go("confirm", `We sent a 6-digit code to ${email.trim()}.`);
    });
    if (mode === "confirm") run(async () => {
      await confirmSignUp(email, code);
      if (password) onSignedIn(await signIn(email, password));
      else go("signin", "Email confirmed. Sign in to continue.");
    });
    if (mode === "forgot") run(async () => {
      await forgotPassword(email);
      go("reset", `If an account exists for ${email.trim()}, we sent it a reset code.`);
    });
    if (mode === "reset" && passwordOk()) run(async () => {
      await resetPassword(email, code, password);
      onSignedIn(await signIn(email, password));
    });
  };

  const emailField = <Field label="Email" type="email" autoComplete="email" placeholder="name@university.edu" value={email} onChange={(e) => setEmail(e.target.value)} />;
  const codeField = <Field label="Code from your email" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />;
  const passwordField = (isNew) => (
    <Field label={mode === "reset" ? "New password" : "Password"} hint={isNew ? "8+ characters, with a number" : undefined}
      type="password" autoComplete={isNew ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
  );
  const swap = (m, text) => <button type="button" style={LINK} onClick={() => go(m)}>{text}</button>;

  return (
    <main className="ac min-h-screen flex flex-col items-center justify-center gap-6 px-4 py-8 text-left"
      style={{ background: COLOR.paper, color: COLOR.ink, fontFamily: FONT, fontSize: 15, lineHeight: 1.5, colorScheme: "light" }}>
      <div className="flex items-center gap-3">
        <Wordmark h="44px" />
        <span style={{ color: COLOR.muted, fontSize: 18 }}>accord</span>
      </div>
      <div className="w-full flex flex-col gap-4" style={{ maxWidth: 440 }}>
        <form onSubmit={submit} className="flex flex-col gap-4 rounded-xl p-6 sm:p-8"
          style={{ background: COLOR.surface, border: `1px solid ${COLOR.line}`, borderTop: `4px solid ${COLOR.gold}` }}>
          <div>
            <h1 className="text-2xl" style={{ margin: 0, color: COLOR.ink, letterSpacing: 0 }}>{TITLES[mode]}</h1>
            <div style={{ color: COLOR.muted }}>
              {mode === "signin" && <>New here? {swap("signup", "Create an account")}</>}
              {mode === "signup" && <>Already have an account? {swap("signin", "Sign in")}</>}
              {(mode === "confirm" || mode === "forgot" || mode === "reset") && swap("signin", "Back to sign in")}
            </div>
          </div>
          {info && <div className="rounded-lg px-3 py-2 text-sm" role="status" style={{ background: COLOR.goldSoft, color: COLOR.goldText }}>{info}</div>}

          {mode === "signup" && <Field label="Full name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}
          {(mode === "signin" || mode === "signup" || mode === "forgot") && emailField}
          {(mode === "confirm" || mode === "reset") && codeField}
          {mode === "signin" && passwordField(false)}
          {(mode === "signup" || mode === "reset") && passwordField(true)}
          {(mode === "signin" || mode === "signup") && askWord && (
            <Field label="Join word" hint="optional, takes you straight into your game" required={false}
              autoCapitalize="none" autoCorrect="off" spellCheck={false} value={joinWord} onChange={(e) => setJoinWord(e.target.value)}
              style={{ fontFamily: MONO, fontWeight: 700, fontSize: 17, letterSpacing: "0.12em" }} />
          )}

          <button type="submit" disabled={busy || !authConfigured} aria-busy={busy ? "true" : "false"} className="rounded-lg"
            style={{ minHeight: 50, background: HUE.blue.solid, color: "#fff", fontWeight: 600, fontSize: 16 }}>
            {ACTIONS[mode]}
          </button>
          {err && <div className="text-sm" role="alert" style={{ color: COLOR.redText }}>{err}</div>}

          <div className="text-sm">
            {mode === "signin" && <button type="button" style={{ ...LINK, fontWeight: 400, color: COLOR.muted }} onClick={() => go("forgot")}>Forgot your password?</button>}
            {mode === "confirm" && (
              <button type="button" style={LINK} disabled={busy}
                onClick={() => run(async () => { await resendCode(email); setInfo(`We sent a new code to ${email.trim()}.`); })}>Send a new code</button>
            )}
          </div>
        </form>
        <SignInHelp invited={!!invite} />
      </div>
    </main>
  );
}
