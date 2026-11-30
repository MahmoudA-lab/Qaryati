const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { asyncHandler, HttpError, parse } = require('../lib/http');

const router = express.Router();
const query = z.object({
  name: z.string().trim().min(2).max(120).regex(/^[\p{L}\p{M}\p{N} '\u2019().,-]+$/u)
}).strict();

function normalizedTitle(title) {
  return title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[’']/g, '').replace(/\s+/g, ' ').trim();
}

async function searchWikipedia(name) {
  const language = /\p{Script=Arabic}/u.test(name) ? 'ar' : 'en';
  const url = new URL('https://' + language + '.wikipedia.org/w/api.php');
  url.search = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', generator: 'search',
    gsrsearch: 'intitle:"' + name + '"', gsrnamespace: '0', gsrlimit: '10',
    prop: 'extracts|info|pageprops', inprop: 'url', ppprop: 'disambiguation',
    exintro: '1', explaintext: '1', exchars: '650', exlimit: 'max'
  }).toString();
  const response = await fetch(url, {
    signal: AbortSignal.timeout(6000),
    headers: { 'User-Agent': 'Qaryati/1.0 (https://github.com/MahmoudA-lab/Qaryati)' }
  });
  if (!response.ok) throw new Error('Wikipedia request failed');
  const body = await response.json();
  if (body.error || (!body.query && !body.batchcomplete)) throw new Error('Invalid Wikipedia response');
  const title = normalizedTitle(name);
  return (body.query?.pages || []).filter(page => {
    const baseTitle = normalizedTitle(page.title.split(/\s*[(,،]/)[0]);
    return (baseTitle === title || normalizedTitle(page.title) === title) &&
      !Object.hasOwn(page.pageprops || {}, 'disambiguation') &&
      /فلسطين|الضفة الغربية|قطاع غزة|Palestin|West Bank|Gaza Strip/i.test(page.extract) &&
      /قرية|بلدة|مدينة|تجمع|village|town|city|locality/i.test(page.extract) && page.fullurl;
  }).sort((a, b) => a.index - b.index).map(page => ({
    title: page.title, summary: page.extract, url: page.fullurl, language,
    source: 'Wikipedia contributors', license: 'https://creativecommons.org/licenses/by-sa/4.0/'
  }));
}

/**
 * @swagger
 * /api/v1/village-info:
 *   get:
 *     tags: [Villages]
 *     summary: Look up a Palestinian village by its Arabic or English name
 *     description: Returns public Qaryati records and separately attributed Wikipedia matches. Multiple results can share a name.
 *     parameters:
 *       - in: query
 *         name: name
 *         required: true
 *         schema: { type: string, minLength: 2, maxLength: 120 }
 *         example: سبسطية
 *     responses:
 *       200: { description: Matching village records and Wikipedia summaries. }
 *       400: { description: Missing or invalid name. }
 *       404: { description: Neither source returned a matching village. }
 *       503: { description: Wikipedia unavailable and no public local match. }
 */
router.get('/', asyncHandler(async (req, res) => {
  const { name } = parse(query, req.query);
  const match = { equals: name, mode: 'insensitive' };
  const [villages, articles] = await Promise.all([
    prisma.village.findMany({
      where: {
        status: { in: ['PUBLISHED', 'VERIFIED'] },
        OR: [{ currentNameAr: match }, { currentNameEn: match }, { names: { some: { name: match } } }]
      },
      include: { landmarks: true, populations: { orderBy: { year: 'desc' } } },
      orderBy: [{ governorate: 'asc' }, { id: 'asc' }]
    }),
    searchWikipedia(name).catch(() => null)
  ]);
  if (!villages.length && articles === null) {
    throw new HttpError(503, 'WIKIPEDIA_UNAVAILABLE', 'Wikipedia is temporarily unavailable');
  }
  if (!villages.length && !articles.length) {
    throw new HttpError(404, 'NOT_FOUND', 'No matching village found');
  }
  res.json({ data: { villages, articles: articles || [] }, wikipediaAvailable: articles !== null });
}));

module.exports = router;
