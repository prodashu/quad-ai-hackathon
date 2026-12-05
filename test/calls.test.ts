import { test } from "node:test";
import assert from "node:assert/strict";
import { tacticFor } from "../src/lib/calls.ts";
import { analyzeText } from "../src/lib/rules.ts";

test("a Hinglish scam line is marked with the tactic it used; a family line is not", () => {
  const scam = "Main CBI officer bol raha hoon, aapko giraftaar kiya jayega. Kisi ko mat batana.";
  const { tactics } = analyzeText(scam);
  assert.ok(tactics.length >= 2);
  assert.ok(tacticFor("CALLER: Kisi ko mat batana", tactics));
  assert.equal(tacticFor("Haan beta, dinner pe aa rahe ho?", tactics), undefined);
  assert.equal(tacticFor("anything", [{ id: "threat", label: "x", fact: "y", evidence: "" }]), undefined);
});
