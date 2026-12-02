// Loads the river weather for all regions once, by a JSON-RPC call to the server procedure "weather.list"
// (3 Dec 2026; the same data is also at GET /api/weather). Weather is extra information:
// if it cannot be loaded, pages still work and simply show no weather.
import { useEffect, useState } from 'react';
import type { RegionId, RegionWeather } from '@riverbound/shared';
import { rpc } from '../services/rpc.ts';

export function useRegionWeather(): Partial<Record<RegionId, RegionWeather>> | null {
  const [weather, setWeather] = useState<Partial<Record<RegionId, RegionWeather>> | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    rpc<RegionWeather[]>('weather.list')
      .then((list) => {
        if (!controller.signal.aborted) setWeather(Object.fromEntries(list.map((w) => [w.regionId, w])));
      })
      .catch(() => {
        if (!controller.signal.aborted) setWeather({});
      });
    return () => controller.abort();
  }, []);
  return weather;
}
