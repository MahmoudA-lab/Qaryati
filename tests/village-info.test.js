const request = require('supertest');
const prisma = require('../src/lib/prisma');
const app = require('../src/app');

jest.mock('../src/lib/prisma', () => ({
  village: { findMany: jest.fn() }
}));

const endpoint = '/api/v1/village-info';

function apiResponse(body, ok = true) {
  return {
    ok,
    json: async () => body
  };
}

const arabicArticle = {
  title: 'سبسطية',
  extract: 'سبسطية بلدة فلسطينية تقع في محافظة نابلس في الضفة الغربية.',
  fullurl: 'https://ar.wikipedia.org/wiki/سبسطية',
  index: 1
};

beforeEach(() => {
  prisma.village.findMany.mockResolvedValue([]);

  jest.spyOn(global, 'fetch').mockImplementation(async input => {
    const url = new URL(input);

    if (url.hostname.endsWith('wikipedia.org')) {
      return apiResponse({ batchcomplete: true });
    }

    if (
      url.hostname === 'www.wikidata.org' &&
      url.searchParams.get('action') === 'wbsearchentities'
    ) {
      return apiResponse({ search: [] });
    }

    return apiResponse({ entities: {} });
  });
});

afterEach(() => jest.restoreAllMocks());

test('finds an Arabic Wikipedia article', async () => {
  fetch.mockImplementation(async input => {
    const url = new URL(input);

    if (url.hostname === 'ar.wikipedia.org') {
      return apiResponse({
        query: {
          pages: [
            arabicArticle,
            {
              ...arabicArticle,
              title: 'سبسطية (توضيح)',
              pageprops: { disambiguation: '' }
            }
          ]
        }
      });
    }

    return apiResponse({ search: [] });
  });

  const { body } = await request(app)
    .get(endpoint)
    .query({ name: 'سبسطية' })
    .expect(200);

  expect(body.data.articles).toHaveLength(1);
  expect(body.data.articles[0].title).toBe('سبسطية');
  expect(body.wikipediaAvailable).toBe(true);
});

test('finds a Wikidata place with coordinates', async () => {
  fetch.mockImplementation(async input => {
    const url = new URL(input);
    const action = url.searchParams.get('action');

    if (url.hostname === 'en.wikipedia.org') {
      return apiResponse({ batchcomplete: true });
    }

    if (action === 'wbsearchentities') {
      return apiResponse({
        search: [
          {
            id: 'Q123456',
            label: 'Sebastia',
            description: 'village in Palestine'
          }
        ]
      });
    }

    if (action === 'wbgetentities') {
      return apiResponse({
        entities: {
          Q123456: {
            labels: {
              en: { value: 'Sebastia' }
            },
            descriptions: {
              en: { value: 'village in Palestine' }
            },
            aliases: {},
            claims: {
              P17: [{
                mainsnak: {
                  datavalue: {
                    value: { id: 'Q219060' }
                  }
                }
              }],
              P625: [{
                mainsnak: {
                  datavalue: {
                    value: {
                      latitude: 32.276,
                      longitude: 35.197
                    }
                  }
                }
              }]
            }
          }
        }
      });
    }

    return apiResponse({});
  });

  const { body } = await request(app)
    .get(endpoint)
    .query({ name: 'Sebastia' })
    .expect(200);

  expect(body.wikidataAvailable).toBe(true);
  expect(body.data.wikidata).toHaveLength(1);
  expect(body.data.wikidata[0]).toMatchObject({
    id: 'Q123456',
    label: 'Sebastia',
    latitude: 32.276,
    longitude: 35.197
  });
});

test('keeps local results when external sources are unavailable', async () => {
  prisma.village.findMany.mockResolvedValue([
    { id: 'v1', governorate: 'Nablus' }
  ]);

  fetch.mockRejectedValue(new Error('offline'));

  const { body } = await request(app)
    .get(endpoint)
    .query({ name: 'Sebastia' })
    .expect(200);

  expect(body.data.villages[0].id).toBe('v1');
  expect(body.wikipediaAvailable).toBe(false);
  expect(body.wikidataAvailable).toBe(false);
});

test('returns 404 when sources respond but no results exist', async () => {
  await request(app)
    .get(endpoint)
    .query({ name: 'Unknown' })
    .expect(404);
});

test('returns 503 when all external sources are unavailable', async () => {
  fetch.mockRejectedValue(new Error('offline'));

  await request(app)
    .get(endpoint)
    .query({ name: 'Unknown' })
    .expect(503);
});

test('requires a village name before querying external services', async () => {
  await request(app)
    .get(endpoint)
    .expect(400);

  expect(fetch).not.toHaveBeenCalled();
});

test('uses the Wikipedia Wikidata ID without searching Wikidata by name', async () => {
  fetch.mockImplementation(async input => {
    const url = new URL(input);
    const action = url.searchParams.get('action');

    if (url.hostname === 'en.wikipedia.org') {
      return apiResponse({
        query: {
          pages: [{
            title: 'Sebastia',
            extract: 'Sebastia is a village in Nablus, Palestine, in the West Bank.',
            fullurl: 'https://en.wikipedia.org/wiki/Sebastia',
            index: 1,
            pageprops: {
              wikibase_item: 'Q2918480'
            }
          }]
        }
      });
    }

    if (action === 'wbgetentities') {
      expect(url.searchParams.get('ids')).toBe('Q2918480');

      return apiResponse({
        entities: {
          Q2918480: {
            labels: {
              en: { value: 'Sebastia' }
            },
            descriptions: {
              en: { value: 'municipality in Nablus, West Bank, Palestine' }
            },
            aliases: {},
            claims: {
              P17: [{
                mainsnak: {
                  datavalue: {
                    value: { id: 'Q219060' }
                  }
                }
              }],
              P625: [{
                mainsnak: {
                  datavalue: {
                    value: {
                      latitude: 32.266666666667,
                      longitude: 35.183333333333
                    }
                  }
                }
              }]
            }
          }
        }
      });
    }

    return apiResponse({ search: [] });
  });

  const { body } = await request(app)
    .get(endpoint)
    .query({ name: 'Sebastia' })
    .expect(200);

  expect(body.data.articles[0].wikidataId).toBe('Q2918480');
  expect(body.data.wikidata).toHaveLength(1);
  expect(body.data.wikidata[0].id).toBe('Q2918480');

  const actions = fetch.mock.calls.map(([input]) =>
    new URL(input).searchParams.get('action')
  );

  expect(actions).toContain('wbgetentities');
  expect(actions).not.toContain('wbsearchentities');
});
