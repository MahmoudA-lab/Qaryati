const request = require('supertest');
const app = require('../src/app');
const prisma = require('../src/lib/prisma');

jest.mock('../src/lib/prisma', () => ({ village: { findFirst: jest.fn() } }));

const path = '/api/v1/villages/test-village/weather';
const current = { time: 1800000000, temperature_2m: 17.5, wind_speed_10m: 9 };

beforeEach(() => {
  prisma.village.findFirst.mockResolvedValue({ latitude: 32.27, longitude: 35.2 });
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ current }) });
});
afterEach(() => jest.restoreAllMocks());

test('requests weather for a public village and returns units and attribution', async () => {
  const { body } = await request(app).get(path).expect(200);
  expect(prisma.village.findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: 'test-village', status: { in: ['PUBLISHED', 'VERIFIED'] } }
  }));
  const [url] = fetch.mock.calls[0];
  expect(url.origin).toBe('https://api.open-meteo.com');
  expect(url.searchParams.get('latitude')).toBe('32.27');
  expect(url.searchParams.get('longitude')).toBe('35.2');
  expect(body.data).toEqual({
    time: new Date(current.time * 1000).toISOString(), temperatureC: 17.5,
    windSpeedKmh: 9, source: 'Open-Meteo', sourceUrl: 'https://open-meteo.com/'
  });
});

test.each([
  [null, 404],
  [{ latitude: null, longitude: 35 }, 422],
  [{ latitude: 91, longitude: 35 }, 422]
])('skips the provider for unavailable village coordinates %j', async (village, status) => {
  prisma.village.findFirst.mockResolvedValue(village);
  await request(app).get(path).expect(status);
  expect(fetch).not.toHaveBeenCalled();
});

test.each([
  { ok: false },
  { ok: true, json: async () => ({ current: { ...current, temperature_2m: null } }) }
])('returns a service error for a failed or incomplete reading', async response => {
  fetch.mockResolvedValue(response);
  const { body } = await request(app).get(path).expect(503);
  expect(body.error.code).toBe('WEATHER_UNAVAILABLE');
});

test('returns a gateway timeout when the provider exceeds the deadline', async () => {
  jest.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
  fetch.mockRejectedValue(new Error('Request aborted'));
  const { body } = await request(app).get(path).expect(504);
  expect(body.error.code).toBe('WEATHER_TIMEOUT');
});
