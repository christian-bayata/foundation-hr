import { describeDevice, describeLocation } from './session.utility';

describe('session utility', () => {
  describe('describeDevice', () => {
    it.each([
      [
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Chrome on macOS',
      ],
      [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0',
        'Edge on Windows',
      ],
      [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
        'Safari on iOS',
      ],
      [
        'Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0',
        'Firefox on Linux',
      ],
      [
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
        'Chrome on Android',
      ],
    ])('names %s', (userAgent, expected) => {
      expect(describeDevice(userAgent)).toBe(expected);
    });

    it('gives the half it can tell, or null', () => {
      expect(describeDevice('curl/8.0')).toBeNull();
      expect(describeDevice('PostmanRuntime (Windows)')).toBe('Windows');
      expect(describeDevice(undefined)).toBeNull();
    });
  });

  describe('describeLocation', () => {
    it('joins the city and the country name from the geo headers', () => {
      expect(
        describeLocation({
          'x-vercel-ip-city': 'Port%20Harcourt',
          'x-vercel-ip-country': 'NG',
        }),
      ).toBe('Port Harcourt, Nigeria');
    });

    it('works with the country alone and understands CloudFront and Cloudflare', () => {
      expect(describeLocation({ 'cf-ipcountry': 'GB' })).toBe('United Kingdom');
      expect(
        describeLocation({
          'cloudfront-viewer-city': 'Accra',
          'cloudfront-viewer-country': 'GH',
        }),
      ).toBe('Accra, Ghana');
    });

    it('is null when the host sends nothing usable', () => {
      expect(describeLocation({})).toBeNull();
      expect(describeLocation(undefined)).toBeNull();
      expect(describeLocation({ 'cf-ipcountry': 'XX' })).toBeNull();
    });
  });
});
