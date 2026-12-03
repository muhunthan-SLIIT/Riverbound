// Full-screen painted artwork behind a page, with an optional dark layer for readability.
// video (4 Dec 2026): a looping, silent clip of the same painting plays instead, with the painting as its
// poster while it loads. With reduced motion (system setting or the game's Settings) the still painting shows.
import { scenes } from '../assets/art.ts';
import { useComfort } from '../hooks/ComfortContext.tsx';

type Props = { scene?: keyof typeof scenes; scrim?: boolean; video?: string };

export function SceneBackground({ scene = 'welcomeRiver', scrim = false, video }: Props) {
  const { comfort } = useComfort();
  const moving = video && !comfort.reducedMotion;
  return (
    <>
      {moving ? (
        <video className="scene__art" src={video} poster={scenes[scene]} autoPlay muted loop playsInline preload="auto" aria-hidden="true" />
      ) : (
        <img className="scene__art" src={scenes[scene]} alt="" aria-hidden="true" decoding="async" />
      )}
      {scrim && <div className="scene__scrim" aria-hidden="true" />}
    </>
  );
}
