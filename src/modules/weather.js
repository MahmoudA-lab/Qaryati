const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { asyncHandler, HttpError } = require('../lib/http');

const router = express.Router();
const coordinates = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180)
});
const currentWeather = z.object({
  time: z.number().int(),
  temperature_2m: z.number().finite(),
  wind_speed_10m: z.number().finite().nonnegative()
});

async function loadWeather(latitude, longitude) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude, longitude, current: 'temperature_2m,wind_speed_10m',
    temperature_unit: 'celsius', wind_speed_unit: 'kmh', timeformat: 'unixtime'
  }).toString();
  const signal = AbortSignal.timeout(4000);
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('Provider request failed');
    const { current } = await response.json();
    const reading = currentWeather.parse(current);
    return {
      time: new Date(reading.time * 1000).toISOString(),
      temperatureC: reading.temperature_2m,
      windSpeedKmh: reading.wind_speed_10m,
      source: 'Open-Meteo',
      sourceUrl: 'https://open-meteo.com/'
    };
  } catch (err) {
    if (signal.aborted) throw new HttpError(504, 'WEATHER_TIMEOUT', 'Weather provider timed out');
    throw new HttpError(503, 'WEATHER_UNAVAILABLE', 'Current weather is unavailable');
  }
}

/**
 * @swagger
 * /api/v1/villages/{villageId}/weather:
 *   get:
 *     tags: [Villages]
 *     summary: Get current weather for a published or verified village
 *     description: Uses the village coordinates to retrieve current weather from Open-Meteo.
 *     parameters:
 *       - in: path
 *         name: villageId
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Current temperature and wind speed with UTC time and provider attribution.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: object
 *                   properties:
 *                     time: { type: string, format: date-time }
 *                     temperatureC: { type: number }
 *                     windSpeedKmh: { type: number }
 *                     source: { type: string }
 *                     sourceUrl: { type: string, format: uri }
 *       404: { description: Village unavailable to the public. }
 *       422: { description: Village has missing or invalid coordinates. }
 *       503: { description: Weather provider failed or returned an incomplete reading. }
 *       504: { description: Weather provider timed out. }
 */
router.get('/:villageId/weather', asyncHandler(async (req, res) => {
  const village = await prisma.village.findFirst({
    where: { id: req.params.villageId, status: { in: ['PUBLISHED', 'VERIFIED'] } },
    select: { latitude: true, longitude: true }
  });
  if (!village) throw new HttpError(404, 'NOT_FOUND', 'Village not found');
  if (!coordinates.safeParse(village).success) {
    throw new HttpError(422, 'WEATHER_COORDINATES_MISSING', 'Village requires valid coordinates');
  }
  const data = await loadWeather(village.latitude, village.longitude);
  res.json({ data });
}));

module.exports = router;
