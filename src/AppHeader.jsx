/* The dark bar across the top of the signed-in screens: wordmark, section
   links, and whoever is signed in. */
import React from "react";
import Wordmark from "./Wordmark.jsx";
import { COLOR } from "./theme.js";

export default function AppHeader({ name, role, onSignOut, sections = [], active, onSection }) {
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 md:px-8 py-3"
      style={{ background: COLOR.deep, color: COLOR.paper, borderBottom: `3px solid ${COLOR.gold}` }}>
      <div className="flex items-center gap-2">
        <Wordmark light h="28px" />
        <span style={{ color: COLOR.onDarkMuted }}>accord</span>
      </div>
      {sections.length > 0 && (
        <nav aria-label="Main" className="flex flex-wrap gap-1">
          {sections.map(([id, label]) => {
            const on = active === id;
            return (
              <button key={id} onClick={() => onSection(id)} aria-current={on ? "true" : undefined}
                className="rounded-lg px-3.5 py-2 text-sm"
                style={{ background: on ? COLOR.gold : "transparent", color: on ? COLOR.deep : COLOR.paper, fontWeight: on ? 600 : 400 }}>
                {label}
              </button>
            );
          })}
        </nav>
      )}
      <div className="flex flex-wrap items-center gap-3 text-sm" style={{ marginLeft: "auto" }}>
        <span>{name}</span>
        <span className="rounded-md px-2 py-0.5" style={{ border: `1px solid ${COLOR.gold}`, color: COLOR.gold, fontSize: 11, fontWeight: 600 }}>{role}</span>
        <button onClick={onSignOut} className="underline" style={{ background: "none", color: COLOR.onDarkMuted, padding: 0 }}>Sign out</button>
      </div>
    </header>
  );
}
