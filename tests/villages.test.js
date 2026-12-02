
const request = require('supertest');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../src/lib/prisma');
const app = require('../src/app');

const password = 'TestPassword123!';
const prefix = `villages-test-${Date.now()}`;

let admin;
let editor;
let verifier;
let viewer;
let publishedVillage;
let draftVillage;

async function createUser(role) {
  return prisma.user.create({
    data: {
      email: `${prefix}-${role.toLowerCase()}@test.local`,
      passwordHash: await bcrypt.hash(password, 4),
      role
    }
  });
}

function tokenFor(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: '2h', algorithm: 'HS256' }
  );
}

function villageData(suffix) {
  return {
    slug: `${prefix}-${suffix}`,
    currentNameAr: 'قرية اختبار',
    currentNameEn: 'Test Village',
    governorate: 'Nablus'
  };
}

async function createVillage(suffix, status) {
  return prisma.village.create({
    data: {
      ...villageData(suffix),
      status
    }
  });
}

describe('Villages API', () => {
  beforeAll(async () => {
    admin = await createUser('ADMIN');
    editor = await createUser('EDITOR');
    verifier = await createUser('VERIFIER');
    viewer = await createUser('VIEWER');

    publishedVillage = await createVillage('published', 'PUBLISHED');
    draftVillage = await createVillage('draft', 'DRAFT');
  });

  afterAll(async () => {
    const testUsers = await prisma.user.findMany({
      where: {
        email: {
          startsWith: prefix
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

    await prisma.village.deleteMany({
      where: {
        slug: {
          startsWith: prefix
        }
      }
    });

    await prisma.user.deleteMany({
      where: {
        email: {
          startsWith: prefix
        }
      }
    });

    await prisma.$disconnect();
  });

  describe('GET /api/v1/villages', () => {
    test('allows public users to see published villages', async () => {
      const response = await request(app)
        .get('/api/v1/villages');

      expect(response.status).toBe(200);

      expect(response.body.data.some(
        village => village.id === publishedVillage.id
      )).toBe(true);
    });

    test('hides draft villages from public users', async () => {
      const response = await request(app)
        .get('/api/v1/villages');

      expect(response.status).toBe(200);

      expect(response.body.data.some(
        village => village.id === draftVillage.id
      )).toBe(false);
    });

    test('allows ADMIN to filter draft villages', async () => {
      const response = await request(app)
        .get('/api/v1/villages?status=DRAFT')
        .set('Authorization', `Bearer ${tokenFor(admin)}`);

      expect(response.status).toBe(200);

      expect(response.body.data.some(
        village => village.id === draftVillage.id
      )).toBe(true);
    });

    test('rejects invalid pagination values', async () => {
      const response = await request(app)
        .get('/api/v1/villages?page=0');

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    test('rejects invalid status values', async () => {
      const response = await request(app)
        .get('/api/v1/villages?status=INVALID');

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /api/v1/villages/stats/population', () => {
    test('returns latest population totals grouped by governorate', async () => {
      const first = await createVillage('stats-first', 'PUBLISHED');
      const second = await createVillage('stats-second', 'VERIFIED');
      const draft = await createVillage('stats-draft', 'DRAFT');

      await prisma.populationRecord.createMany({
        data: [
          {
            villageId: first.id,
            year: 2020,
            population: 1000,
            source: 'Test source'
          },
          {
            villageId: first.id,
            year: 2025,
            population: 1500,
            source: 'Test source'
          },
          {
            villageId: second.id,
            year: 2025,
            population: 2000,
            source: 'Test source'
          },
          {
            villageId: draft.id,
            year: 2025,
            population: 5000,
            source: 'Test source'
          }
        ]
      });

      const response = await request(app)
        .get('/api/v1/villages/stats/population');

      expect(response.status).toBe(200);

      const nablus = response.body.data.find(
        item => item.governorate === 'Nablus'
      );

      const expectedTotal = await prisma.$queryRaw`
        SELECT SUM(latest.population)::bigint AS total
        FROM "Village" v
        JOIN LATERAL (
          SELECT population
          FROM "PopulationRecord"
          WHERE "villageId" = v.id
          ORDER BY year DESC, "createdAt" DESC, id ASC
          LIMIT 1
        ) latest ON TRUE
        WHERE v.status IN ('PUBLISHED', 'VERIFIED')
          AND v.id IN (${first.id}, ${second.id})
      `;

      expect(nablus).toBeDefined();

      expect(nablus.total_population).toBe(
        Number(expectedTotal[0].total)
      );

      expect(nablus.total_population).toBe(3500);
      expect(nablus.total_population).not.toBe(8500);
    });

    // NEW TEST: Different population sources for the same year
    test('selects the newest record when sources share the same year', async () => {
      const beforeResponse = await request(app)
        .get('/api/v1/villages/stats/population');

      expect(beforeResponse.status).toBe(200);

      const beforeTotal = beforeResponse.body.data.find(
        item => item.governorate === 'Nablus'
      )?.total_population ?? 0;

      const village = await createVillage('stats-conflict', 'PUBLISHED');

      await prisma.populationRecord.createMany({
        data: [
          {
            villageId: village.id,
            year: 2024,
            population: 900,
            source: 'Older year',
            createdAt: new Date('2026-11-25T10:00:00Z')
          },
          {
            villageId: village.id,
            year: 2025,
            population: 1200,
            source: 'Source A',
            createdAt: new Date('2026-11-20T10:00:00Z')
          },
          {
            villageId: village.id,
            year: 2025,
            population: 1500,
            source: 'Source B',
            createdAt: new Date('2026-11-22T10:00:00Z')
          }
        ]
      });

      const response = await request(app)
        .get('/api/v1/villages/stats/population');

      expect(response.status).toBe(200);

      const afterTotal = response.body.data.find(
        item => item.governorate === 'Nablus'
      )?.total_population;

      expect(afterTotal - beforeTotal).toBe(1500);

      const records = await prisma.populationRecord.count({
        where: { villageId: village.id }
      });

      expect(records).toBe(3);
    });

    test('returns an array in the response', async () => {
      const response = await request(app)
        .get('/api/v1/villages/stats/population');

      expect(response.status).toBe(200);
      expect(Array.isArray(response.body.data)).toBe(true);
    });
  });

  describe('GET /api/v1/villages/:id', () => {
    test('allows public users to view published villages', async () => {
      const response = await request(app)
        .get(`/api/v1/villages/${publishedVillage.id}`);

      expect(response.status).toBe(200);
      expect(response.body.data.id).toBe(publishedVillage.id);
    });

    test('hides draft villages from public users', async () => {
      const response = await request(app)
        .get(`/api/v1/villages/${draftVillage.id}`);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    });

    test('allows ADMIN to view draft villages', async () => {
      const response = await request(app)
        .get(`/api/v1/villages/${draftVillage.id}`)
        .set('Authorization', `Bearer ${tokenFor(admin)}`);

      expect(response.status).toBe(200);
      expect(response.body.data.id).toBe(draftVillage.id);
    });

    test('rejects invalid tokens even on public routes', async () => {
      const response = await request(app)
        .get('/api/v1/villages')
        .set('Authorization', 'Bearer invalid-token');

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('INVALID_TOKEN');
    });
  });

  describe('POST /api/v1/villages', () => {
    test('allows ADMIN to create a village', async () => {
      const data = villageData('admin-created');

      const response = await request(app)
        .post('/api/v1/villages')
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .send(data);

      expect(response.status).toBe(201);
      expect(response.body.data.slug).toBe(data.slug);

      const audit = await prisma.auditLog.findFirst({
        where: {
          entityId: response.body.data.id,
          action: 'CREATE'
        }
      });

      expect(audit).not.toBeNull();
    });

    test('allows EDITOR to create a village', async () => {
      const data = villageData('editor-created');

      const response = await request(app)
        .post('/api/v1/villages')
        .set('Authorization', `Bearer ${tokenFor(editor)}`)
        .send(data);

      expect(response.status).toBe(201);
      expect(response.body.data.slug).toBe(data.slug);
    });

    test('prevents VIEWER from creating villages', async () => {
      const response = await request(app)
        .post('/api/v1/villages')
        .set('Authorization', `Bearer ${tokenFor(viewer)}`)
        .send(villageData('viewer-forbidden'));

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    });

    test('rejects invalid village data', async () => {
      const response = await request(app)
        .post('/api/v1/villages')
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .send({
          ...villageData('invalid'),
          latitude: 150
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('PATCH /api/v1/villages/:id', () => {
    test('allows EDITOR to update a village', async () => {
      const response = await request(app)
        .patch(`/api/v1/villages/${publishedVillage.id}`)
        .set('Authorization', `Bearer ${tokenFor(editor)}`)
        .send({
          currentNameEn: 'Updated Village'
        });

      expect(response.status).toBe(200);
      expect(response.body.data.currentNameEn).toBe('Updated Village');
      expect(response.body.data.status).toBe('DRAFT');
    });

    test('rejects an empty update body', async () => {
      const response = await request(app)
        .patch(`/api/v1/villages/${draftVillage.id}`)
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    test('returns 404 for a nonexistent village', async () => {
      const response = await request(app)
        .patch('/api/v1/villages/nonexistent-id')
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .send({
          currentNameEn: 'Updated'
        });

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('PATCH /api/v1/villages/:id/status', () => {
    test('allows VERIFIER to change village status', async () => {
      const response = await request(app)
        .patch(`/api/v1/villages/${draftVillage.id}/status`)
        .set('Authorization', `Bearer ${tokenFor(verifier)}`)
        .send({
          status: 'VERIFIED'
        });

      expect(response.status).toBe(200);
      expect(response.body.data.status).toBe('VERIFIED');
    });

    test('prevents EDITOR from changing village status', async () => {
      const response = await request(app)
        .patch(`/api/v1/villages/${draftVillage.id}/status`)
        .set('Authorization', `Bearer ${tokenFor(editor)}`)
        .send({
          status: 'PUBLISHED'
        });

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    });

    test('rejects invalid status values', async () => {
      const response = await request(app)
        .patch(`/api/v1/villages/${draftVillage.id}/status`)
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .send({
          status: 'INVALID'
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    test('returns 404 when changing status of a nonexistent village', async () => {
      const response = await request(app)
        .patch('/api/v1/villages/nonexistent-id/status')
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .send({
          status: 'PUBLISHED'
        });

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    });
  });
});
