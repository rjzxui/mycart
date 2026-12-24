import test from "node:test";
import assert from "node:assert/strict";
import { applyTheme, nextThemeMode, resolveTheme } from "../src/app/lib/theme.js";

test("theme mode cycles through light, dark, and system", () => {
  assert.equal(nextThemeMode("light"), "dark");
  assert.equal(nextThemeMode("dark"), "system");
  assert.equal(nextThemeMode("system"), "light");
});

test("system mode follows the OS while explicit modes override it", () => {
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
  assert.equal(resolveTheme("light", true), "light");
  assert.equal(resolveTheme("dark", false), "dark");
});

test("theme choice is persisted and applied to the document root", () => {
  const values = new Map();
  const storage = { setItem: (key, value) => values.set(key, value) };
  const documentElement = { dataset: {}, style: {} };
  assert.equal(applyTheme("dark", { storage, documentElement }), "dark");
  assert.equal(values.get("mycart-theme"), "dark");
  assert.equal(documentElement.dataset.theme, "dark");
  assert.equal(documentElement.style.colorScheme, "dark");
});
