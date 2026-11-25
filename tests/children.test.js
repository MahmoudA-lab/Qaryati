const request = require('supertest');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../src/lib/prisma');
const app = require('../src/app');

const prefix = `children-test-${Date.now()}`;
const password = 'TestPassword123!';

let admin;
let editor;
let viewer;
let village;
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

const resources = [
  {
    name: 'names',
    create: {
      name: 'Old Village Name',
      type: 'FORMER',
      language: 'English',
      source: 'Test source'
    },
    update: {
      name: 'Updated Village Name'
    }
  },
  {
    name: 'populations',
    create: {
      year: 2025,
      population: 1500,
      source: 'Test census',
      notes: 'Initial record'
    },
    update: {
      notes: 'Updated record'
    }
  },
  {
    name: 'events',
    create: {
      title: 'Historical Test Event',
      year: 1900,
      description: 'A historical event used for API testing',
      source: 'Test source'
    },
    update: {
      title: 'Updated Historical Event'
    }
  },
  {
    name: 'landmarks',
    create: {
      name: 'Test Landmark',
      category: 'Historical',
      description: 'Test landmark description',
      latitude: 32.2,
      longitude: 35.2
    },
    update: {
      name: 'Updated Landmark'
    }
  },
  {
    name: 'economy',
    create: {
      name: 'Olive Farming',
      category: 'Agriculture',
      description: 'Test economic activity'
    },
    update: {
      name: 'Updated Olive Farming'
    }
  },
  {
    name: 'facilities',
    create: {
      name: 'Test School',
      category: 'Education',
      address: 'Test address'
    },
    update: {
      name: 'Updated Test School'
    }
  }
];

describe('Village Children API', () => {
  beforeAll(async () => {
    admin = await createUser('ADMIN');
    editor = await createUser('EDITOR');
    viewer = await createUser('VIEWER');

    village = await prisma.village.create({
      data: {
        slug: `${prefix}-published`,
        currentNameAr: 'قرية اختبار',
        currentNameEn: 'Test Village',
        governorate: 'Nablus',
        status: 'PUBLISHED'
      }
    });

    draftVillage = await prisma.village.create({
      data: {
        slug: `${prefix}-draft`,
        currentNameAr: 'قرية مسودة',
        currentNameEn: 'Draft Village',
        governorate: 'Nablus',
        status: 'DRAFT'
      }
    });
  });

  beforeEach(async () => {
    if (village) {
      await prisma.village.update({
        where: {
          id: village.id
        },
        data: {
          status: 'PUBLISHED'
        }
      });
    }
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

  describe('GET child resources', () => {
    test('allows public users to read resources of published villages', async () => {
      const response = await request(app)
        .get(`/api/v1/villages/${village.id}/names`);

      expect(response.status).toBe(200);
      expect(response.body.data).toBeInstanceOf(Array);
    });

    test('hides resources of draft villages', async () => {
      const response = await request(app)
        .get(`/api/v1/villages/${draftVillage.id}/names`);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    });

    test('returns 404 for a nonexistent village', async () => {
      const response = await request(app)
        .get('/api/v1/villages/nonexistent-id/names');

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    });

    test('returns 404 for an unknown resource', async () => {
      const response = await request(app)
        .get(`/api/v1/villages/${village.id}/unknown`);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('Create, update and delete resources', () => {
    test.each(resources)(
      '$name: ADMIN can create, update and delete records',
      async resource => {
        const baseUrl =
          `/api/v1/villages/${village.id}/${resource.name}`;

        const created = await request(app)
          .post(baseUrl)
          .set('Authorization', `Bearer ${tokenFor(admin)}`)
          .send(resource.create);

        expect(created.status).toBe(201);
        expect(created.body.data.id).toBeDefined();

        const recordId = created.body.data.id;

        const afterCreate = await prisma.village.findUnique({
          where: {
            id: village.id
          }
        });

        expect(afterCreate.status).toBe('DRAFT');

        await prisma.village.update({
          where: {
            id: village.id
          },
          data: {
            status: 'PUBLISHED'
          }
        });

        const updated = await request(app)
          .patch(`${baseUrl}/${recordId}`)
          .set('Authorization', `Bearer ${tokenFor(admin)}`)
          .send(resource.update);

        expect(updated.status).toBe(200);

        const afterUpdate = await prisma.village.findUnique({
          where: {
            id: village.id
          }
        });

        expect(afterUpdate.status).toBe('DRAFT');

        await prisma.village.update({
          where: {
            id: village.id
          },
          data: {
            status: 'PUBLISHED'
          }
        });

        const deleted = await request(app)
          .delete(`${baseUrl}/${recordId}`)
          .set('Authorization', `Bearer ${tokenFor(admin)}`);

        expect(deleted.status).toBe(204);

        const afterDelete = await prisma.village.findUnique({
          where: {
            id: village.id
          }
        });

        expect(afterDelete.status).toBe('DRAFT');

        const logs = await prisma.auditLog.findMany({
          where: {
            entityId: recordId,
            userId: admin.id
          }
        });

        expect(logs.map(log => log.action).sort()).toEqual([
          'CREATE',
          'DELETE',
          'UPDATE'
        ]);
      }
    );
  });

  describe('Resource ownership and not found', () => {
    test('returns 404 when updating a nonexistent child record', async () => {
      const response = await request(app)
        .patch(`/api/v1/villages/${village.id}/names/nonexistent-id`)
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .send({
          name: 'Updated Name'
        });

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    });

    test('returns 404 when deleting a nonexistent child record', async () => {
      const response = await request(app)
        .delete(`/api/v1/villages/${village.id}/names/nonexistent-id`)
        .set('Authorization', `Bearer ${tokenFor(admin)}`);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    });

    test('prevents updating a child record belonging to another village', async () => {
      const item = await prisma.villageName.create({
        data: {
          villageId: draftVillage.id,
          name: 'Another Village Name',
          type: 'FORMER'
        }
      });

      const response = await request(app)
        .patch(`/api/v1/villages/${village.id}/names/${item.id}`)
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .send({
          name: 'Unauthorized Update'
        });

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');

      const unchanged = await prisma.villageName.findUnique({
        where: {
          id: item.id
        }
      });

      expect(unchanged.name).toBe('Another Village Name');
    });

    test('prevents deleting a child record belonging to another village', async () => {
      const item = await prisma.villageName.create({
        data: {
          villageId: draftVillage.id,
          name: 'Protected Village Name',
          type: 'FORMER'
        }
      });

      const response = await request(app)
        .delete(`/api/v1/villages/${village.id}/names/${item.id}`)
        .set('Authorization', `Bearer ${tokenFor(admin)}`);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');

      const stillExists = await prisma.villageName.findUnique({
        where: {
          id: item.id
        }
      });

      expect(stillExists).not.toBeNull();
    });
  });

  describe('Permissions', () => {
    test('allows EDITOR to create a child resource', async () => {
      const response = await request(app)
        .post(`/api/v1/villages/${village.id}/names`)
        .set('Authorization', `Bearer ${tokenFor(editor)}`)
        .send({
          name: 'Editor Test Name',
          type: 'ALTERNATIVE'
        });

      expect(response.status).toBe(201);
    });

    test('prevents VIEWER from creating a child resource', async () => {
      const response = await request(app)
        .post(`/api/v1/villages/${village.id}/names`)
        .set('Authorization', `Bearer ${tokenFor(viewer)}`)
        .send({
          name: 'Viewer Test Name',
          type: 'ALTERNATIVE'
        });

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    });

    test('prevents EDITOR from deleting a child resource', async () => {
      const item = await prisma.villageName.create({
        data: {
          villageId: village.id,
          name: 'Delete Permission Test',
          type: 'FORMER'
        }
      });

      const response = await request(app)
        .delete(`/api/v1/villages/${village.id}/names/${item.id}`)
        .set('Authorization', `Bearer ${tokenFor(editor)}`);

      expect(response.status).toBe(403);

      const stillExists = await prisma.villageName.findUnique({
        where: {
          id: item.id
        }
      });

      expect(stillExists).not.toBeNull();
    });

    test('requires authentication to create a child resource', async () => {
      const response = await request(app)
        .post(`/api/v1/villages/${village.id}/names`)
        .send({
          name: 'Unauthenticated Test',
          type: 'FORMER'
        });

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    });
  });

  describe('Validation', () => {
    test('rejects an invalid population year', async () => {
      const response = await request(app)
        .post(`/api/v1/villages/${village.id}/populations`)
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .send({
          year: 1700,
          population: 1000,
          source: 'Test source'
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    test('rejects a negative population', async () => {
      const response = await request(app)
        .post(`/api/v1/villages/${village.id}/populations`)
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .send({
          year: 2024,
          population: -10,
          source: 'Test source'
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    test('rejects an invalid landmark latitude', async () => {
      const response = await request(app)
        .post(`/api/v1/villages/${village.id}/landmarks`)
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .send({
          name: 'Invalid Landmark',
          category: 'Historical',
          latitude: 120
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    test('rejects unexpected fields', async () => {
      const response = await request(app)
        .post(`/api/v1/villages/${village.id}/names`)
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .send({
          name: 'Test Name',
          type: 'FORMER',
          unexpected: true
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    test('rejects an empty update body', async () => {
      const item = await prisma.villageName.create({
        data: {
          villageId: village.id,
          name: 'Empty Update Test',
          type: 'FORMER'
        }
      });

      const response = await request(app)
        .patch(`/api/v1/villages/${village.id}/names/${item.id}`)
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });
  });
});
