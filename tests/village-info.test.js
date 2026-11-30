const request = require('supertest');
const prisma = require('../src/lib/prisma');
const app = require('../src/app');

jest.mock('../src/lib/prisma', () => ({ village: { findMany: jest.fn() } }));

const endpoint = '/api/v1/village-info';
const article = {
  title: 'سبسطية', extract: 'سبسطية بلدة فلسطينية تقع في محافظة نابلس.',
  fullurl: 'https://ar.wikipedia.org/wiki/سبسطية', index: 1
};
function wikipedia(pages) {
  return { ok: true, json: async () => ({ query: { pages } }) };
}
beforeEach(() => {
  prisma.village.findMany.mockResolvedValue([]);
  jest.spyOn(global, 'fetch').mockResolvedValue(wikipedia([article]));
});
afterEach(() => jest.restoreAllMocks());

test('finds an Arabic article even when the local village is missing', async () => {
  fetch.mockResolvedValue(wikipedia([
    article, { ...article, title: 'سبسطية (توضيح)', pageprops: { disambiguation: '' } },
    { ...article, title: 'سيواس' }
  ]));
  const { body } = await request(app).get(endpoint).query({ name: 'سبسطية' }).expect(200);
  expect(fetch.mock.calls[0][0].hostname).toBe('ar.wikipedia.org');
  expect(body.data.articles).toHaveLength(1);
  expect(body.data.articles[0]).toMatchObject({ title: article.title, url: article.fullurl });
});

test('keeps public local results available when Wikipedia is offline', async () => {
  prisma.village.findMany.mockResolvedValue([{ id: 'v1', governorate: 'Nablus' }]);
  fetch.mockRejectedValue(new Error('offline'));
  const { body } = await request(app).get(endpoint).query({ name: 'Sebastia' }).expect(200);
  expect(fetch.mock.calls[0][0].hostname).toBe('en.wikipedia.org');
  expect(prisma.village.findMany.mock.calls[0][0].where.status.in).toEqual(['PUBLISHED', 'VERIFIED']);
  expect(body.wikipediaAvailable).toBe(false);
  expect(body.data.villages[0].id).toBe('v1');
});

test('distinguishes an empty search from an unavailable source', async () => {
  fetch.mockResolvedValue({ ok: true, json: async () => ({ batchcomplete: true }) });
  await request(app).get(endpoint).query({ name: 'Unknown' }).expect(404);
  fetch.mockResolvedValue({ ok: false });
  await request(app).get(endpoint).query({ name: 'Unknown' }).expect(503);
});

test('requires a village name before querying external services', async () => {
  await request(app).get(endpoint).expect(400);
  expect(fetch).not.toHaveBeenCalled();
});
