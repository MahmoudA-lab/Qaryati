const express = require('express');
const { z } = require('zod');
const { asyncHandler, HttpError, parse } = require('../lib/http');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

const cache = new Map();
const TTL = 10 * 60 * 1000;

/**
 * @swagger
 * tags:
 *   name: Geocoding
 *   description: Search for geographic coordinates using an external geocoding provider.
 *
 * components:
 *   schemas:
 *     GeocodeResult:
 *       type: object
 *       nullable: true
 *       properties:
 *         displayName:
 *           type: string
 *           description: Full display name of the matched location.
 *         latitude:
 *           type: number
 *           format: double
 *           description: Latitude coordinate.
 *         longitude:
 *           type: number
 *           format: double
 *           description: Longitude coordinate.
 *
 *     GeocodeResponse:
 *       type: object
 *       properties:
 *         data:
 *           allOf:
 *             - $ref: '#/components/schemas/GeocodeResult'
 *           nullable: true
 *
 *     GeocodeError:
 *       type: object
 *       properties:
 *         error:
 *           type: object
 *           properties:
 *             code:
 *               type: string
 *             message:
 *               type: string
 */

/**
 * Search for a geographic location using Nominatim.
 *
 * Results are cached for 10 minutes.
 */
async function geocode(q) {
  const cached = cache.get(q);

  if (cached && cached.expires > Date.now()) {
    return cached.data;
  }

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    Number(process.env.GEOCODE_TIMEOUT_MS) || 3500
  );

  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');

    url.searchParams.set('q', q);
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '1');

    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'QaryatiEducationalBackend/1.0 (local course project)',
        'Accept': 'application/json'
      }
    });

    if (!response.ok) {
      throw new HttpError(
        503,
        'GEOCODER_UNAVAILABLE',
        'Geocoding provider unavailable'
      );
    }

    const json = await response.json();

    const data = json.length
      ? {
          displayName: json[0].display_name,
          latitude: Number(json[0].lat),
          longitude: Number(json[0].lon)
        }
      : null;

    cache.set(q, {
      data,
      expires: Date.now() + TTL
    });

    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new HttpError(
        504,
        'GEOCODER_TIMEOUT',
        'External geocoder timed out'
      );
    }

    if (err instanceof HttpError) {
      throw err;
    }

    throw new HttpError(
      503,
      'GEOCODER_UNAVAILABLE',
      'External geocoder unavailable'
    );
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * @swagger
 * /api/v1/geocode:
 *   get:
 *     summary: Search for a geographic location
 *     description: |
 *       Searches for a location using the Nominatim geocoding service.
 *       The result is cached for 10 minutes.
 *       Requires authentication and one of the following roles:
 *       ADMIN, EDITOR, or VERIFIER.
 *     tags: [Geocoding]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: q
 *         required: true
 *         description: Location name or search query.
 *         schema:
 *           type: string
 *           minLength: 3
 *           maxLength: 150
 *         example: Nablus, Palestine
 *     responses:
 *       200:
 *         description: Geocoding completed successfully. The data field is null when no result is found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/GeocodeResponse'
 *       400:
 *         description: Invalid query or additional query parameters.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/GeocodeError'
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: User does not have the required role.
 *       503:
 *         description: External geocoding provider is unavailable.
 *       504:
 *         description: External geocoding provider timed out.
 */
router.get(
  '/',
  authenticate,
  requireRole('ADMIN', 'EDITOR', 'VERIFIER'),
  asyncHandler(async (req, res) => {
    const { q } = parse(
      z.object({
        q: z.string().trim().min(3).max(150)
      }).strict(),
      req.query
    );

    const data = await geocode(q);

    res.json({ data });
  })
);

module.exports = router;