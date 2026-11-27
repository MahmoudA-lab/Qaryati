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
    village: { findUnique: (...args) => mockVillageFindUnique(...args) },
    villageRelation: {
      findMany: (...args) => mockRelationFindMany(...args),
      create: (...args) => mockRelationCreate(...args),
      findFirst: (...args) => mockRelationFindFirst(...args),
      update: (...args) => mockRelationUpdate(...args),
      delete: (...args) => mockRelationDelete(...args)
    },
    auditLog: { create: (...args) => mockAuditCreate(...args) },
    $transaction: async callback => callback(prisma)
  };
  return prisma;
});

const app = require('../src/app');
const villageA = { id: '11111111-1111-4111-8111-111111111111', status: 'PUBLISHED' };
const villageB = { id: '22222222-2222-4222-8222-222222222222', status: 'PUBLISHED' };
const adminToken = jwt.sign({ sub: 'admin-id', role: 'ADMIN' }, process.env.JWT_SECRET);
const editorToken = jwt.sign({ sub: 'editor-id', role: 'EDITOR' }, process.env.JWT_SECRET);
const viewerToken = jwt.sign({ sub: 'viewer-id', role: 'VIEWER' }, process.env.JWT_SECRET);
const auth = token => ({ Authorization: `Bearer ${token}` });

beforeEach(() => {
  jest.clearAllMocks();
  mockVillageFindUnique.mockImplementation(({ where }) => where.id === villageA.id ? villageA : where.id === villageB.id ? villageB : null);
  mockAuditCreate.mockResolvedValue({ id: 'audit-id' });
});

test('creates a valid undirected relationship and writes audit log', async () => {
  const relation = { id: 'relation-id', villageAId: villageA.id, villageBId: villageB.id, relationType: 'NEIGHBORING', distanceKm: 4, description: null, villageA, villageB };
  mockRelationCreate.mockResolvedValue(relation);
  const response = await request(app).post(`/api/v1/villages/${villageA.id}/relations`).set(auth(editorToken)).send({ relatedVillageId: villageB.id, relationType: 'NEIGHBORING', distanceKm: 4 });
  expect(response.status).toBe(201);
  expect(mockRelationCreate.mock.calls[0][0].data.villageAId).toBe(villageA.id);
  expect(mockRelationCreate.mock.calls[0][0].data.villageBId).toBe(villageB.id);
  expect(mockAuditCreate).toHaveBeenCalled();
});

test('rejects a self relationship', async () => {
  const response = await request(app).post(`/api/v1/villages/${villageA.id}/relations`).set(auth(editorToken)).send({ relatedVillageId: villageA.id });
  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('SELF_RELATION');
  expect(mockRelationCreate).not.toHaveBeenCalled();
});

test('rejects a relationship to a village that does not exist', async () => {
  const response = await request(app).post(`/api/v1/villages/${villageA.id}/relations`).set(auth(editorToken)).send({ relatedVillageId: '33333333-3333-4333-8333-333333333333' });
  expect(response.status).toBe(404);
  expect(mockRelationCreate).not.toHaveBeenCalled();
});

test('rejects duplicate relationship (including reversed pair) through database unique constraint', async () => {
  mockRelationCreate.mockRejectedValue(Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }));
  const response = await request(app).post(`/api/v1/villages/${villageB.id}/relations`).set(auth(editorToken)).send({ relatedVillageId: villageA.id });
  expect(response.status).toBe(409);
  expect(mockRelationCreate.mock.calls[0][0].data.villageAId).toBe(villageA.id);
  expect(mockRelationCreate.mock.calls[0][0].data.villageBId).toBe(villageB.id);
});

test('blocks VIEWER from creating a relationship', async () => {
  const response = await request(app).post(`/api/v1/villages/${villageA.id}/relations`).set(auth(viewerToken)).send({ relatedVillageId: villageB.id });
  expect(response.status).toBe(403);
  expect(mockRelationCreate).not.toHaveBeenCalled();
});

test('lists the relationships for a published village', async () => {
  mockRelationFindMany.mockResolvedValue([{ id: 'relation-id', villageAId: villageA.id, villageBId: villageB.id, relationType: 'NEARBY', distanceKm: 2, description: null, villageA, villageB }]);
  const response = await request(app).get(`/api/v1/villages/${villageA.id}/relations`);
  expect(response.status).toBe(200);
  expect(response.body.data).toHaveLength(1);
  expect(response.body.data[0].relatedVillage.id).toBe(villageB.id);
});

test('allows EDITOR to update a relationship and audits the update', async () => {
  const old = { id: 'relation-id', villageAId: villageA.id, villageBId: villageB.id, relationType: 'NEARBY' };
  const updated = { ...old, relationType: 'NEIGHBORING', villageA, villageB };
  mockRelationFindFirst.mockResolvedValue(old);
  mockRelationUpdate.mockResolvedValue(updated);
  const response = await request(app).patch(`/api/v1/villages/${villageA.id}/relations/relation-id`).set(auth(editorToken)).send({ relationType: 'NEIGHBORING' });
  expect(response.status).toBe(200);
  expect(response.body.data.relationType).toBe('NEIGHBORING');
  expect(mockAuditCreate).toHaveBeenCalled();
});

test('allows ADMIN to delete and audits the deletion', async () => {
  mockRelationFindFirst.mockResolvedValue({ id: 'relation-id', villageAId: villageA.id, villageBId: villageB.id });
  mockRelationDelete.mockResolvedValue({ id: 'relation-id' });
  const response = await request(app).delete(`/api/v1/villages/${villageA.id}/relations/relation-id`).set(auth(adminToken));
  expect(response.status).toBe(204);
  expect(mockRelationDelete).toHaveBeenCalled();
  expect(mockAuditCreate).toHaveBeenCalled();
});
