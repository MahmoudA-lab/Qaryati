const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { asyncHandler, HttpError, parse } = require('../lib/http');

const router = express.Router();

const USER_AGENT =
  'Qaryati/1.0 (https://github.com/MahmoudA-lab/Qaryati)';

const query = z.object({
  name: z.string().trim().min(2).max(120)
    .regex(/^[\p{L}\p{M}\p{N} '\u2019().,-]+$/u)
}).strict();

function normalizedTitle(title) {
  return title.normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchJson(url, source) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(6000),
    headers: { 'User-Agent': USER_AGENT }
  });

  if (!response.ok) {
    throw new Error(`${source} request failed`);
  }

  const body = await response.json();

  if (body.error) {
    throw new Error(`${source} returned an API error`);
  }

  return body;
}

async function searchWikipedia(name) {
  const language = /\p{Script=Arabic}/u.test(name) ? 'ar' : 'en';

  const url = new URL(
    `https://${language}.wikipedia.org/w/api.php`
  );

  url.search = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    generator: 'search',
    gsrsearch: `intitle:"${name}"`,
    gsrnamespace: '0',
    gsrlimit: '10',
    prop: 'extracts|info|pageprops',
    inprop: 'url',
    ppprop: 'disambiguation|wikibase_item',
    exintro: '1',
    explaintext: '1',
    exchars: '650',
    exlimit: 'max'
  }).toString();

  const body = await fetchJson(url, 'Wikipedia');

  if (!body.query && !body.batchcomplete) {
    throw new Error('Invalid Wikipedia response');
  }

  const title = normalizedTitle(name);

  return (body.query?.pages || [])
    .filter(page => {
      const pageTitle = normalizedTitle(page.title);
      const baseTitle = normalizedTitle(
        page.title.split(/\s*[(,،]/)[0]
      );

      const extract = page.extract || '';

      return (
        (baseTitle === title || pageTitle === title) &&
        !Object.hasOwn(page.pageprops || {}, 'disambiguation') &&
        /فلسطين|الضفة الغربية|قطاع غزة|Palestin|West Bank|Gaza Strip/i.test(extract) &&
        /قرية|بلدة|مدينة|تجمع|village|town|city|locality/i.test(extract) &&
        page.fullurl
      );
    })
    .sort((a, b) => a.index - b.index)
    .map(page => ({
      title: page.title,
      summary: page.extract,
      url: page.fullurl,
      wikidataId: page.pageprops?.wikibase_item || null,
      language,
      source: 'Wikipedia contributors',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/'
    }));
}

async function searchWikidata(name, linkedEntityIds = []) {
  const language = /\p{Script=Arabic}/u.test(name) ? 'ar' : 'en';

  let candidates = [];

  // Prefer Wikidata IDs obtained directly from matching Wikipedia articles.
  const validLinkedIds = [
    ...new Set(linkedEntityIds.filter(id => /^Q\d+$/.test(id || '')))
  ];

  if (validLinkedIds.length) {
    candidates = validLinkedIds.map(id => ({
      id,
      linkedFromWikipedia: true
    }));
  } else {
    // Fall back to the normal Wikidata search if Wikipedia
    // does not provide a linked Wikidata entity.
    const searchUrl = new URL('https://www.wikidata.org/w/api.php');

    searchUrl.search = new URLSearchParams({
      action: 'wbsearchentities',
      search: name,
      language,
      uselang: language,
      type: 'item',
      limit: '10',
      format: 'json'
    }).toString();

    const searchBody = await fetchJson(searchUrl, 'Wikidata');

    candidates = (searchBody.search || [])
      .filter(item => /^Q\d+$/.test(item.id || ''))
      .map(item => ({
        id: item.id,
        label: item.label || '',
        description: item.description || '',
        linkedFromWikipedia: false
      }));
  }

  if (!candidates.length) {
    return [];
  }

  // Retrieve structured information for the selected entities.
  const entitiesUrl = new URL('https://www.wikidata.org/w/api.php');

  entitiesUrl.search = new URLSearchParams({
    action: 'wbgetentities',
    ids: candidates.map(item => item.id).join('|'),
    props: 'labels|descriptions|aliases|claims',
    languages: 'ar|en',
    format: 'json',
    formatversion: '2'
  }).toString();

  const entitiesBody = await fetchJson(entitiesUrl, 'Wikidata');

  const target = normalizedTitle(name);

  return candidates.map(candidate => {
    const entity = entitiesBody.entities?.[candidate.id];

    if (!entity || entity.missing !== undefined) {
      return null;
    }

    const label =
      entity.labels?.[language]?.value ||
      entity.labels?.en?.value ||
      entity.labels?.ar?.value ||
      candidate.label ||
      '';

    const aliases = [
      ...(entity.aliases?.[language] || []),
      ...(entity.aliases?.en || []),
      ...(entity.aliases?.ar || [])
    ];

    const exactMatch =
      normalizedTitle(label) === target ||
      aliases.some(alias => normalizedTitle(alias.value) === target);

    // An exact Wikipedia-to-Wikidata link is also accepted.
    if (!exactMatch && !candidate.linkedFromWikipedia) {
      return null;
    }

    const description =
      entity.descriptions?.[language]?.value ||
      entity.descriptions?.en?.value ||
      entity.descriptions?.ar?.value ||
      candidate.description ||
      '';

    const claims = entity.claims || {};

    // Check whether Wikidata explicitly identifies the place as Palestinian.
    const isInPalestine = (claims.P17 || []).some(statement =>
      statement.mainsnak?.datavalue?.value?.id === 'Q219060'
    );

    // Some Palestinian places may not have a country claim,
    // so also check their descriptions.
    const hasPalestinianDescription =
      /فلسطين|الضفة الغربية|قطاع غزة|Palestin|West Bank|Gaza Strip/i
        .test(description);

    // Reject places that cannot be positively identified as Palestinian.
    if (!isInPalestine && !hasPalestinianDescription) {
      return null;
    }

    const coordinates = (claims.P625 || [])
      .map(statement => statement.mainsnak?.datavalue?.value)
      .find(value =>
        value &&
        Number.isFinite(value.latitude) &&
        Number.isFinite(value.longitude)
      );

    return {
      id: candidate.id,
      label,
      description,
      latitude: coordinates?.latitude ?? null,
      longitude: coordinates?.longitude ?? null,
      url: `https://www.wikidata.org/wiki/${candidate.id}`,
      language,
      source: 'Wikidata',
      license: 'CC0 1.0',
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/'
    };
  }).filter(Boolean);
}

/**
 * @swagger
 * /api/v1/village-info:
 *   get:
 *     tags: [Villages]
 *     summary: Look up a Palestinian village by Arabic or English name
 *     description: Searches Qaryati, Wikipedia and Wikidata.
 *     parameters:
 *       - in: query
 *         name: name
 *         required: true
 *         schema:
 *           type: string
 *           minLength: 2
 *           maxLength: 120
 *         example: سبسطية
 *     responses:
 *       200:
 *         description: Matching local records and external information.
 *       400:
 *         description: Missing or invalid name.
 *       404:
 *         description: No matching village found.
 *       503:
 *         description: External sources unavailable and no local match.
 */

router.get('/', asyncHandler(async (req, res) => {
  const { name } = parse(query, req.query);

  const match = {
    equals: name,
    mode: 'insensitive'
  };

  // Search local database and Wikipedia first.
  const [villages, articles] = await Promise.all([
    prisma.village.findMany({
      where: {
        status: { in: ['PUBLISHED', 'VERIFIED'] },
        OR: [
          { currentNameAr: match },
          { currentNameEn: match },
          { names: { some: { name: match } } }
        ]
      },
      include: {
        landmarks: true,
        populations: {
          orderBy: { year: 'desc' }
        }
      },
      orderBy: [
        { governorate: 'asc' },
        { id: 'asc' }
      ]
    }),

    searchWikipedia(name).catch(() => null)
  ]);

  // Extract Wikidata IDs from matching Wikipedia articles.
  const linkedEntityIds = (articles || [])
    .map(article => article.wikidataId)
    .filter(Boolean);

  // Search Wikidata using the linked IDs when available.
  const places = await searchWikidata(name, linkedEntityIds)
    .catch(() => null);

  const externalResults = [
    ...(articles || []),
    ...(places || [])
  ];

  if (
    !villages.length &&
    !externalResults.length &&
    (articles === null || places === null)
  ) {
    throw new HttpError(
      503,
      'EXTERNAL_SOURCES_UNAVAILABLE',
      'External information sources are temporarily unavailable'
    );
  }

  if (!villages.length && !externalResults.length) {
    throw new HttpError(
      404,
      'NOT_FOUND',
      'No matching village found'
    );
  }

  res.json({
    data: {
      villages,
      articles: articles || [],
      wikidata: places || []
    },
    wikipediaAvailable: articles !== null,
    wikidataAvailable: places !== null
  });
}));

module.exports = router;