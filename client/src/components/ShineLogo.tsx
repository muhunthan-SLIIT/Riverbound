// A logo picture with a band of light that sweeps across it every few seconds (looks only).
// The picture is also used as a mask for the light, so the shine only appears on the logo itself.
// Stops with reduced motion. Used on the Welcome page title and the Sign In / Register header.
import type { CSSProperties } from 'react';
import '../styles/components/shine-logo.css';

type Props = { src: string; width: number; height: number; className?: string; alt?: string };

export function ShineLogo({ src, width, height, className, alt = '' }: Props) {
  return (
    <span className={`shine-logo${className ? ` ${className}` : ''}`} style={{ '--logo': `url(${src})` } as CSSProperties}>
      <img src={src} alt={alt} width={width} height={height} />
    </span>
  );
}
