import assert from "node:assert/strict";
import test from "node:test";
import {
  AGENT_ID,
  AGENT_NAME,
  DEFAULT_SOUL_SHEET,
  IDENTITY_ANCHOR,
  SYSTEM_PROMPT,
  renameLegacyPersonaText,
} from "./persona";

test("the current identity is Rowan Vale while the stored agent ID stays unchanged", () => {
  assert.equal(AGENT_NAME, "Rowan_Vale");
  assert.equal(AGENT_ID, "ash");
  assert.match(IDENTITY_ANCHOR, /You are Rowan_Vale/);
  assert.match(SYSTEM_PROMPT, /Name: Rowan Vale/);
  assert.match(DEFAULT_SOUL_SHEET, /I am Rowan\./);
  assert.doesNotMatch(SYSTEM_PROMPT + DEFAULT_SOUL_SHEET, /\bAsh\b/);
});

test("saved persona text is renamed without rewriting other words or internal IDs", () => {
  const original = "Name: Ash Cindralis\nCensus: Ash_Cindralis\nAsh's voice. Ash’s home. Ash, come forth.\nAshen trees, ashes, thrash, ash_state and /ash stay.";
  const renamed = renameLegacyPersonaText(original);
  assert.equal(renamed, "Name: Rowan Vale\nCensus: Rowan_Vale\nRowan's voice. Rowan’s home. Rowan, come forth.\nAshen trees, ashes, thrash, ash_state and /ash stay.");
  assert.equal(renameLegacyPersonaText(renamed), renamed);
  assert.equal(renameLegacyPersonaText(""), "");
});
