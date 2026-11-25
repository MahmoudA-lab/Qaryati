const request = require('supertest');
const jwt = require('jsonwebtoken');
const prisma = require('../src/lib/prisma');
const app = require('../src/app');

const emailPrefix = `geocode-test-${Date.now()}`;

let admin;
let editor;
let verifier;
let viewer;

function tokenFor(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: '2h', algorithm: 'HS256' }
  );
}

async function createUser(email, role) {
  return prisma.user.create({
    data: {
      email,
      passwordHash: 'test-password-hash',
      role
    }
  });
}

function mockSuccessfulGeocode() {
  jest.spyOn(global, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => [{
      display_name: 'Nablus, West Bank',
      lat: '32.2211',
      lon: '35.2544'
    }]
  });
}

describe('Geocoding API', () => {
  beforeAll(async () => {
    admin = await createUser(`${emailPrefix}-admin@test.local`, 'ADMIN');
    editor = await createUser(`${emailPrefix}-editor@test.local`, 'EDITOR');
    verifier = await createUser(`${emailPrefix}-verifier@test.local`, 'VERIFIER');
    viewer = await createUser(`${emailPrefix}-viewer@test.local`, 'VIEWER');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    const testUsers = await prisma.user.findMany({
      where: {
        email: {
          startsWith: emailPrefix
        }
      },
      select: {
        id: true
      }
    });

    await prisma.auditLog.deleteMany({
      where: {
        userId: {
          in: testUsers.map(user => user.id)
        }
      }
    });

    await prisma.user.deleteMany({
      where: {
        email: {
          startsWith: emailPrefix
        }
      }
    });

    await prisma.$disconnect();
  });

  test('rejects requests without authentication', async () => {
    const response = await request(app)
      .get('/api/v1/geocode')
      .query({
        q: 'Nablus'
      });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  test('rejects VIEWER role', async () => {
    const response = await request(app)
      .get('/api/v1/geocode')
      .set('Authorization', `Bearer ${tokenFor(viewer)}`)
      .query({
        q: 'Nablus'
      });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  test.each([
    ['ADMIN', () => admin],
    ['EDITOR', () => editor],
    ['VERIFIER', () => verifier]
  ])('allows %s role', async (role, getUser) => {
    mockSuccessfulGeocode();

    const response = await request(app)
      .get('/api/v1/geocode')
      .set('Authorization', `Bearer ${tokenFor(getUser())}`)
      .query({
        q: `${emailPrefix}-${role}`
      });

    expect(response.status).toBe(200);
    expect(response.body.data.latitude).toBe(32.2211);
    expect(response.body.data.longitude).toBe(35.2544);
  });

  test('rejects a query shorter than 3 characters', async () => {
    const response = await request(app)
      .get('/api/v1/geocode')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .query({
        q: 'AB'
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('rejects a query longer than 150 characters', async () => {
    const response = await request(app)
      .get('/api/v1/geocode')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .query({
        q: 'A'.repeat(151)
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('rejects unexpected query parameters', async () => {
    const response = await request(app)
      .get('/api/v1/geocode')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .query({
        q: 'Nablus',
        extra: 'not-allowed'
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('returns null when the location is not found', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => []
    });

    const response = await request(app)
      .get('/api/v1/geocode')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .query({
        q: `${emailPrefix}-missing`
      });

    expect(response.status).toBe(200);
    expect(response.body.data).toBeNull();
  });

  test('uses cache for repeated queries', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => [{
        display_name: 'Cached location',
        lat: '31.9',
        lon: '35.2'
      }]
    });

    const query = `${emailPrefix}-cache`;

    const first = await request(app)
      .get('/api/v1/geocode')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .query({
        q: query
      });

    const second = await request(app)
      .get('/api/v1/geocode')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .query({
        q: query
      });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body.data.displayName).toBe('Cached location');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('returns 503 when the provider is unavailable', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: false
    });

    const response = await request(app)
      .get('/api/v1/geocode')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .query({
        q: `${emailPrefix}-unavailable`
      });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('GEOCODER_UNAVAILABLE');
  });

  test('returns 504 when the provider times out', async () => {
    const timeoutError = new Error('Request timed out');
    timeoutError.name = 'AbortError';

    jest.spyOn(global, 'fetch').mockRejectedValue(timeoutError);

    const response = await request(app)
      .get('/api/v1/geocode')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .query({
        q: `${emailPrefix}-timeout`
      });

    expect(response.status).toBe(504);
    expect(response.body.error.code).toBe('GEOCODER_TIMEOUT');
  });

  test('returns 503 when fetch fails unexpectedly', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(
      new Error('Network failure')
    );

    const response = await request(app)
      .get('/api/v1/geocode')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .query({
        q: `${emailPrefix}-network-error`
      });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('GEOCODER_UNAVAILABLE');
  });
});
