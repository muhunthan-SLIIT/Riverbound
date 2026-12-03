// Frame for every camp screen: artwork, HUD at the top, page content, navigation at the bottom.
// It loads the campaign once and passes it to the page, so all panels show the same numbers.
import type { ReactNode } from 'react';
import type { CampaignDTO } from '@riverbound/shared';
import type { scenes } from '../../assets/art.ts';
import { useCampaign } from '../../hooks/useCampaign.ts';
import { PageStatus } from '../PageStatus.tsx';
import { AnimatedRiverScene, type SceneName } from '../AnimatedRiverScene.tsx';
import { SceneBackground } from '../SceneBackground.tsx';
import { CampNav } from './CampNav.tsx';
import { Hud } from './Hud.tsx';
import '../../styles/components/game.css';

type Props = {
  scene: keyof typeof scenes;
  className?: string;
  /** false during focused activities (feeding maths, crossings): the spec hides the camp navigation. */
  nav?: boolean;
  /** Show the painting animated (and without camera drift, so clickable places stay lined up).
   *  A function picks the scene from the campaign, e.g. the chosen explorer on the fishing page. */
  animated?: SceneName | ((campaign: CampaignDTO) => SceneName);
  /** A looping background clip of the same painting (still painting with reduced motion). */
  video?: string;
  children: (campaign: CampaignDTO, setCampaign: (c: CampaignDTO) => void) => ReactNode;
};

export function GameLayout({ scene, className = '', nav = true, animated, video, children }: Props) {
  const { campaignId, load, reload, setCampaign } = useCampaign();
  if (load.status !== 'ready') return <PageStatus load={load} onRetry={() => void reload()} />;

  return (
    <div className={`scene game ${className}`}>
      {animated ? (
        <AnimatedRiverScene scene={typeof animated === 'function' ? animated(load.campaign) : animated} scrim={false} still />
      ) : (
        <SceneBackground scene={scene} video={video} />
      )}
      <Hud campaign={load.campaign} />
      <div className="game__body">{children(load.campaign, setCampaign)}</div>
      {nav && <CampNav campaignId={campaignId} />}
    </div>
  );
}
