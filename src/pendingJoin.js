/* A join word typed on the sign-in screen, held for this tab until the student
   home picks it up (sign-up has an email-code step in between). */
const KEY = "accord-join-word";

export function keepJoinWord(word) {
  try {
    const w = String(word || "").trim();
    if (w) sessionStorage.setItem(KEY, w);
    else sessionStorage.removeItem(KEY);
  } catch { /* storage blocked: the student types it again on their home screen */ }
}

/* Read it once. */
export function takeJoinWord() {
  try {
    const w = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return w || "";
  } catch { return ""; }
}
