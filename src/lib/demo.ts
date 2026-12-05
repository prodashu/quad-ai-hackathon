export type Speaker = "agent" | "user" | "scammer";

/** A guardian-mode digital-arrest call, scripted for demos (same flow as a real merged call). */
export const DEMO: [Speaker, string][] = [
  ["scammer", "This is Inspector Vikram Singh from CBI Mumbai crime branch. A FedEx parcel in your name was seized with drugs."],
  ["user", "Oh god. What should I do, sir?"],
  ["agent", "This call is now monitored by PauseLine scam protection. Please state your full name, badge number and police station."],
  ["scammer", "Your Aadhaar is linked to money laundering. There is an arrest warrant. Do not tell anyone, not even your son, and do not disconnect the video call."],
  ["scammer", "Transfer your savings to the RBI verification account within two hours. UPI ID cbi.verify@okaxis. My number is 98765 43210."],
  ["agent", "This is a digital arrest scam. You are not under arrest. Hang up now and do not send any money."],
  ["user", "Okay. I am hanging up."],
  ["agent", "You are safe. Do not call that number back. Report it on Sanchar Saathi Chakshu."],
];
