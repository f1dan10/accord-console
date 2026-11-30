import { test } from "node:test";
import assert from "node:assert/strict";
import { appPath } from "./appPath.js";

test("a doubled leading slash can't turn a game address into another host", () => {
  assert.equal(appPath("//"), "/");
  assert.equal(appPath("///play"), "/play");
  const url = new URL(`${appPath("//")}?game=g1`, "http://localhost:5173//");
  assert.equal(url.href, "http://localhost:5173/?game=g1");
});

test("ordinary paths are left alone", () => {
  assert.equal(appPath("/"), "/");
  assert.equal(appPath("/accord/index.html"), "/accord/index.html");
});
