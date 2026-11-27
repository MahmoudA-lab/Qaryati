process.env.JWT_SECRET = 'test-secret-value-that-has-at-least-32-chars';

const request = require('supertest');
const jwt = require('jsonwebtoken');

const mockVillageFindUnique = jest.fn();
const mockRelationFindMany = jest.fn();
const mockRelationCreate = jest.fn();
const mockRelationFindFirst = jest.fn();
const mockRelationUpdate = jest.fn();
const mockRelationDelete = jest.fn();
const mockAuditCreate = jest.fn();

jest.mock('../src/lib/prisma', () => {
  const prisma = {
    village: {
      findUnique: (...args) => mockVillageFindUnique(...args)
    },
    villageRelation: {
      findMany: (...args) => mockRelationFindMany(...args),
      create: (...args) => mockRelationCreate(...args),
      findFirst: (...args) => mockRelationFindFirst(...args),
      update: (...args) => mockRelationUpdate(...args),
      delete: (...args) => mockRelationDelete(...args)
    },
    auditLog: {
      create: (...args) => mockAuditCreate(...args)
    },
    $transaction: async callback => callback(prisma)
  };

  return prisma;
});

const app = require('../src/app');

const villageA = {
  id: '11111111-1111-4111-8111-111111111111',
  status: 'PUBLISHED'
};

const villageB = {
  id: '22222222-2222-4222-8222-222222222222',
  status: 'PUBLISHED'
};

const villageDraft = {
  id: '44444444-4444-4444-8444-444444444444',
  status: 'DRAFT'
};

const villageArchived = {
  id: '55555555-5555-4555-8555-555555555555',
  status: 'ARCHIVED'
};

const adminToken = jwt.sign(
  { sub: 'admin-id', role: 'ADMIN' },
  process.env.JWT_SECRET
);

const editorToken = jwt.sign(
  { sub: 'editor-id', role: 'EDITOR' },
  process.env.JWT_SECRET
);

const viewerToken = jwt.sign(
  { sub: 'viewer-id', role: 'VIEWER' },
  process.env.JWT_SECRET
);

const auth = token => ({
  Authorization: `Bearer ${token}`
});

beforeEach(() => {
  jest.clearAllMocks();

  mockVillageFindUnique.mockImplementation(({ where }) => {
    const villages = [
      villageA,
      villageB,
      villageDraft,
      villageArchived
    ];

    return villages.find(village => village.id === where.id) || null;
  });

  mockAuditCreate.mockResolvedValue({ id: 'audit-id' });
});

test('creates a valid undirected relationship and writes audit log', async () => {
  const relation = {
    id: 'relation-id',
    villageAId: villageA.id,
    villageBId: villageB.id,
    relationType: 'NEIGHBORING',
    distanceKm: 4,
    description: null,
    villageA,
    villageB
  };

  mockRelationCreate.mockResolvedValue(relation);

  const response = await request(app)
    .post(`/api/v1/villages/${villageA.id}/relations`)
    .set(auth(editorToken))
    .send({
      relatedVillageId: villageB.id,
      relationType: 'NEIGHBORING',
      distanceKm: 4
    });

  expect(response.status).toBe(201);

  expect(mockRelationCreate.mock.calls[0][0].data.villageAId)
    .toBe(villageA.id);

  expect(mockRelationCreate.mock.calls[0][0].data.villageBId)
    .toBe(villageB.id);

  expect(mockAuditCreate).toHaveBeenCalled();
});

test('rejects a self relationship', async () => {
  const response = await request(app)
    .post(`/api/v1/villages/${villageA.id}/relations`)
    .set(auth(editorToken))
    .send({
      relatedVillageId: villageA.id
    });

  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('SELF_RELATION');
  expect(mockRelationCreate).not.toHaveBeenCalled();
});

test('rejects a relationship to a village that does not exist', async () => {
  const response = await request(app)
    .post(`/api/v1/villages/${villageA.id}/relations`)
    .set(auth(editorToken))
    .send({
      relatedVillageId: '33333333-3333-4333-8333-333333333333'
    });

  expect(response.status).toBe(404);
  expect(mockRelationCreate).not.toHaveBeenCalled();
});

test('rejects duplicate relationship including reversed pair', async () => {
  mockRelationCreate.mockRejectedValue(
    Object.assign(new Error('Unique constraint failed'), {
      code: 'P2002'
    })
  );

  const response = await request(app)
    .post(`/api/v1/villages/${villageB.id}/relations`)
    .set(auth(editorToken))
    .send({
      relatedVillageId: villageA.id
    });

  expect(response.status).toBe(409);

  expect(mockRelationCreate.mock.calls[0][0].data.villageAId)
    .toBe(villageA.id);

  expect(mockRelationCreate.mock.calls[0][0].data.villageBId)
    .toBe(villageB.id);
});

test('blocks VIEWER from creating a relationship', async () => {
  const response = await request(app)
    .post(`/api/v1/villages/${villageA.id}/relations`)
    .set(auth(viewerToken))
    .send({
      relatedVillageId: villageB.id
    });

  expect(response.status).toBe(403);
  expect(mockRelationCreate).not.toHaveBeenCalled();
});

test('rejects creation without authentication', async () => {
  const response = await request(app)
    .post(`/api/v1/villages/${villageA.id}/relations`)
    .send({
      relatedVillageId: villageB.id
    });

  expect(response.status).toBe(401);
  expect(mockRelationCreate).not.toHaveBeenCalled();
});

test('lists the relationships for a published village', async () => {
  mockRelationFindMany.mockResolvedValue([
    {
      id: 'relation-id',
      villageAId: villageA.id,
      villageBId: villageB.id,
      relationType: 'NEARBY',
      distanceKm: 2,
      description: null,
      villageA,
      villageB
    }
  ]);

  const response = await request(app)
    .get(`/api/v1/villages/${villageA.id}/relations`);

  expect(response.status).toBe(200);
  expect(response.body.data).toHaveLength(1);
  expect(response.body.data[0].relatedVillage.id).toBe(villageB.id);
});

test('hides draft village relationships from public users', async () => {
  mockRelationFindMany.mockResolvedValue([
    {
      id: 'draft-relation',
      villageAId: villageA.id,
      villageBId: villageDraft.id,
      relationType: 'NEARBY',
      distanceKm: null,
      description: null,
      villageA,
      villageB: villageDraft
    }
  ]);

  const response = await request(app)
    .get(`/api/v1/villages/${villageA.id}/relations`);

  expect(response.status).toBe(200);
  expect(response.body.data).toHaveLength(0);
});

test('hides archived village relationships from public users', async () => {
  mockRelationFindMany.mockResolvedValue([
    {
      id: 'archived-relation',
      villageAId: villageA.id,
      villageBId: villageArchived.id,
      relationType: 'NEARBY',
      distanceKm: null,
      description: null,
      villageA,
      villageB: villageArchived
    }
  ]);

  const response = await request(app)
    .get(`/api/v1/villages/${villageA.id}/relations`);

  expect(response.status).toBe(200);
  expect(response.body.data).toHaveLength(0);
});

test('allows ADMIN to see relationships involving draft villages', async () => {
  mockRelationFindMany.mockResolvedValue([
    {
      id: 'draft-relation',
      villageAId: villageA.id,
      villageBId: villageDraft.id,
      relationType: 'NEARBY',
      distanceKm: null,
      description: null,
      villageA,
      villageB: villageDraft
    }
  ]);

  const response = await request(app)
    .get(`/api/v1/villages/${villageA.id}/relations`)
    .set(auth(adminToken));

  expect(response.status).toBe(200);
  expect(response.body.data).toHaveLength(1);
  expect(response.body.data[0].relatedVillage.id).toBe(villageDraft.id);
});

test('rejects listing relationships for an unpublished village by public user', async () => {
  const response = await request(app)
    .get(`/api/v1/villages/${villageDraft.id}/relations`);

  expect(response.status).toBe(404);
  expect(mockRelationFindMany).not.toHaveBeenCalled();
});

test('allows EDITOR to update a relationship and audits the update', async () => {
  const old = {
    id: 'relation-id',
    villageAId: villageA.id,
    villageBId: villageB.id,
    relationType: 'NEARBY'
  };

  const updated = {
    ...old,
    relationType: 'NEIGHBORING',
    villageA,
    villageB
  };

  mockRelationFindFirst.mockResolvedValue(old);
  mockRelationUpdate.mockResolvedValue(updated);

  const response = await request(app)
    .patch(`/api/v1/villages/${villageA.id}/relations/relation-id`)
    .set(auth(editorToken))
    .send({
      relationType: 'NEIGHBORING'
    });

  expect(response.status).toBe(200);
  expect(response.body.data.relationType).toBe('NEIGHBORING');
  expect(mockAuditCreate).toHaveBeenCalled();
});

test('rejects PATCH without authentication', async () => {
  const response = await request(app)
    .patch(`/api/v1/villages/${villageA.id}/relations/relation-id`)
    .send({
      relationType: 'NEIGHBORING'
    });

  expect(response.status).toBe(401);
  expect(mockRelationFindFirst).not.toHaveBeenCalled();
});

test('rejects updating a relationship that does not belong to the village', async () => {
  mockRelationFindFirst.mockResolvedValue(null);

  const response = await request(app)
    .patch(`/api/v1/villages/${villageA.id}/relations/relation-id`)
    .set(auth(editorToken))
    .send({
      relationType: 'NEIGHBORING'
    });

  expect(response.status).toBe(404);
  expect(mockRelationUpdate).not.toHaveBeenCalled();
});

test('rejects PATCH with invalid relation type', async () => {
  const response = await request(app)
    .patch(`/api/v1/villages/${villageA.id}/relations/relation-id`)
    .set(auth(editorToken))
    .send({
      relationType: 'INVALID_TYPE'
    });

  expect(response.status).toBe(400);
  expect(mockRelationUpdate).not.toHaveBeenCalled();
});

test('rejects PATCH with negative distance', async () => {
  const response = await request(app)
    .patch(`/api/v1/villages/${villageA.id}/relations/relation-id`)
    .set(auth(editorToken))
    .send({
      distanceKm: -5
    });

  expect(response.status).toBe(400);
  expect(mockRelationUpdate).not.toHaveBeenCalled();
});

test('rejects PATCH with empty body', async () => {
  const response = await request(app)
    .patch(`/api/v1/villages/${villageA.id}/relations/relation-id`)
    .set(auth(editorToken))
    .send({});

  expect(response.status).toBe(400);
  expect(mockRelationUpdate).not.toHaveBeenCalled();
});

test('rejects DELETE without authentication', async () => {
  const response = await request(app)
    .delete(`/api/v1/villages/${villageA.id}/relations/relation-id`);

  expect(response.status).toBe(401);
  expect(mockRelationDelete).not.toHaveBeenCalled();
});

test('blocks EDITOR from deleting a relationship', async () => {
  const response = await request(app)
    .delete(`/api/v1/villages/${villageA.id}/relations/relation-id`)
    .set(auth(editorToken));

  expect(response.status).toBe(403);
  expect(mockRelationDelete).not.toHaveBeenCalled();
});

test('blocks VIEWER from deleting a relationship', async () => {
  const response = await request(app)
    .delete(`/api/v1/villages/${villageA.id}/relations/relation-id`)
    .set(auth(viewerToken));

  expect(response.status).toBe(403);
  expect(mockRelationDelete).not.toHaveBeenCalled();
});

test('rejects deleting a relationship that does not belong to the village', async () => {
  mockRelationFindFirst.mockResolvedValue(null);

  const response = await request(app)
    .delete(`/api/v1/villages/${villageA.id}/relations/relation-id`)
    .set(auth(adminToken));

  expect(response.status).toBe(404);
  expect(mockRelationDelete).not.toHaveBeenCalled();
});

test('allows ADMIN to delete and audits the deletion', async () => {
  mockRelationFindFirst.mockResolvedValue({
    id: 'relation-id',
    villageAId: villageA.id,
    villageBId: villageB.id
  });

  mockRelationDelete.mockResolvedValue({
    id: 'relation-id'
  });

  const response = await request(app)
    .delete(`/api/v1/villages/${villageA.id}/relations/relation-id`)
    .set(auth(adminToken));

  expect(response.status).toBe(204);
  expect(mockRelationDelete).toHaveBeenCalled();
  expect(mockAuditCreate).toHaveBeenCalled();
});
