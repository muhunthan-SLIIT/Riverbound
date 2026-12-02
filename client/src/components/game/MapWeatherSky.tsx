// River Map weather sky (2 Dec 2026). Looks only. When the player selects a level on the map, the light
// and sky over the painted map change to that level's river weather (live Open-Meteo reading or the
// labelled backup, from useRegionWeather):
//   sunny     warm sunlight, a few thin cloud shadows drifting over the map
//   cloudy    softer light, more cloud shadows
//   overcast  cool grey light, heavy cloud cover
//   fog       milky fog banks drifting across
//   drizzle   grey light, fine light rain
//   rain      dark light, steady rain blown by the wind
//   storm     very dark, heavy rain, fast clouds and a soft lightning glow now and then
// The wind speed tilts the rain and sets how fast the cloud shadows drift. All layers are always
// present and only their opacity changes, so switching levels cross-fades smoothly. With reduced
// motion nothing moves and there is no lightning: only the light and a still rain texture.
import type { CSSProperties } from 'react';
import type { RegionWeather } from '@riverbound/shared';
import '../../styles/components/map-sky.css';

export type SkyLook = 'sunny' | 'cloudy' | 'overcast' | 'fog' | 'drizzle' | 'rain' | 'storm';

/** Picks the look from the WMO weather code (the same codes the weather card describes). */
export function skyLook(w: Pick<RegionWeather, 'weatherCode' | 'kind'>): SkyLook {
  const code = w.weatherCode;
  if (code >= 95) return 'storm';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code >= 71) return 'drizzle'; // snow codes: never expected on these tropical rivers; show light showers
  if (code === 3) return 'overcast';
  if (code === 2) return 'cloudy';
  if (code <= 1) return w.kind === 'storm' ? 'storm' : 'sunny';
  return 'cloudy';
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function MapWeatherSky({ weather }: { weather: RegionWeather | null | undefined }) {
  const look: SkyLook | 'none' = weather ? skyLook(weather) : 'none';
  const wind = weather?.windKmh ?? 0;
  const vars = {
    // Stronger wind: rain falls more slanted (up to 28 degrees) and clouds drift faster.
    '--sky-tilt': `${clamp(wind * 0.6, 4, 28).toFixed(1)}deg`,
    '--sky-cloud-time': `${clamp(150 - wind * 2.2, 38, 150).toFixed(0)}s`,
  } as CSSProperties;

  return (
    <div className={`mapsky mapsky--${look}`} style={vars} aria-hidden="true" data-look={look}>
      <div className="mapsky__tint" />
      <div className="mapsky__sun" />
      <div className="mapsky__clouds mapsky__clouds--far" />
      <div className="mapsky__clouds mapsky__clouds--near" />
      <div className="mapsky__fog" />
      <div className="mapsky__rain mapsky__rain--fine" />
      <div className="mapsky__rain mapsky__rain--heavy" />
      <div className="mapsky__flash" />
    </div>
  );
}
