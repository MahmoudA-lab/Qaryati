const request = require('supertest');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../src/lib/prisma');
const app = require('../src/app');

const password = 'TestPassword123!';
const emailPrefix = `auth-test-${Date.now()}`;

let admin;
let editor;
let viewer;

async function createUser(email, role) {
  return prisma.user.create({
    data: {
      email,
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

describe('Authentication and Authorization API', () => {
  beforeAll(async () => {
    admin = await createUser(`${emailPrefix}-admin@test.local`, 'ADMIN');
    editor = await createUser(`${emailPrefix}-editor@test.local`, 'EDITOR');
    viewer = await createUser(`${emailPrefix}-viewer@test.local`, 'VIEWER');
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

  describe('POST /api/v1/auth/login', () => {
    test('logs in with valid credentials', async () => {
      const response = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: admin.email, password });

      expect(response.status).toBe(200);
      expect(response.body.token).toBeDefined();
      expect(response.body.tokenType).toBe('Bearer');
      expect(response.body.role).toBe('ADMIN');
    });

    test('rejects an incorrect password', async () => {
      const response = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: admin.email,
          password: 'WrongPassword123!'
        });

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    test('rejects an unknown email', async () => {
      const response = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'unknown@test.local',
          password
        });

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    test('rejects an invalid email', async () => {
      const response = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'invalid-email',
          password
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    test('rejects a password shorter than 8 characters', async () => {
      const response = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: admin.email,
          password: '1234567'
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    test('rejects unexpected fields', async () => {
      const response = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: admin.email,
          password,
          extra: 'not-allowed'
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /api/v1/auth/me', () => {
    test('rejects requests without a token', async () => {
      const response = await request(app)
        .get('/api/v1/auth/me');

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    });

    test('rejects an invalid token', async () => {
      const response = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer invalid-token');

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('INVALID_TOKEN');
    });

    test('returns the authenticated user', async () => {
      const response = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${tokenFor(admin)}`);

      expect(response.status).toBe(200);
      expect(response.body.data.id).toBe(admin.id);
      expect(response.body.data.email).toBe(admin.email);
      expect(response.body.data.role).toBe('ADMIN');
      expect(response.body.data.passwordHash).toBeUndefined();
    });
  });

  describe('POST /api/v1/auth/users', () => {
    test('allows ADMIN to create a user', async () => {
      const response = await request(app)
        .post('/api/v1/auth/users')
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .send({
          email: `${emailPrefix}-created@test.local`,
          password,
          role: 'VIEWER'
        });

      expect(response.status).toBe(201);
      expect(response.body.data.email).toBe(
        `${emailPrefix}-created@test.local`
      );
      expect(response.body.data.role).toBe('VIEWER');
      expect(response.body.data.passwordHash).toBeUndefined();
    });

    test('prevents EDITOR from creating users', async () => {
      const response = await request(app)
        .post('/api/v1/auth/users')
        .set('Authorization', `Bearer ${tokenFor(editor)}`)
        .send({
          email: `${emailPrefix}-forbidden@test.local`,
          password
        });

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    });

    test('prevents VIEWER from creating users', async () => {
      const response = await request(app)
        .post('/api/v1/auth/users')
        .set('Authorization', `Bearer ${tokenFor(viewer)}`)
        .send({
          email: `${emailPrefix}-viewer-forbidden@test.local`,
          password
        });

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    });
  });
});
