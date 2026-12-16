import { useId } from 'react';
import './learnora-blocks.css';

/**
 * The Learnora "L", built as toy bricks.
 *
 * The official mark (public/brand/learnora-mark.svg) is split into its three
 * bricks: the tall pillar, the base and the raised right brick. Two curved
 * joints fuse them together. Assembled, the pieces reproduce the official
 * path exactly; this is checked against the SVG in tests/e2e/logo-pieces.cjs.
 *
 * intro: bricks drop in, see-saw playfully, show their studs, then click
 *        together into the exact logo and hold still.
 * loop:  the assembled L keeps playing: one brick lifts while the other
 *        settles, like bricks being pressed on and off. Used while loading.
 * static: the finished logo with no motion.
 * When the user prefers reduced motion, every mode shows the static logo.
 */
export const LEARNORA_PIECES = {
  pillar: 'M0 0H194V436.19H136.56C91.81 427.79 45.53 433.39 0 433Z',
  base: 'M193 433H436V484C435.73 484.86 435.47 485.72 435.19 486.6C424.17 525.72 431.11 615.58 431 628H193Z',
  right: 'M428 252H624V434H428Z',
  jointL: 'M194 436H136.56C152.92 439.75 170.17 450.91 179.37 465.13C179.92 466.11 180.46 467.05 181 468C187.86 480.04 192.39 492.1 192.56 506.11C192.6 520 192.6 530 192.6 540H194Z',
  jointR: 'M430 433H624V434C560 434.25 560 434.25 539.88 434.3C533.86 434.33 527.85 434.37 527.85 434.37C525.2 434.38 522.54 434.39 519.89 434.39C492.16 434.29 492.16 434.29 467 445C466.01 445.65 465.03 446.3 464.01 446.96C451.21 455.96 440.57 468.85 436 484C435.73 484.86 435.47 485.72 435.19 486.6H430Z',
} as const;

const stud = (x: number, y: number) => <rect x={x} y={y} width="58" height="40" rx="9" />;

type Props = { mode?: 'intro' | 'loop' | 'static'; className?: string; title?: string };

export default function LearnoraBlocks({ mode = 'static', className = '', title }: Props) {
  const uid = 'lb' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <svg
      className={`lb lb-${mode} ${className}`.trim()}
      viewBox="0 0 624 628"
      overflow="visible"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      fill="currentColor"
    >
      <defs>
        {/* Studs live above each brick and sink into it to disappear. */}
        <clipPath id={`${uid}-p`}><rect x="-20" y="-120" width="234" height="120" /></clipPath>
        <clipPath id={`${uid}-r`}><rect x="408" y="132" width="236" height="120" /></clipPath>
      </defs>
      <ellipse className="lb-shadow" cx="312" cy="662" rx="250" ry="14" />
      <g className="lb-piece lb-base">
        <path d={LEARNORA_PIECES.base} />
        <path className="lb-joint lb-joint-l" d={LEARNORA_PIECES.jointL} />
        <path className="lb-joint lb-joint-r" d={LEARNORA_PIECES.jointR} />
      </g>
      <g className="lb-piece lb-pillar">
        <g clipPath={`url(#${uid}-p)`}><g className="lb-studs lb-studs-pillar">{stud(28, -34)}{stud(108, -34)}</g></g>
        <path d={LEARNORA_PIECES.pillar} />
      </g>
      <g className="lb-piece lb-right">
        <g clipPath={`url(#${uid}-r)`}><g className="lb-studs lb-studs-right">{stud(456, 218)}{stud(538, 218)}</g></g>
        <path d={LEARNORA_PIECES.right} />
      </g>
    </svg>
  );
}
