// The procedures offered over JSON-RPC (POST /api/rpc). All read-only and public; they call the same
// services and shared rules as the REST routes (GET /api/weather, GET /api/shop).
import { REGIONS, RULES_VERSION, SHOP_ITEMS, isRegionId } from '@riverbound/shared';
import { getRegionWeather, listRegionWeather } from '../services/weather.service.ts';
import { RpcParamsError, type RpcMethods } from './rpcServer.ts';

export const gameRpcMethods: RpcMethods = {
  'weather.list': {
    description: 'River weather for every region (live from Open-Meteo, or the labelled backup).',
    call: () => listRegionWeather(),
  },
  'weather.get': {
    description: 'River weather for one region. Params: { "regionId": "shallow_bend" | "reed_marsh" | "rapid_gorge" | "final_crossing" }.',
    call: (params) => {
      const regionId = (params as { regionId?: unknown } | undefined)?.regionId;
      if (!isRegionId(regionId)) throw new RpcParamsError('regionId must be one of the four region ids');
      return getRegionWeather(regionId, new Date());
    },
  },
  'shop.catalogue': {
    description: 'Every shop item with its price and what it needs first.',
    call: () => SHOP_ITEMS,
  },
  'game.rules': {
    description: 'The rules version and the four regions (crossings, difficulty, timer).',
    call: () => ({
      rulesVersion: RULES_VERSION,
      regions: REGIONS.map((r) => ({ id: r.id, name: r.name, difficulty: r.difficulty, encounters: r.encounters, timerSeconds: r.timerSeconds })),
    }),
  },
};
