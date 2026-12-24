import type { SVGProps } from "react";

export function EmptyStateArt({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 260 168" fill="none" className={className} aria-hidden="true" {...props}>
      <path
        d="M40 127.5C40 124.46 42.46 122 45.5 122H112C115.04 122 117.5 124.46 117.5 127.5V138H40V127.5Z"
        fill="var(--paper)"
        stroke="var(--line-strong)"
      />
      <path
        d="M117.5 123.5C130.6 112.7 148.5 109 166.5 113.2C184.5 117.4 203 113.6 218 103.4V123.5L219 138H117.5V123.5Z"
        fill="var(--surface-raised)"
        stroke="var(--line-strong)"
      />
      <path d="M117.5 123.5V138" stroke="var(--line-strong)" />
      <path
        d="M112 122C110.5 105.3 103.5 93.8 90 87.2L40 86.8V120.8L90 122C101.7 123.6 108 128.1 112 137.3V122Z"
        fill="var(--surface-raised)"
        stroke="var(--line-strong)"
      />
      <path
        d="M117.5 123.5C126 111.5 143 106.1 161 109.4C181 113 199.5 109 219 98.6V114.5"
        stroke="var(--line-strong)"
      />
      <path d="M59 98.5H94M55 107.5H94M161 120H196M170 128.5H196" stroke="var(--line)" strokeLinecap="round" strokeWidth="1.6" />
      <path d="M104 97.5C104 97.5 114 105.5 118 117" stroke="var(--highlight)" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M200 51C221 59 231 81 221 98" stroke="var(--highlight)" strokeWidth="1.7" strokeDasharray="1.5 7" strokeLinecap="round" />
      <rect x="196" y="42" width="11" height="11" rx="2" transform="rotate(14 196 42)" fill="var(--highlight)" />
      <circle cx="182" cy="44" r="3" fill="var(--accent)" />
      <path d="M182 44L182 35" stroke="var(--accent)" strokeLinecap="round" />
      <path d="M164 38L167 32M169 46L176 45" stroke="var(--muted)" strokeLinecap="round" />
      <path d="M125 140C143 149 166 150 186 141" stroke="var(--line)" strokeLinecap="round" />
    </svg>
  );
}

export function AuthPosterArt({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 640 520" fill="none" className={className} aria-hidden="true" {...props}>
      <circle cx="490" cy="170" r="206" stroke="var(--rail-line)" />
      <circle cx="490" cy="170" r="171" stroke="var(--rail-line)" strokeDasharray="2 10" strokeLinecap="round" />
      <circle cx="490" cy="170" r="118" stroke="var(--rail-line)" />
      <path d="M103 431H549" stroke="var(--rail-line)" />
      <path d="M103 398H439" stroke="var(--rail-line)" />
      <path d="M103 364H286" stroke="var(--rail-line)" />
      <path
        d="M398 238L265 328L440 360L333 469"
        stroke="var(--rail-ink)"
        strokeOpacity="0.15"
        strokeWidth="38"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path d="M485 46V104" stroke="var(--rail-accent)" strokeLinecap="round" />
      <rect x="480" y="83" width="10" height="10" rx="2" transform="rotate(11 480 83)" fill="var(--rail-accent)" />
      <path d="M104 208H156" stroke="var(--rail-accent)" strokeWidth="2" />
      <circle cx="167" cy="208" r="3" fill="var(--rail-accent)" />
      <path d="M570 118H608L617 141H579L570 118Z" fill="var(--rail-raised)" stroke="var(--rail-line)" />
      <path d="M571 373H593L611 401H589L571 373Z" fill="var(--rail-raised)" stroke="var(--rail-line)" />
    </svg>
  );
}

export function PaperStack({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 180 130" fill="none" className={className} aria-hidden="true" {...props}>
      <path d="M34 43L122 22L154 87L66 112L34 43Z" fill="var(--surface)" stroke="var(--line)" />
      <path d="M26 49L114 28L146 93L58 118L26 49Z" fill="var(--surface-raised)" stroke="var(--line-strong)" />
      <path d="M53 65L113 51M58 77L126 63M65 91L115 80" stroke="var(--line)" strokeLinecap="round" />
      <path d="M121 28L137 24" stroke="var(--highlight)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
