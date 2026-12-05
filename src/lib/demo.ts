export type Speaker = "agent" | "user" | "scammer";

/** Vaani id of the real call below. */
export const DEMO_ID = "outbound-1796450467-12c1d775";

/** A real PauseLine call on 5 Dec 2026 (Vaani transcript, verbatim): a police "digital arrest" over WhatsApp video. */
export const DEMO: [Speaker, string][] = [
  ["agent", "Hello, this is PauseLine, You did the right thing by calling, Tell me, who contacted you?"],
  ["user", "अमन. अमन called me."],
  ["agent", "And how did Aman contact you? Was it through a phone call, WhatsApp video, or an SMS?"],
  ["user", "WhatsApp video."],
  ["agent", "Who did Aman say he is? For example, did he claim to be from the police or a bank?"],
  ["user", "Yes."],
  ["user", "Police."],
  ["agent", "What is he asking you to do? Is he asking for money, an OTP, or telling you to keep this a secret?"],
  ["user", "Yeah,"],
  ["user", "Yeah all"],
  ["agent", "This is a digital arrest scam. There is no such thing as arrest over a video call in India. Real police never ask for money or tell you to keep it secret."],
  ["user", "thank you."],
  ["agent", 'You are very welcome. Please say this to him: "I will visit my nearest police station in person. Goodbye." Then hang up and do not pick up any more calls from that number. Is there anything else I can help you with?'],
  ["user", "No no."],
  ["agent", "Please remember, do not send any money or share any OTPs. If you have already shared bank details, please call your bank immediately. Shall I call someone in your family so you are not alone?"],
  ["user", "No no, it's ok."],
  ["agent", "You can also report the number on Sanchar Saathi Chakshu, or call 1930 if any money was lost. Is there anything else you need help with?"],
  ["user", "No, no."],
  ["agent", "I understand. Please stay safe and do not answer any more calls from that person. Have a wonderful day ahead."],
  ["user", "Thank you."],
];
