/**
 * What can be told about a sign-in from the request alone: a device name from
 * the user agent, and a place from the geo headers a proxy or CDN adds.
 */

const BROWSERS: [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

const SYSTEMS: [RegExp, string][] = [
  [/Windows/, 'Windows'],
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Android/, 'Android'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
];

/** "Chrome on macOS", or whichever half can be told; null when neither. */
export function describeDevice(userAgent?: string | null): string | null {
  if (!userAgent) return null;
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1];
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1];
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? null;
}

type Headers = Record<string, string | string[] | undefined>;

function header(headers: Headers | undefined, names: string[]): string | null {
  for (const name of names) {
    const value = headers?.[name];
    const text = String(Array.isArray(value) ? value[0] : (value ?? '')).trim();
    if (text) return text;
  }
  return null;
}

/**
 * "Lagos, Nigeria" from the city and country headers set by Vercel,
 * CloudFront or Cloudflare; null when the host sends none.
 */
export function describeLocation(headers?: Headers): string | null {
  const rawCity = header(headers, [
    'x-vercel-ip-city',
    'cloudfront-viewer-city',
    'cf-ipcity',
  ]);
  const code = header(headers, [
    'x-vercel-ip-country',
    'cloudfront-viewer-country',
    'cf-ipcountry',
  ]);

  let city: string | null = null;
  if (rawCity) {
    try {
      city = decodeURIComponent(rawCity);
    } catch {
      city = rawCity;
    }
  }

  let country: string | null = null;
  if (code && /^[A-Za-z]{2}$/.test(code) && !/^(XX|T1)$/i.test(code)) {
    try {
      country =
        new Intl.DisplayNames(['en'], { type: 'region' }).of(
          code.toUpperCase(),
        ) ?? null;
    } catch {
      country = null;
    }
  }

  return [city, country].filter(Boolean).join(', ') || null;
}
