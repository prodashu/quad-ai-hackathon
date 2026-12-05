/**
 * Scam call report as a PDF the user can send to family on WhatsApp or SMS.
 * Pages are drawn on canvas in the site's own fonts and colours (Hindi renders too),
 * then each page's JPEG is wrapped in a minimal PDF, so no PDF library is needed.
 */
import { STAGES, type StageId, type TacticHit } from "./rules.ts";

export type ReportLine = { who: string; speaker: string; text: string };
export type ReportData = {
  risk: number;
  verdictText: string;
  caller: string;
  stages: StageId[];
  tactics: TacticHit[];
  evidence: [string, string[]][];
  lines: ReportLine[];
  at: Date;
};

const W = 1240; // A4 at 150 dpi
const H = 1754;
const M = 96;
const BOTTOM = H - 120;
const C = { beige: "#e4e0d1", ink: "#1b1613", maroon: "#7b3237", oxblood: "#2e1816", cream: "#efe6d8", card: "#351b1b", cardInk: "#f3ebe3", chip: "#dcd8c8", muted: "#6f6a60", scam: "#f1e2dc", orange: "#f26a2c" };

/** Wraps one JPEG per page into a PDF 1.4 file (A4 pages, image fills the page). */
export function jpegPdf(pages: { jpeg: Uint8Array; w: number; h: number }[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;
  const put = (b: Uint8Array | string) => {
    const u = typeof b === "string" ? enc.encode(b) : b;
    chunks.push(u);
    len += u.length;
  };
  const obj = (n: number, ...body: (Uint8Array | string)[]) => {
    offsets[n] = len;
    put(`${n} 0 obj\n`);
    body.forEach(put);
    put("\nendobj\n");
  };
  const pw = 595.28;
  const ph = 841.89;
  put("%PDF-1.4\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  pages.forEach((p, i) => {
    const o = 3 + i * 3;
    const draw = `q ${pw} 0 0 ${ph} 0 0 cm /Im Do Q`;
    obj(o, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im ${o + 2} 0 R >> >> /Contents ${o + 1} 0 R >>`);
    obj(o + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    obj(o + 2, `<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`, p.jpeg, "\nendstream");
  });
  const xref = len;
  const size = offsets.length;
  put(`xref\n0 ${size}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  put(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(len);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Browser only: draws the report pages and returns the PDF. */
export async function reportPdf(d: ReportData): Promise<Blob> {
  await document.fonts.ready;
  const sans = getComputedStyle(document.body).fontFamily;
  const mono = getComputedStyle(document.documentElement).getPropertyValue("--font-mono") || "monospace";
  const pages: HTMLCanvasElement[] = [];
  let g!: CanvasRenderingContext2D;
  let y = 0;

  const newPage = () => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    g = c.getContext("2d")!;
    g.textBaseline = "top";
    g.fillStyle = C.beige;
    g.fillRect(0, 0, W, H);
    pages.push(c);
    y = M;
  };
  const need = (h: number) => {
    if (y + h > BOTTOM) newPage();
  };
  const wrap = (text: string, font: string, maxW: number) => {
    g.font = font;
    const rows: string[] = [];
    let row = "";
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const next = row ? `${row} ${word}` : word;
      if (g.measureText(next).width <= maxW || !row) row = next;
      else {
        rows.push(row);
        row = word;
      }
    }
    if (row) rows.push(row);
    return rows;
  };
  const para = (text: string, font: string, color: string, lh: number, x = M, maxW = W - 2 * M) => {
    for (const r of wrap(text, font, maxW)) {
      need(lh);
      g.font = font;
      g.fillStyle = color;
      g.fillText(r, x, y);
      y += lh;
    }
  };
  const heading = (t: string) => {
    need(140);
    y += 36;
    para(t, `500 24px ${mono}`, C.maroon, 40);
    y += 8;
  };

  // Header band.
  newPage();
  g.fillStyle = C.maroon;
  g.fillRect(0, 0, W, 440);
  g.fillStyle = C.cream;
  g.font = `500 26px ${mono}`;
  g.fillText("PAUSELINE · SCAM CALL REPORT", M, 72);
  const when = `${new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(d.at)} IST`;
  g.textAlign = "right";
  g.fillText(when, W - M, 72);
  g.textAlign = "left";
  g.font = `500 190px ${sans}`;
  g.fillText(`${d.risk}%`, M - 8, 120);
  const riskW = g.measureText(`${d.risk}%`).width;
  g.font = `500 34px ${mono}`;
  g.fillText("SCAM RISK", M + riskW + 24, 250);
  g.font = `500 54px ${sans}`;
  g.fillText(d.verdictText, M, 340);
  y = 480;

  heading("/Who called/");
  para(d.caller || "Number not entered", `500 44px ${sans}`, C.ink, 56);
  const said = d.evidence.find(([k]) => k === "Phone numbers")?.[1] ?? [];
  if (said.length) para(`Numbers said on the call: ${said.join(", ")}`, `26px ${mono}`, C.muted, 38);

  // What the family should do, on an oxblood card like the site footer.
  const steps = [
    "Call them now on their usual number. Stay on the line with them until the scam call ends.",
    "Real police never arrest anyone over a video call. They never ask for money or secrecy.",
    "If any money was sent: call 1930 within 2 hours. Up to 80% can be recovered.",
    "Report at cybercrime.gov.in. Report the caller’s number on Chakshu (sancharsaathi.gov.in).",
  ];
  const rows = steps.map((s, i) => wrap(`${i + 1}. ${s}`, `30px ${sans}`, W - 2 * M - 80));
  const boxH = 140 + rows.reduce((n, r) => n + r.length * 42 + 12, 0);
  y += 24;
  need(boxH);
  g.fillStyle = C.oxblood;
  g.fillRect(M, y, W - 2 * M, boxH);
  g.fillStyle = C.orange;
  g.font = `500 24px ${mono}`;
  g.fillText("/WHAT TO DO NOW/", M + 40, y + 40);
  let ry = y + 96;
  g.fillStyle = C.cream;
  g.font = `30px ${sans}`;
  for (const r of rows) {
    r.forEach((line) => {
      g.fillText(line, M + 40, ry);
      ry += 42;
    });
    ry += 12;
  }
  y += boxH;

  heading(`/Scam script · ${d.stages.length}/5 stages/`);
  need(80);
  const cw = (W - 2 * M - 4 * 8) / 5;
  STAGES.forEach((s, i) => {
    const on = d.stages.includes(s.id);
    const x = M + i * (cw + 8);
    g.fillStyle = on ? C.maroon : C.chip;
    g.fillRect(x, y, cw, 72);
    g.fillStyle = on ? C.cream : C.muted;
    g.font = `500 19px ${mono}`;
    g.textAlign = "center";
    g.fillText(`${i + 1}. ${s.label.toUpperCase()}`, x + cw / 2, y + 26);
    g.textAlign = "left";
  });
  y += 80;

  if (d.tactics.length) {
    heading("/Tricks the caller used/");
    for (const t of d.tactics) {
      need(100);
      para(t.label, `500 34px ${sans}`, C.ink, 44);
      para(t.fact, `28px ${sans}`, C.muted, 38);
      y += 14;
    }
  }

  if (d.evidence.length) {
    heading("/Evidence/");
    for (const [k, v] of d.evidence) para(`${k}: ${v.join(", ")}`, `28px ${sans}`, C.ink, 40);
  }

  if (d.lines.length) {
    heading("/What was said/");
    const pad = 22;
    const maxW = W - 2 * M - 120 - 2 * pad;
    for (const l of d.lines) {
      // shortcut: one very long caption is cut at 30 rows so a bubble always fits a page.
      const rows = wrap(l.text, `28px ${sans}`, maxW).slice(0, 30);
      const h = pad * 2 + 34 + rows.length * 38;
      need(h + 14);
      const agent = l.speaker === "agent";
      const x = agent ? M + 120 : M;
      g.fillStyle = agent ? C.card : l.speaker === "scammer" ? C.scam : C.chip;
      g.fillRect(x, y, W - 2 * M - 120, h);
      if (l.speaker === "scammer") {
        g.strokeStyle = C.maroon;
        g.lineWidth = 2;
        g.strokeRect(x + 1, y + 1, W - 2 * M - 122, h - 2);
      }
      g.fillStyle = agent ? C.cardInk : C.ink;
      g.font = `500 18px ${mono}`;
      g.fillText(l.who.toUpperCase(), x + pad, y + pad);
      g.font = `28px ${sans}`;
      rows.forEach((r, i) => g.fillText(r, x + pad, y + pad + 34 + i * 38));
      y += h + 14;
    }
  }

  pages.forEach((c, i) => {
    const p = c.getContext("2d")!;
    p.textBaseline = "top";
    p.fillStyle = C.muted;
    p.font = `20px ${mono}`;
    p.fillText(`pauseline. · made live during the call · page ${i + 1} of ${pages.length}`, M, H - 70);
  });

  const jpegs = await Promise.all(
    pages.map(
      (c) =>
        new Promise<Uint8Array>((ok, fail) =>
          c.toBlob((b) => (b ? b.arrayBuffer().then((a) => ok(new Uint8Array(a)), fail) : fail(new Error("Could not draw the report."))), "image/jpeg", 0.85),
        ),
    ),
  );
  return new Blob([jpegPdf(jpegs.map((jpeg) => ({ jpeg, w: W, h: H }))) as BlobPart], { type: "application/pdf" });
}
