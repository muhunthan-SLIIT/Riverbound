// The Riverbound emblem (17 Nov 2026): a polished gold compass ring with a night scene inside: a guiding
// star above a jungle gorge, and a river winding toward it with the explorer's canoe. An SVG, so it
// is sharp at any size. Full logos with the RIVERBOUND name are in assets/images/logo-wide.svg and
// logo-stacked.svg. Decorative, so screen readers skip it unless a label is given.
import { emblem as emblemUrl } from '../assets/art.ts';

type Props = { size: number; label?: string; className?: string };

export function Emblem({ size, label, className }: Props) {
  return (
    <img
      src={emblemUrl}
      width={size}
      height={size}
      className={className}
      alt={label ?? ''}
      aria-hidden={label ? undefined : true}
      draggable={false}
    />
  );
}
