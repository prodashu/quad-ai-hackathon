/**
 * Gemini "analyst agent": reads the live call transcript and returns a structured
 * scam assessment plus the evidence a victim needs for a complaint.
 */
import { GoogleGenAI } from "@google/genai";

const TIMEOUT_MS = 15_000;

/** JSON schema Gemini must follow (structured output, no free-text parsing). */
export const ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    scam_type: { type: "string", description: "e.g. 'Digital arrest (fake CBI)', 'Bank KYC', 'Not a scam'" },
    stage: { type: "string", enum: ["approach", "hook", "payment_demand", "not_a_scam", "unclear"] },
    risk: { type: "integer", minimum: 0, maximum: 100 },
    tactics: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string", enum: ["authority", "threat", "isolation", "urgency", "money", "credentials", "remote"] },
          evidence: { type: "string", description: "Short quote from the transcript" },
        },
        required: ["id", "evidence"],
      },
    },
    claimed_identity: { type: "string", description: "Who the scammer claimed to be, with any name or badge number" },
    indicators: {
      type: "object",
      properties: {
        phones: { type: "array", items: { type: "string" } },
        upi_ids: { type: "array", items: { type: "string" } },
        accounts: { type: "array", items: { type: "string" } },
        apps_or_links: { type: "array", items: { type: "string" } },
      },
      required: ["phones", "upi_ids", "accounts", "apps_or_links"],
    },
    summary: { type: "string", description: "One plain-English sentence a family member can understand" },
    next_steps: { type: "array", items: { type: "string" }, maxItems: 4 },
    complaint_draft: { type: "string", description: "Ready-to-paste report for Sanchar Saathi Chakshu / cybercrime.gov.in" },
  },
  required: ["scam_type", "stage", "risk", "tactics", "claimed_identity", "indicators", "summary", "next_steps", "complaint_draft"],
};

const INSTRUCTIONS = `You are the analyst behind PauseLine, an Indian helpline people call BEFORE paying when they suspect a scam.
The transcript is a call between the PauseLine voice agent ("agent") and a worried caller ("user") describing what a suspected scammer said or did.
Judge the SCAMMER's behaviour as described by the user. Focus on digital-arrest scams (fake CBI/police/customs/TRAI/RBI, threats of arrest, "stay on video call", "don't tell family", money "for verification").
Facts: Indian law has no "digital arrest"; police never ask for money, OTPs or secrecy over calls.
Be safety-biased: when unsure between two risk levels, pick the higher. Never invent indicators that are not in the transcript.
Write the complaint in first person for the caller, factual, under 120 words, in English.`;

/**
 * @param {{apiKey: string, model?: string, client?: {models: {generateContent: Function}}}} opts
 */
export function createGeminiAnalyst({ apiKey, model = "gemini-3.8-flash", client } = {}) {
  const ai = client ?? (apiKey ? new GoogleGenAI({ apiKey }) : null);

  return {
    enabled: Boolean(ai),
    /**
     * @param {string} transcript
     * @returns {Promise<object>} object matching ANALYSIS_SCHEMA
     */
    async analyze(transcript) {
      if (!ai) throw new Error("Gemini is not configured");
      const call = ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text: `${INSTRUCTIONS}\n\nTRANSCRIPT:\n${transcript}` }] }],
        config: { responseMimeType: "application/json", responseJsonSchema: ANALYSIS_SCHEMA, temperature: 0.2 },
      });
      let timer;
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Gemini timed out")), TIMEOUT_MS);
      });
      try {
        const res = await Promise.race([call, timeout]);
        return JSON.parse(res.text);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
