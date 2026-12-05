/** PauseLine mark: a call's waveform running into a pause. Same drawing as src/app/icon.svg. */
export default function Logo({ size = "1em", tile = true }: { size?: string; tile?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false">
      {tile && <rect width="64" height="64" rx="14" fill="#2e1816" />}
      <path d="M8 32h5l3-8 4 16 4-22 4 26 3-12h5" fill="none" stroke="#efe6d8" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="40" y="19" width="6" height="26" rx="3" fill="#f26a2c" />
      <rect x="50" y="19" width="6" height="26" rx="3" fill="#f26a2c" />
    </svg>
  );
}

/** Gemini sparkle (Google's 4-point star, brand gradient), for "built with" credits. */
export function GeminiMark({ size = "1em" }: { size?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="gemini-grad" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#4285f4" />
          <stop offset="0.55" stopColor="#9b72cb" />
          <stop offset="1" stopColor="#d96570" />
        </linearGradient>
      </defs>
      <path d="M12 0c.6 6.4 5.6 11.4 12 12-6.4.6-11.4 5.6-12 12-.6-6.4-5.6-11.4-12-12C6.4 11.4 11.4 6.4 12 0z" fill="url(#gemini-grad)" />
    </svg>
  );
}
