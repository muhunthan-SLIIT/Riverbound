# Privacy and cookies — Riverbound

Updated 3 December 2026. This is a design note for a non-commercial university project, not legal advice.

## The rules that apply

- **PECR** (Privacy and Electronic Communications Regulations 2003, regulation 6), enforced by the **ICO**.
  It protects the user's device, whether or not the stored data is personal data, and covers cookies
  **and** similar technologies such as local storage.
- Storing anything on a device needs clear information and consent, **unless an exception applies**:
  the "communication" exception or the "strictly necessary" exception (judged from the user's point of view).
- The **Data (Use and Access) Act 2025** (fully in force since June 2026) lists authentication, security
  and preventing technical faults as strictly necessary, and adds exceptions for statistics, appearance or
  functionality, and emergency assistance.
- **UK GDPR** also applies to the account data (email address), so players are told what is kept and why.

## What Riverbound stores on the player's device

| Item | Set by | Purpose | Lifetime | Exception | Consent needed |
| --- | --- | --- | --- | --- | --- |
| Session cookie (HttpOnly, SameSite=Lax, Secure in production) | `server/src/middleware/auth.ts` | Keeps the player signed in | `SESSION_DAYS` (7 days); deleted on sign-out | Strictly necessary (authentication) | No |
| Google sign-in cookie (state + PKCE verifier) | `server/src/controllers/auth.controller.ts` | Security check during Google sign-in | 10 minutes | Strictly necessary (security, authentication) | No |
| Sound settings (localStorage) | `client/src/hooks/useSound.ts` | Sound on/off and volume | Until cleared | Setting chosen by the player (functionality) | No |
| Comfort / reduced-motion setting (localStorage) | `client/src/hooks/ComfortContext.tsx` | Reduced motion | Until cleared | Setting chosen by the player (accessibility) | No |
| Calm swim mode and best swim times (localStorage) | `client/src/components/game/RiverSwim.tsx` | Swim preferences and personal best | Until cleared | Functionality requested by the player | No |

No advertising, analytics, tracking pixels or third-party cookies are used. Fonts are self-hosted
(`client/src/styles/fonts.css`), so the browser does not contact Google Fonts. The Fish API, Open-Meteo
and Freesound are called by the server and worker, never by the player's browser.

## Account data (UK GDPR)

Email address, explorer name, a salted scrypt password hash (never the password), and the saved journey.
Used only to run the account; not shared or sold. Players are told this in Help → Cookies & privacy
(`/help#privacy`), linked from the Sign In and Register pages.

## Rule for future changes

**Before adding analytics, advertising or any other tracking, add a consent banner first** (no
non-essential storage until the player agrees), then update this file and the Help section.

## For the presentation (Week 5 — Virtual Identity)

> "PECR, enforced by the ICO, requires consent for anything stored on the user's device unless it is
> strictly necessary. My sign-in session cookie is strictly necessary for authentication, so no cookie
> banner is needed. I made it HttpOnly and SameSite against cookie theft, as the lecture warned. Local
> storage only holds settings the player chose, the fonts are self-hosted so nothing goes to Google, and
> everything is explained in Help → Cookies & privacy."
