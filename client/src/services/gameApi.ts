// Typed functions for every backend endpoint the pages use.
// Pages call these instead of writing fetch() themselves.
import type {
  CampaignDTO,
  CharacterId,
  CompanionId,
  CrossingAnswerResult,
  CrossingChallengeDTO,
  FeedingAnswer,
  HazardAnswerResult,
  HazardStart,
  SwimFinishResult,
  LeaderboardDTO,
  ShareDTO,
  FeedingChallengeDTO,
  ItemId,
  RegionId,
  RouteStart,
  ShopItem,
  WeatherListDTO,
  ShopItemDTO,
  SoundDTO,
  UserDTO,
} from '@riverbound/shared';
import { api } from './apiClient.ts';

type CampaignResponse = { campaign: CampaignDTO };
type FeedingStart = { batchId: string; challenge: FeedingChallengeDTO; campaign: CampaignDTO };

export const authApi = {
  register: (body: { explorerName: string; email: string; password: string; confirmPassword: string }) =>
    api.post<{ user: UserDTO }>('/auth/register', body),
  login: (body: { email: string; password: string }) => api.post<{ user: UserDTO }>('/auth/login', body),
  logout: () => api.post<{ ok: true }>('/auth/logout'),
  /** Play as guest: a server account with no email or password (rules: GUEST_SESSION_DAYS). */
  guest: () => api.post<{ user: UserDTO }>('/auth/guest'),
  /** Save my progress: give the signed-in guest an email and password. */
  saveGuest: (body: { email: string; password: string; confirmPassword: string }) => api.post<{ user: UserDTO }>('/auth/guest/save', body),
  session: (signal?: AbortSignal) => api.get<{ user: UserDTO }>('/auth/session', signal),
  /** Which sign-in buttons work on this server (Google needs keys in server/.env). */
  providers: (signal?: AbortSignal) => api.get<{ google: boolean; apple: boolean }>('/auth/providers', signal),
};

/** Full-page address that starts Google sign-in. It is a normal link, not a fetch: the browser must visit Google. */
export const GOOGLE_SIGN_IN_URL = '/api/auth/google/start';

export const campaignApi = {
  list: () => api.get<{ campaigns: CampaignDTO[] }>('/campaigns'),
  create: (character: CharacterId, characterName: string, key?: string) =>
    api.post<CampaignResponse>('/campaigns', { character, characterName }, key),
  get: (id: string, signal?: AbortSignal) => api.get<CampaignResponse>(`/campaigns/${id}`, signal),
  abandon: (id: string) => api.post<CampaignResponse>(`/campaigns/${id}/abandon`, { confirm: true }),
  storyStep: (id: string, step: 'intro' | 'tutorial') => api.post<CampaignResponse>(`/campaigns/${id}/story`, { step }),
};

export const campApi = {
  catchFish: (id: string, key?: string) => api.post<{ caught: number; campaign: CampaignDTO }>(`/campaigns/${id}/fish/catch`, {}, key),
  sell: (id: string, quantity: number, key?: string) =>
    api.post<{ sold: number; earned: number; campaign: CampaignDTO }>(`/campaigns/${id}/fish/sell`, { quantity }, key),
  catalogue: () => api.get<{ items: ShopItem[] }>('/shop'),
  shop: (id: string) => api.get<{ items: ShopItemDTO[] }>(`/campaigns/${id}/shop`),
  buy: (id: string, itemId: ItemId, key?: string) => api.post<{ itemId: ItemId; campaign: CampaignDTO }>(`/campaigns/${id}/buy`, { itemId }, key),
  /** Campfire rest (rules v2.8): sit down; the server keeps the clock. */
  restStart: (id: string, key: string) => api.post<CampaignResponse>(`/campaigns/${id}/camp/rest/start`, {}, key),
  /** Stand up and keep the hearts earned so far. */
  restStop: (id: string, key: string) => api.post<CampaignResponse & { heartsGained: number }>(`/campaigns/${id}/camp/rest/stop`, {}, key),
};

export type FeedingAnswerResponse = {
  result: 'correct' | 'wrong';
  coinsAwarded: number;
  /** Rules v2.9: a wrong answer costs a heart. */
  heartsLost: number;
  /** The last heart was lost: the batch was cancelled and its fish are back in the pen. */
  outOfHearts: boolean;
  correctAnswer: FeedingAnswer;
  workedSolution: string[] | null;
  challenge: FeedingChallengeDTO;
  campaign: CampaignDTO;
};

export const feedingApi = {
  start: (id: string, key?: string) => api.post<FeedingStart>(`/campaigns/${id}/feeding/start`, {}, key),
  active: (id: string) => api.get<{ active: { batchId: string; challenge: FeedingChallengeDTO } | null }>(`/campaigns/${id}/feeding/active`),
  answer: (challengeId: string, answer: FeedingAnswer, key?: string) =>
    api.post<FeedingAnswerResponse>(`/challenges/${challengeId}/answer`, answer, key),
  retry: (batchId: string) => api.post<FeedingStart>(`/feeding-batches/${batchId}/retry`),
  cancel: (batchId: string) => api.post<CampaignResponse>(`/feeding-batches/${batchId}/cancel`),
};

type CrossingStart = { challenge: CrossingChallengeDTO; campaign: CampaignDTO };

export const crossingApi = {
  /** swimFirst (rules v2.6): start the trip now, the first crossing comes after the swim (challenge is null). */
  start: (id: string, regionId: RegionId, timed: boolean, key?: string, swimFirst = false) =>
    api.post<RouteStart>(`/campaigns/${id}/route/start`, { regionId, timed, swimFirst }, key),
  next: (id: string, key?: string) => api.post<CrossingStart>(`/campaigns/${id}/route/next`, {}, key),
  /** Rules v2.10: a self-steered swim reached the end; the level is cleared with no counting picture. */
  finish: (id: string, key?: string) => api.post<SwimFinishResult>(`/campaigns/${id}/route/finish`, {}, key),
  get: (challengeId: string, signal?: AbortSignal) => api.get<{ challenge: CrossingChallengeDTO }>(`/challenges/${challengeId}`, signal),
  answer: (challengeId: string, body: { fish: number; chests: number } | { timeout: true }, key?: string) =>
    api.post<CrossingAnswerResult>(`/challenges/${challengeId}/answer`, body, key),
  replace: (challengeId: string, key?: string) => api.post<CrossingStart>(`/challenges/${challengeId}/replacement`, {}, key),
  useCompanion: (id: string, companion: CompanionId, key?: string) =>
    api.post<{ hintFish: number | null; challenge: CrossingChallengeDTO | null; campaign: CampaignDTO }>(`/campaigns/${id}/companions/${companion}/use`, {}, key),
  returnToCamp: (id: string, key?: string) => api.post<CampaignResponse>(`/campaigns/${id}/return-to-camp`, {}, key),
  /** Danger check (rules v2.6): the swimmer hit a danger. Answer it like a crossing; no coins, can cost a heart. */
  startHazard: (id: string, key?: string) => api.post<HazardStart>(`/campaigns/${id}/hazard`, {}, key),
  answerHazard: (challengeId: string, body: { fish: number; chests: number } | { timeout: true }, key?: string) =>
    api.post<HazardAnswerResult>(`/challenges/${challengeId}/answer`, body, key),
  /** The danger check's picture is really broken on the server: closed with no penalty. */
  skipBrokenHazard: (challengeId: string, key?: string) => api.post<HazardStart>(`/challenges/${challengeId}/replacement`, {}, key),
};

export const leaderboardApi = {
  get: (signal?: AbortSignal) => api.get<LeaderboardDTO>('/leaderboard', signal),
};

export const soundApi = {
  list: () => api.get<{ sounds: SoundDTO[] }>('/sounds'),
};

/** River weather (Open-Meteo via the worker): what each region would use if a trip started now. */
/** Share my result: a signed JWT link for a finished journey; reading one needs no sign-in. */
export const shareApi = {
  create: (campaignId: string) => api.post<{ token: string; path: string; expiresAt: string }>(`/campaigns/${campaignId}/share`),
  read: (token: string, signal?: AbortSignal) => api.get<{ share: ShareDTO }>(`/share/${encodeURIComponent(token)}`, signal),
};

export const weatherApi = {
  list: (signal?: AbortSignal) => api.get<WeatherListDTO>('/weather', signal),
};
