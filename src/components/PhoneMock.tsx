"use client";

/** Hero phone: a fake-police WhatsApp video call; PauseLine's line is verbatim from the real 5 Dec 2026 call. */
import { useEffect, useState } from "react";
import Asterisk from "./Asterisk";

const KEYS = ["Mute", "Speaker", "Merged"];

export default function PhoneMock({ risk }: { risk: number }) {
  const [sec, setSec] = useState(252);
  useEffect(() => {
    const id = setInterval(() => setSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const time = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

  return (
    <div
      className="phone"
      role="img"
      aria-label={`A phone on a WhatsApp video call with a fake police officer. PauseLine has joined, rates it ${risk}% scam and says: this is a digital arrest scam.`}
    >
      <div className="phone-screen" aria-hidden="true">
        <p className="phone-status">
          <span>9:41</span>
          <span>5G ▮▮▮</span>
        </p>
        <p className="phone-small">WhatsApp video · {time}</p>
        <p className="phone-name">“Police Officer”</p>
        <p className="phone-small">+91 98765 43210</p>
        <p className="phone-joined">
          <Asterisk size="1.1em" /> PauseLine joined the call
        </p>
        <div className="phone-risk">
          <p>
            <b>{risk}%</b> SCAM RISK
          </p>
          <i style={{ width: `${risk}%` }} />
        </div>
        <p className="bubble caller">Send the money now. Tell no one, or you will be arrested.</p>
        <p className="bubble guard">
          <b>PauseLine:</b> This is a digital arrest scam. There is no such thing as arrest over a video call in India.
        </p>
        <div className="phone-keys">
          {KEYS.map((k) => (
            <span key={k}>{k}</span>
          ))}
          <span className="end">End</span>
        </div>
      </div>
    </div>
  );
}
