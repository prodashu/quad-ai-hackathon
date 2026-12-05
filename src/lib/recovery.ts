/**
 * After a scam: one ordered checklist for everything the person lost. Fixed, checked text (no AI),
 * so a scared person never gets an invented number or link.
 */
export type LossId = "money" | "otp" | "ids" | "app" | "photos" | "account";
export type When = "now" | "today" | "week";
export type Step = {
  id: string;
  when: When;
  title: string;
  why: string;
  href?: string;
  cta?: string;
};

export const LOSSES: { id: LossId; label: string; hint: string }[] = [
  {
    id: "money",
    label: "Money",
    hint: "UPI, bank transfer, card or gift card",
  },
  {
    id: "otp",
    label: "An OTP, PIN or password",
    hint: "I told them a code or a login",
  },
  {
    id: "ids",
    label: "Aadhaar, PAN or bank details",
    hint: "I shared the numbers or a photo",
  },
  {
    id: "app",
    label: "I installed an app they asked for",
    hint: "AnyDesk, TeamViewer or an APK file",
  },
  {
    id: "photos",
    label: "Photos or a video of me",
    hint: "they threaten to share it",
  },
  {
    id: "account",
    label: "My WhatsApp or SIM",
    hint: "I got logged out or my SIM stopped working",
  },
];

export const WHEN_LABEL: Record<When, string> = {
  now: "Do this now",
  today: "Today",
  week: "This week",
};

// In the order they should be done; plan() keeps this order.
export const STEPS: Step[] = [
  {
    id: "disconnect",
    when: "now",
    title: "Turn off mobile data and Wi-Fi, then uninstall the app",
    why: "Remote-access apps let them see your screen and approve payments. Do this before anything else.",
  },
  {
    id: "call1930",
    when: "now",
    title: "Call 1930, the cyber fraud helpline",
    why: "The sooner you call, the better the chance they freeze the money in the scammer's account before it moves on. Keep the transaction ID (UTR) ready.",
    href: "tel:1930",
    cta: "Call 1930",
  },
  {
    id: "bank",
    when: "now",
    title: "Call your bank's 24x7 fraud line",
    why: "Ask them to block your card, UPI and net banking and to raise a fraud complaint. Write down the complaint number. The number is on the back of your card and in your bank app.",
  },
  {
    id: "passwords",
    when: "now",
    title: "Change your UPI PIN and your bank and email passwords",
    why: "Use a different phone if they installed an app on yours. Turn on two-step verification everywhere.",
  },
  {
    id: "sim",
    when: "now",
    title: "If your SIM stopped working, call your mobile operator",
    why: "A swapped SIM lets them receive your bank OTPs. Ask them to block it and issue a new one to you.",
  },
  {
    id: "whatsapp",
    when: "now",
    title: "Get your WhatsApp back",
    why: "Reinstall WhatsApp, verify with your number, then turn on Two-step verification in Settings. Tell your contacts not to send money to anyone using your name.",
  },
  {
    id: "nopay",
    when: "now",
    title: "Do not pay, and stop replying",
    why: "Paying never ends the threats. Block them after you save the evidence.",
  },
  {
    id: "evidence",
    when: "now",
    title: "Save the evidence",
    why: "Screenshots of chats, the caller's number, UPI IDs, transaction IDs (UTR) and the PauseLine call report. Do not delete the chat.",
  },
  {
    id: "report",
    when: "today",
    title: "Report it on cybercrime.gov.in",
    why: 'Choose "Report Cyber Crime". Paste PauseLine\'s complaint draft and save the acknowledgement number.',
    href: "https://cybercrime.gov.in/",
    cta: "Open cybercrime.gov.in",
  },
  {
    id: "chakshu",
    when: "today",
    title: "Report the scammer's number on Chakshu",
    why: "This helps get the number and the phone cut off so they cannot call others.",
    href: "https://sancharsaathi.gov.in/sfc/",
    cta: "Open Chakshu",
  },
  {
    id: "aadhaar",
    when: "today",
    title: "Lock your Aadhaar biometrics",
    why: "Then no one can use your fingerprint, iris or face for Aadhaar checks. UIDAI helpline: 1947.",
    href: "https://myaadhaar.uidai.gov.in/",
    cta: "Open myAadhaar",
  },
  {
    id: "stopncii",
    when: "today",
    title: "Stop the images being shared",
    why: "StopNCII.org blocks intimate images on Facebook, Instagram and other platforms without you uploading them.",
    href: "https://stopncii.org/",
    cta: "Open StopNCII.org",
  },
  {
    id: "tell",
    when: "today",
    title: "Tell one person you trust",
    why: 'Scammers depend on secrecy, and often call back as a "recovery agent". No one can get your money back for a fee.',
  },
  {
    id: "fir",
    when: "week",
    title: "File an FIR at any police station",
    why: "Any station must register it, even outside its area (a Zero FIR). Take your cybercrime.gov.in acknowledgement and the evidence. Banks often ask for the FIR copy.",
  },
  {
    id: "ombudsman",
    when: "week",
    title: "If the bank does not help in 30 days, complain to the RBI",
    why: "The RBI Ombudsman is free. Keep your bank complaint number.",
    href: "https://cms.rbi.org.in/",
    cta: "Open RBI complaints",
  },
  {
    id: "sims",
    when: "week",
    title: "Check the SIM cards issued in your name",
    why: "Sanchar Saathi lists every mobile number on your ID. Report the ones you do not know.",
    href: "https://sancharsaathi.gov.in/",
    cta: "Open Sanchar Saathi",
  },
  {
    id: "credit",
    when: "week",
    title: "Check your credit report for loans you did not take",
    why: "Scammers use stolen PAN and Aadhaar for instant loans. Every credit bureau gives one free report a year.",
  },
];

const FOR: Record<LossId, string[]> = {
  money: ["call1930", "bank", "evidence", "report", "chakshu", "tell", "fir", "ombudsman"],
  otp: ["bank", "passwords", "evidence", "report", "chakshu", "tell", "ombudsman", "credit"],
  ids: ["evidence", "report", "chakshu", "aadhaar", "tell", "sims", "credit"],
  app: ["disconnect", "bank", "passwords", "evidence", "report", "chakshu", "tell"],
  photos: ["nopay", "evidence", "report", "stopncii", "tell", "fir"],
  account: ["sim", "whatsapp", "passwords", "evidence", "report", "chakshu", "tell", "sims"],
};

/** Every step needed for these losses, once each, most urgent first. */
export function plan(losses: LossId[]): Step[] {
  const need = new Set(losses.flatMap((l) => FOR[l] ?? []));
  return STEPS.filter((s) => need.has(s.id));
}
