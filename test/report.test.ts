import { test } from "node:test";
import assert from "node:assert/strict";
import { jpegPdf } from "../src/lib/report.ts";

test("jpegPdf: every xref offset points at its object, one page per JPEG", () => {
  const fake = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const pdf = jpegPdf([{ jpeg: fake, w: 2, h: 2 }, { jpeg: fake, w: 2, h: 2 }]);
  const s = Buffer.from(pdf).toString("latin1");
  assert.ok(s.startsWith("%PDF-1.4") && s.trimEnd().endsWith("%%EOF"));
  assert.match(s, /\/Count 2 /);
  const start = Number(/startxref\n(\d+)/.exec(s)![1]);
  assert.ok(s.startsWith("xref", start));
  const offs = [...s.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
  assert.equal(offs.length, 8); // catalog, pages, 3 per page
  offs.forEach((o, i) => assert.ok(s.startsWith(`${i + 1} 0 obj`, o), `object ${i + 1}`));
});
