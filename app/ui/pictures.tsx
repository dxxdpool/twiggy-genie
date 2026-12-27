// Our own drawings, made of simple shapes, so there are no image files to load.

export function Scooter() {
  return (
    <svg className="scooter" viewBox="0 0 230 150" aria-hidden="true">
      <g fill="#14162a" stroke="#c9cddd" strokeWidth="4">
        <circle cx="58" cy="126" r="17" /><circle cx="186" cy="126" r="17" />
      </g>
      <g fill="#c9cddd"><circle cx="58" cy="126" r="6" /><circle cx="186" cy="126" r="6" /></g>
      <path d="M32 114c0-20 12-30 30-30h48c8 0 11 4 13 12l3 14h22l14-54h11l8 42c14 3 22 9 24 20h-32c-8 0-11 8-19 8H84c-2-14-12-23-26-23-10 0-19 5-23 13z" fill="#f7861c" />
      <path d="M36 112c4-8 12-13 22-13 14 0 24 9 26 23" fill="none" stroke="#c25d05" strokeWidth="3" />
      <path d="M173 58l-9-17-13-2" fill="none" stroke="#c9cddd" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <ellipse cx="177" cy="66" rx="6" ry="8" fill="#ffe39a" />
      <rect x="60" y="76" width="56" height="9" rx="4.5" fill="#14162a" />
      <rect x="12" y="28" width="52" height="50" rx="6" fill="#f2f3f7" /><path d="M12 42h52" stroke="#c9cddd" strokeWidth="3" />
      <path d="M27 60h22a11 11 0 0 1-22 0z" fill="#f7861c" />
      <path d="M98 72l30 5 6 27" fill="none" stroke="#3f7fbf" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M131 109h14" stroke="#f2f3f7" strokeWidth="8" strokeLinecap="round" />
      <path d="M99 66l9-24" stroke="#ffc93c" strokeWidth="23" strokeLinecap="round" />
      <path d="M109 44l16 15 26-18" fill="none" stroke="#e8ab12" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="117" cy="18" r="16" fill="#f7861c" /><path d="M119 12h13.500a16 16 0 0 1-3 15H119a7.500 7.500 0 0 1 0-15z" fill="#f2f3f7" />
    </svg>
  );
}

/** A masala dosa on a steel plate, with chutney and sambar. */
export function Plate() {
  return (
    <svg className="plate" viewBox="0 0 240 240" aria-hidden="true">
      <circle cx="120" cy="120" r="116" fill="#f7861c" /><circle cx="120" cy="120" r="104" fill="#fff" />
      <circle cx="120" cy="120" r="88" fill="#e6e9f2" />
      <g transform="rotate(-24 120 140)">
        <path d="M34 148c0-22 10-32 26-32h122c14 0 24 10 24 28s-10 28-24 28H60c-16 0-26-6-26-24z" fill="#e59a2f" />
        <path d="M34 148c0-22 10-32 26-32h122c14 0 24 10 24 20-60-6-120-4-172 12z" fill="#f4bb57" />
        <path d="M62 128h44M88 142h60M126 127h40M150 156h34M66 158h38" stroke="#b86a14" strokeWidth="4" strokeLinecap="round" />
      </g>
      <g stroke="#b9bfd0" strokeWidth="4" fill="#fff"><circle cx="86" cy="78" r="26" /><circle cx="146" cy="66" r="24" /></g>
      <circle cx="86" cy="78" r="19" fill="#7fb14f" /><circle cx="146" cy="66" r="17" fill="#d2501e" />
      <path d="M78 74l6 5M90 82l6-4" stroke="#4d7d27" strokeWidth="3" strokeLinecap="round" /><circle cx="143" cy="64" r="3.500" fill="#f4bb57" /><circle cx="151" cy="70" r="3" fill="#f4bb57" />
    </svg>
  );
}
