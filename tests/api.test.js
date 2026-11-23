process.env.JWT_SECRET='test-secret-value-that-has-at-least-32-chars';
const request=require('supertest');
const app=require('../src/app');
test('health works',async()=>{const r=await request(app).get('/health');expect(r.status).toBe(200);expect(r.body.status).toBe('ok');});
test('protected route requires authorization',async()=>{const r=await request(app).post('/api/v1/villages').send({});expect(r.status).toBe(401);expect(r.body.error.code).toBe('UNAUTHENTICATED');});
test('unknown route returns consistent error',async()=>{const r=await request(app).get('/not-real');expect(r.status).toBe(404);expect(r.body.error.code).toBe('NOT_FOUND');});
