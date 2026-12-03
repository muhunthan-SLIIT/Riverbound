// Page 25: Help, Rules & Credits (Figma node 18:560). Open to everyone, signed in or not.
// The numbers (prices, rewards, timers) come from the shared game rules, so this guide
// always matches what the server actually does.
//
// Cookies & privacy (3 Dec 2026, UK PECR / ICO guidance): lists everything Riverbound stores on the
// player's device. Today all of it is strictly necessary (sign-in, security) or a setting the player chose,
// so no consent banner is needed. RULE: before adding analytics, advertising or any other tracking,
// add a consent banner first, and update this section and docs/privacy-and-cookies.md.
import { useEffect } from 'react';
import {
  CHEST_LOOT_COINS,
  FEED_MIN_UNFED,
  FEED_BONUS_COINS,
  FISH_SALE_PRICE,
  MAX_HEARTS,
  REST_HEART_MINUTES,
  POINTS_PARTIAL,
  POINTS_PERFECT,
  POINTS_PER_HEART_REGION_BONUS,
  REGIONS,
  getShopItem,
} from '@riverbound/shared';
import { AccountFrame } from '../components/game/AccountFrame.tsx';
import '../styles/pages/help.css';

const price = (id: Parameters<typeof getShopItem>[0]) => getShopItem(id).price;
const timer = (id: (typeof REGIONS)[number]['id']) => REGIONS.find((r) => r.id === id)?.timerSeconds ?? 0;

const SECTIONS: { title: string; lines: string[] }[] = [
  {
    title: 'Catch & prepare',
    lines: [
      'Catch with your free hand net: a random 1 to 4 fish per catch.',
      `You need at least ${FEED_MIN_UNFED} unfed fish. A river picture (from the Fish API) decides how many you feed: its fish are your batch and its chests are food chests. Food is free.`,
      'Unfed and fed fish are kept separate; fish in a feeding batch are held until you finish or exit.',
    ],
  },
  {
    title: 'Feed & trade',
    lines: [
      'Solve whole-number maths. A wrong answer costs 1 heart; losing the last one returns the fish to the pen until you rest.',
      `Correct: every fish in the batch becomes fed, +${FEED_BONUS_COINS} coins, once per batch.`,
      `Only fed fish sell: ${FISH_SALE_PRICE} coins each.`,
    ],
  },
  {
    title: 'Equip & explore',
    lines: [
      `Buy the map first (${price('river_map')}), compass second (${price('compass')}).`,
      'Then the travel gear each route needs (goggles, outfit, life jacket, rope, boat).',
      'Own the full route kit before leaving.',
    ],
  },
  {
    title: 'Crossing outcomes',
    lines: [
      `Count the fish and the treasure chests. Both right: chests × ${CHEST_LOOT_COINS} coins, +${POINTS_PERFECT} points.`,
      `One right: half loot (rounded down), +${POINTS_PARTIAL} points, −1 heart.`,
      'Both wrong or time out: −1 heart, no loot, a fresh picture.',
      'Each crossing pays only the first time you clear it.',
    ],
  },
  {
    title: 'Hearts & companions',
    lines: [
      'Losing your last heart (even with one count right) gives no loot: back to camp. Coins, fish, gear and crew are kept.',
      `Rest at the campfire to recover hearts for free: the 1st comes back after ${REST_HEART_MINUTES[0]} min, the 2nd after ${REST_HEART_MINUTES[1]} min more, the 3rd after ${REST_HEART_MINUTES[2]} min more. You set off on a route with the hearts you have.`,
      `Scout: fish count once per region. Medic: +1 heart once per expedition (max ${MAX_HEARTS}). Navigator: route guidance.`,
      `Region bonus: ${POINTS_PER_HEART_REGION_BONUS} points for each heart you keep.`,
    ],
  },
  {
    title: 'Controls & internet',
    lines: [
      'Tab / Shift+Tab to move, Enter / Space to press. Counts are whole numbers.',
      'Riverbound needs an internet connection: your journey is saved on the server after every action.',
    ],
  },
];

export function HelpPage() {
  // Links such as /help#privacy open the page at that section.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  return (
    <AccountFrame scene="expeditionMap" className="help">
      {() => (
        <main className="help__card" aria-labelledby="help-title">
          <h1 id="help-title" className="help__title">
            A field guide to the river
          </h1>
          <p className="help__intro">Your objective: rescue Mira the Scout, Jonah the Medic and Tess the Navigator, buy a boat, and bring the whole crew home.</p>

          <div className="help__sections">
            {SECTIONS.map((section) => (
              <section key={section.title} className="help__section" aria-labelledby={`help-${section.title}`}>
                <h2 id={`help-${section.title}`} className="help__heading">
                  {section.title}
                </h2>
                {section.lines.map((line) => (
                  <p key={line} className="help__line">
                    {line}
                  </p>
                ))}
              </section>
            ))}
          </div>

          <p className="help__timers">
            Timers: Easy {timer('shallow_bend')}s · Medium {timer('reed_marsh')}s · Hard/final {timer('rapid_gorge')}s. Settings or reloading never reset a running
            timer. A picture that is really broken is replaced with no penalty.
          </p>

          <section id="privacy" className="help__credits help__privacy" aria-labelledby="privacy-title">
            <h2 id="privacy-title" className="help__heading">
              Cookies &amp; privacy
            </h2>
            <p className="help__line">Riverbound stores only what it needs to run the game. There are no advertising, analytics or tracking cookies.</p>
            <ul>
              <li>
                <strong>Sign-in cookie:</strong> keeps you logged in. It cannot be read by scripts on the page, it is removed when you sign out, and
                it expires after 7 days.
              </li>
              <li>
                <strong>Playing as a guest:</strong> uses the same sign-in cookie, for 30 days. A guest has no password, so after signing out or 30
                days the guest journey is deleted. Use Save my progress in Settings to keep it.
              </li>
              <li>
                <strong>Google sign-in cookie</strong> (only if you choose Google): a security check during sign-in, deleted after 10 minutes.
              </li>
              <li>
                <strong>Settings in your browser</strong> (local storage): sound on or off and volume, reduced motion, calm swim mode and your best swim
                times, and which "How to play" guides you have seen. You can clear them at any time in your browser settings.
              </li>
              <li>
                <strong>Your account:</strong> we keep your email address, explorer name and a scrambled (hashed) password, never the password
                itself, plus your saved journey. They are used only to run your account and are never shared or sold.
              </li>
              <li>
                Fonts are served by Riverbound itself, so your browser does not contact Google Fonts. River pictures and weather are fetched by our
                server, not by your browser.
              </li>
            </ul>
            <p className="help__line">
              Under the UK rules on cookies (PECR, guided by the ICO), sign-in and security cookies and settings you choose yourself do not need a
              consent banner. If Riverbound ever adds analytics or advertising, it will ask for your consent first.
            </p>
          </section>

          <section id="credits" className="help__credits" aria-labelledby="credits-title">
            <h2 id="credits-title" className="help__heading">
              Credits
            </h2>
            <ul>
              <li>
                Crossing pictures: <a href="https://marcconrad.com/uob/fish/doc.php">Fish Game API</a> © Marc Conrad, used for a non-commercial university
                project. When it is unavailable, the game uses its own drawn puzzles.
              </li>
              <li>
                Sound effects: <a href="https://freesound.org">Freesound</a>, CC0 (public domain) sounds only. Simple browser tones are used when Freesound is
                unavailable.
              </li>
              <li>
                River weather: <a href="https://open-meteo.com/">Weather data by Open-Meteo.com</a> (CC BY 4.0), live from four real rivers: the
                Nile at Aswan (easy), the Atrato at Quibdó (medium), the Zambezi at Victoria Falls (hard) and the Catatumbo at Lake Maracaibo
                (final). When the live weather does not fit a level, the game shows a backup and says so.
              </li>
              <li>Fonts: Fraunces and Inter (SIL Open Font License 1.1), served from Riverbound's own server.</li>
              <li>Artwork: provisional illustrations from the Riverbound Figma design.</li>
              <li>Riverbound by Ulaganesan Muhunthan (UOB 2541667), Distributed Service Architecture.</li>
            </ul>
          </section>
        </main>
      )}
    </AccountFrame>
  );
}
