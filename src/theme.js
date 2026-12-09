/* Shared look of the redesigned screens: Inter for text, JetBrains Mono for
   clocks, codes and figures, on warm paper with a dark header and gold accent.
   The fonts are loaded in index.html. */

export const FONT = "'Inter', system-ui, sans-serif";
export const MONO = "'JetBrains Mono', ui-monospace, monospace";

export const COLOR = {
  ink: "#25292a",        // text and primary buttons on light grounds
  deep: "#16204A",       // headers and the projector: deep navy
  night: "#1E2B62",      // dark cards on light grounds and the projector's panels
  paper: "#FAF7F0",      // page ground
  surface: "#FFFDF8",    // cards
  line: "#dcd3bf",       // card borders and tracks
  field: "#a9a293",      // input and secondary button borders
  muted: "#4a4d4a",      // secondary text on light
  onDarkMuted: "#b9bdb8",
  onDarkSoft: "#d6d9d4",
  gold: "#F8BB04",
  goldSoft: "#FDE7B6",
  goldText: "#5a4300",
  green: "#2F6F55",
  greenSoft: "#dcebe3",
  greenText: "#1f4d3b",
  red: "#B23A26",
  redSoft: "#fbeee9",
  redText: "#8a2a1a",
};

/* Section colors, so each place you can navigate to has its own hue: the nav
   item, its section's top edge and its heading share it. solid carries white
   text, text reads on soft or paper, light reads on the dark header. All pass
   WCAG AA. */
export const HUE = {
  blue:   { solid: "#1F5FBF", soft: "#E1ECFB", text: "#16478F", light: "#8DB4F5" },
  teal:   { solid: "#0E7268", soft: "#D9F1EC", text: "#0A5148", light: "#6FD3C3" },
  violet: { solid: "#6B3FBF", soft: "#ECE4FA", text: "#4E2C8F", light: "#BFA3F5" },
  orange: { solid: "#B8470F", soft: "#FCE6D8", text: "#8A340A", light: "#F5A473" },
  pink:   { solid: "#A8306A", soft: "#F8E1EC", text: "#7D2250", light: "#F29BC4" },
  green:  { solid: "#2F6F55", soft: "#DCEBE3", text: "#1F4D3B", light: "#7CC9A5" },
};

/* Which hue each section id wears: the professor dashboard and the
   facilitator console (Run is blue, Watch teal, Manage violet). */
/* Primary buttons wear the hue of the section they sit in: Panel and each
   screen set --hue; blue where nothing does. */
export const PRIMARY = "var(--hue, #1F5FBF)";

export const SECTION_HUE = {
  "sec-games": HUE.blue, "sec-scenarios": HUE.teal, "sec-professors": HUE.violet,
  "sec-now": HUE.blue, "sec-clock": HUE.blue, "pz-schedule": HUE.blue, "pz-messages": HUE.blue, "sec-injects": HUE.blue,
  "sec-standings": HUE.teal, "pz-injects": HUE.teal, "pz-chat": HUE.teal, "sec-cred": HUE.teal,
  "sec-players": HUE.violet, "sec-seats": HUE.violet, "sec-end": HUE.violet, "sec-calibration": HUE.violet,
};
