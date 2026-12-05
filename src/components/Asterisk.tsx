/** Five teardrop petals, 72° apart: the PauseLine mark. */
export default function Asterisk({ size = "1em", color = "currentColor" }: { size?: string; color?: string }) {
  return (
    <svg viewBox="-50 -50 100 100" width={size} height={size} aria-hidden="true" focusable="false">
      {[0, 72, 144, 216, 288].map((r) => (
        <path key={r} d="M0,-4 C10,-14 10,-36 0,-47 C-10,-36 -10,-14 0,-4 Z" fill={color} transform={`rotate(${r})`} />
      ))}
    </svg>
  );
}
