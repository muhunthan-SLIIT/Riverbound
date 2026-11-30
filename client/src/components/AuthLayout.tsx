// Shared layout for Register and Sign in (Figma 18:516 and 18:518):
// brand at the top left, a big welcome message on the left, and the form card on the right.
// 17 Nov 2026: the full Riverbound logo (with a light sweeping across it), the animated river scene
// (wind, mist, fireflies) behind the page, and an entrance where everything rises in one after another.
// Still with reduced motion.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../routes/paths.ts';
import { logoWide } from '../assets/art.ts';
import { AnimatedRiverScene } from './AnimatedRiverScene.tsx';
import { ShineLogo } from './ShineLogo.tsx';
import '../styles/pages/auth.css';

type Props = {
  headline: [string, string]; // two lines, e.g. ["Welcome back,", "explorer."]
  subline: string;
  cardTitle: string;
  cardIntro: string;
  children: ReactNode;
};

export function AuthLayout({ headline, subline, cardTitle, cardIntro, children }: Props) {
  return (
    <div className="scene auth">
      <AnimatedRiverScene scrim={false} />

      <header className="auth__header">
        <Link to={paths.welcome} className="auth__brand" aria-label="Riverbound home">
          <ShineLogo src={logoWide} width={330} height={97} className="auth__logo" />
        </Link>
      </header>

      <div className="auth__intro">
        <p className="auth__headline" aria-hidden="true">
          <span className="auth__headline-line">{headline[0]}</span>
          <span className="auth__headline-line">{headline[1]}</span>
        </p>
        <p className="auth__subline">{subline}</p>
      </div>

      <main className="auth__card">
        <h1 className="auth__card-title">{cardTitle}</h1>
        <p className="auth__card-intro">{cardIntro}</p>
        {children}
      </main>
    </div>
  );
}
