// Page 17: Route Details & Preparation (Figma node 18:544).
// Shows the route's story, the gear checklist, hearts, companion abilities and the expedition mode.
// "Start Expedition" asks the server to start (POST /api/campaigns/:id/route/start). The server checks
// the route order and the gear again, and returns the first picture. Rules v2.8: the explorer sets off with
// the hearts they have (a campfire rest in progress is collected first), and needs at least one.
// Timed or untimed is chosen here, before leaving; it cannot be changed mid-trip.
// River weather: shown before leaving (what the trip would get now). Rain or storm takes 5 s off each
// timed crossing. The server fixes the weather when the trip starts; during a trip the saved weather shows.
// River swim (1 Dec 2026; danger checks 2 Dec 2026, rules v2.6): "Start Expedition" starts the trip on the
// server WITHOUT a crossing yet (swimFirst), then plays the swim to the first wreck (RiverSwim). Hitting a
// danger on the way opens a danger check. At the wreck the first crossing is requested (route/next), so its
// timer never runs during the swim.
// Rules v2.10 (3 Dec 2026): each level is ONE swim. Steering the whole way to the end clears the level with no
// counting picture (POST /route/finish); skipping, Calm swim or reduced motion ends with one picture (route/next).
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  COMPANIONS,
  MAX_HEARTS,
  MIN_HEARTS_TO_LEAVE,
  restProgress,
  getRegion,
  getShopItem,
  isRegionId,
  missingGear,
  routeStatus,
  type CampaignDTO,
  type RegionId,
} from '@riverbound/shared';
import { scenes } from '../assets/art.ts';
import { GameLayout } from '../components/game/GameLayout.tsx';
import { HowToPlayButton, HowToPlayDialog, useGuide } from '../components/game/HowToPlay.tsx';
import { RiverSwim } from '../components/game/RiverSwim.tsx';
import { WeatherCard } from '../components/game/RiverWeather.tsx';
import { useRegionWeather } from '../hooks/useRegionWeather.ts';
import { useSound } from '../hooks/SoundContext.tsx';
import { ApiError, newActionKey } from '../services/apiClient.ts';
import { crossingApi } from '../services/gameApi.ts';
import { paths } from '../routes/paths.ts';
import '../styles/pages/route.css';

/** Story text for each route (Figma shows Shallow Bend; the others follow the same pattern). */
const STORY: Record<RegionId, { title: string; art: keyof typeof scenes; artAlt: string; goal: string; text: () => string }> = {
  shallow_bend: {
    title: 'The sandbank beyond the current.',
    art: 'fishingRiverbank',
    artAlt: 'An explorer kneels at a wooden jetty on a calm jungle river.',
    goal: 'Find Mira, your Scout',
    text: () => 'Swim to the far bank. Her trail ends at the sunlit sandbank.',
  },
  reed_marsh: {
    title: 'Fog lies low over the reeds.',
    art: 'reedMarsh',
    artAlt: 'Tall reeds and mist over a slow green marsh.',
    goal: 'Find Jonah, your Medic',
    text: () => 'Swim across the marsh. His signal fire is somewhere in the fog.',
  },
  rapid_gorge: {
    title: 'The gorge roars ahead.',
    art: 'crossingGorge',
    artAlt: 'White water rushing between steep rock walls.',
    goal: 'Find Tess, your Navigator',
    text: () => 'Survive the swim through the rapids. She is waiting at the broken crossing.',
  },
  final_crossing: {
    title: 'One last stretch to the rescue dock.',
    art: 'finalEscape',
    artAlt: 'A boat heading towards a dock at the river mouth.',
    goal: 'Bring your crew home',
    text: () => 'One hard row stands between your crew and the rescue dock.',
  },
};

export function RouteDetailsPage() {
  return (
    <GameLayout scene="crossingGorge" className="route">
      {(c, setCampaign) => <RouteContent campaign={c} setCampaign={setCampaign} />}
    </GameLayout>
  );
}

function RouteContent({ campaign: c, setCampaign }: { campaign: CampaignDTO; setCampaign: (c: CampaignDTO) => void }) {
  const { routeId } = useParams();
  if (!isRegionId(routeId)) {
    return (
      <main className="route__notice panel" role="alert">
        <h1 className="route__panel-title">This route does not exist.</h1>
        <Link to={paths.map(c.id)} className="btn btn-primary">
          Open River Map
        </Link>
      </main>
    );
  }
  return <RouteDetails campaign={c} setCampaign={setCampaign} regionId={routeId} />;
}

function RouteDetails({ campaign: c, setCampaign, regionId }: { campaign: CampaignDTO; setCampaign: (c: CampaignDTO) => void; regionId: RegionId }) {
  const crossingGuide = useGuide('crossing');
  const navigate = useNavigate();
  const { play } = useSound();
  const region = getRegion(regionId);
  const story = STORY[regionId];
  const owned = c.inventory.ownedItems;
  const status = routeStatus(regionId, c.regionsCleared);
  const missing = missingGear(regionId, owned);
  const [timed, setTimed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [swimming, setSwimming] = useState(false);
  const actionKey = useRef(newActionKey());
  const forecast = useRegionWeather();

  const onThisTrip = c.state === 'crossing' && c.expedition?.regionId === regionId;
  // On a trip: the weather saved when it started. Before: what a trip would get now.
  const weather = onThisTrip ? (c.expedition?.weather ?? undefined) : forecast?.[regionId];
  const timerSeconds = Math.max(10, region.timerSeconds - (weather?.timerPenaltySeconds ?? 0));

  // Hearts the explorer would leave with now: a campfire rest in progress counts (the server collects it).
  const heartsToLeave = c.rest ? restProgress(c.rest.heartsAtStart, c.rest.elapsedMs).hearts : c.hearts;

  /** Why the Start button is disabled (null = ready to go). */
  let blocker: string | null = null;
  if (status === 'cleared') blocker = 'You have already cleared this route.';
  else if (status === 'locked') blocker = 'Clear the earlier routes first.';
  else if (c.state === 'failed') blocker = 'Your last expedition ended. Return to camp first.';
  else if (c.state === 'feeding') blocker = 'Finish or cancel your feeding batch first.';
  else if (c.state === 'crossing' && !onThisTrip) blocker = 'You are already on another route.';
  else if (missing.length > 0) blocker = `Still needed: ${missing.map((m) => getShopItem(m).name.toLowerCase()).join(', ')}.`;
  else if (!onThisTrip && heartsToLeave < MIN_HEARTS_TO_LEAVE) blocker = 'You have no hearts left. Rest at the campfire before you set off.';

  const go = async (action: 'start' | 'continue') => {
    setPending(true);
    setError(null);
    try {
      const res = action === 'start' ? await crossingApi.start(c.id, regionId, timed, actionKey.current, true) : await crossingApi.next(c.id, actionKey.current);
      actionKey.current = newActionKey();
      setCampaign(res.campaign);
      play('button');
      if (res.challenge) {
        navigate(paths.crossing(c.id, res.challenge.id));
        return;
      }
      // The trip has started; swim to the end (rules v2.10).
      setPending(false);
      setSwimming(true);
    } catch (err) {
      // After a lost connection keep the same key, so pressing again can never start two trips.
      const uncertain = err instanceof ApiError && (err.code === 'NETWORK' || err.status >= 500);
      if (!uncertain) actionKey.current = newActionKey();
      setError(err instanceof Error ? err.message : 'Could not start the expedition.');
      setPending(false);
    }
  };

  /** Rules v2.10: the player steered the whole swim; the server clears the level with no picture. */
  const finishSwim = async () => {
    setPending(true);
    setError(null);
    try {
      const res = await crossingApi.finish(c.id, actionKey.current);
      actionKey.current = newActionKey();
      setCampaign(res.campaign);
      play('rescue');
      navigate(paths.checkpoint(c.id));
    } catch (err) {
      const uncertain = err instanceof ApiError && (err.code === 'NETWORK' || err.status >= 500);
      if (!uncertain) actionKey.current = newActionKey();
      setError(err instanceof Error ? err.message : 'Could not finish the swim. Press Continue Expedition to try again.');
      setPending(false);
    }
  };

  /** Back on a trip after a reload: an open picture is resumed, otherwise the swim starts again. */
  const continueTrip = () => {
    if (c.activeChallengeId) void go('continue');
    else setSwimming(true);
  };

  const rescued = c.companions.map((id) => `${COMPANIONS[id].name}, ${COMPANIONS[id].role}: ${COMPANIONS[id].ability}`);

  return (
    <main className="route__main">
      <header className="route__head">
        <p className="eyebrow route__eyebrow">
          {region.name} · {region.difficulty}
        </p>
        <h1 className="route__title">{story.title}</h1>
        <HowToPlayButton onClick={crossingGuide.show} className="route__howto" />
      </header>
      {/* How to play (3 Dec 2026): opens here by itself the first time, before any crossing timer runs. */}
      <HowToPlayDialog id="crossing" open={crossingGuide.open} onClose={crossingGuide.close} />

      <div className="route__story">
        <img className="route__art" src={scenes[story.art]} alt={story.artAlt} width={624} height={336} />
        <section className="panel route__goal" aria-labelledby="route-goal">
          <h2 id="route-goal" className="route__panel-title">
            {story.goal}
          </h2>
          <p className="route__text">{story.text()}</p>
          {status !== 'cleared' && <WeatherCard weather={weather} timed={onThisTrip ? c.expedition?.timed : timed} />}
        </section>
      </div>

      <section className="panel route__ready" aria-labelledby="route-ready">
        <h2 id="route-ready" className="route__panel-title">
          {onThisTrip ? 'Your expedition is under way.' : 'Ready for the river?'}
        </h2>

        <ul className="route__gear" aria-label="Required gear">
          {region.requiredItems.map((item) => {
            const has = owned.includes(item);
            return (
              <li key={item} className={has ? 'route__gear-item' : 'route__gear-item route__gear-item--missing'}>
                <span className="route__check" aria-hidden="true">
                  {has ? '✓' : '✕'}
                </span>
                {getShopItem(item).name}
                <span className="visually-hidden">{has ? ': owned' : ': missing'}</span>
              </li>
            );
          })}
        </ul>

        <p className="route__text route__facts">
          {onThisTrip && c.expedition
            ? `Swim in progress · Hearts ${c.hearts} / ${MAX_HEARTS}`
            : `One swim · reach the end to clear the level · You set off with ${heartsToLeave} / ${MAX_HEARTS} hearts${heartsToLeave < MAX_HEARTS ? ' (rest at the campfire to recover more)' : ''}`}
          <br />
          {rescued.length === 0 ? 'Companion abilities: none rescued yet.' : 'Companion abilities:'}
        </p>
        {rescued.length > 0 && (
          <ul className="route__abilities">
            {rescued.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}

        {!onThisTrip && (
          <fieldset className="route__mode" disabled={pending || blocker !== null}>
            <legend className="eyebrow route__mode-label">Expedition mode</legend>
            <div className="route__mode-options">
            <label className={`route__mode-option${!timed ? ' route__mode-option--on' : ''}`}>
              <input type="radio" name="mode" checked={!timed} onChange={() => setTimed(false)} />
              Untimed
            </label>
            <label className={`route__mode-option${timed ? ' route__mode-option--on' : ''}`}>
              <input type="radio" name="mode" checked={timed} onChange={() => setTimed(true)} />
              Timed · {timerSeconds}s per danger check
            </label>
            </div>
          </fieldset>
        )}

        <div className="route__actions">
          {onThisTrip ? (
            <button type="button" className="btn btn-primary route__start" onClick={continueTrip} disabled={pending || swimming} aria-busy={pending}>
              {pending ? 'Please wait…' : 'Continue Expedition'}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary route__start"
              onClick={() => void go('start')}
              disabled={pending || swimming || blocker !== null}
              aria-busy={pending}
              aria-describedby="route-note"
            >
              {pending ? 'Setting off…' : 'Start Expedition'}
            </button>
          )}
          <Link to={onThisTrip ? paths.map(c.id) : paths.camp(c.id)} className="btn btn-chip route__back">
            {onThisTrip ? 'River Map' : 'Return to Camp'}
          </Link>
        </div>

        {error ? (
          <p className="form-alert route__note" role="alert">
            {error}
          </p>
        ) : (
          <p id="route-note" className="route__note" aria-live="polite">
            {onThisTrip ? (
              'Your hearts are saved. Continue to swim the level again from the start.'
            ) : blocker ? (
              <>
                {blocker}{' '}
                {status === 'available' && missing.length > 0 && c.state === 'at_camp' && <Link to={paths.shop(c.id)}>Open the shop</Link>}
                {status !== 'available' && <Link to={paths.map(c.id)}>Open the river map</Link>}
                {c.state === 'failed' && <Link to={paths.failed(c.id)}>Go back to camp</Link>}
              </>
            ) : (
              'Choose before leaving; settings do not pause a timer.'
            )}
          </p>
        )}
      </section>

      {swimming && (
        <RiverSwim
          regionId={regionId}
          character={c.character}
          leg={1}
          legs={region.encounters}
          weather={weather?.kind ?? null}
          onArrive={(how) => {
            setSwimming(false);
            // Steered the whole way: the level is cleared. Otherwise one counting picture decides it.
            if (how === 'swam') void finishSwim();
            else void go('continue');
          }}
          danger={{
            campaignId: c.id,
            hearts: c.hearts,
            onCampaign: setCampaign,
            onFailed: () => navigate(paths.failed(c.id)),
          }}
        />
      )}
    </main>
  );
}
