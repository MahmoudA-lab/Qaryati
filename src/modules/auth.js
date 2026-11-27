const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { asyncHandler, HttpError, parse } = require('../lib/http');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

const credentials = z.object({
  email: z.string().email(),
  password: z.string().min(8)
}).strict();

/**
 * @swagger
 * tags:
 *   name: Authentication
 *   description: Authentication and user management
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     UserProfile:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         email:
 *           type: string
 *           format: email
 *         role:
 *           type: string
 *           enum: [ADMIN, EDITOR, VERIFIER, VIEWER]
 *
 *     LoginRequest:
 *       type: object
 *       required:
 *         - email
 *         - password
 *       properties:
 *         email:
 *           type: string
 *           format: email
 *           example: admin@example.com
 *         password:
 *           type: string
 *           format: password
 *
 *     LoginResponse:
 *       type: object
 *       properties:
 *         token:
 *           type: string
 *         tokenType:
 *           type: string
 *           example: Bearer
 *         role:
 *           type: string
 *           enum: [ADMIN, EDITOR, VERIFIER, VIEWER]
 *
 *     CreateUserRequest:
 *       type: object
 *       required:
 *         - email
 *         - password
 *       properties:
 *         email:
 *           type: string
 *           format: email
 *         password:
 *           type: string
 *           minLength: 8
 *         role:
 *           type: string
 *           enum: [ADMIN, EDITOR, VERIFIER, VIEWER]
 *           default: VIEWER
 */

/**
 * @swagger
 * /api/v1/auth/login:
 *   post:
 *     summary: Login to the system
 *     description: Authenticates a user using email and password, then returns a JWT access token and the user's role.
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/LoginRequest'
 *     responses:
 *       200:
 *         description: Login successful
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/LoginResponse'
 *       400:
 *         description: Invalid request data
 *       401:
 *         description: Incorrect email or password
 */
router.post('/login', asyncHandler(async (req, res) => {
  const { email, password } = parse(credentials, req.body);

  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
  }

  const token = jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '2h',
      algorithm: 'HS256'
    }
  );

  res.json({ token, tokenType: 'Bearer', role: user.role });
}));

/**
 * @swagger
 * /api/v1/auth/me:
 *   get:
 *     summary: Get the currently authenticated user
 *     description: Returns the profile of the currently authenticated user. Requires a valid JWT bearer token.
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Current user information
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   $ref: '#/components/schemas/UserProfile'
 *       401:
 *         description: Missing or invalid authentication token
 */
router.get('/me', authenticate, asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.sub },
    select: { id: true, email: true, role: true }
  });

  if (!user) {
    throw new HttpError(401, 'INVALID_TOKEN', 'User not found');
  }

  res.json({ data: user });
}));

/**
 * @swagger
 * /api/v1/auth/users:
 *   post:
 *     summary: Create a new user
 *     description: Only administrators can create users.
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreateUserRequest'
 *     responses:
 *       201:
 *         description: User created successfully
 *       400:
 *         description: Invalid request data
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Administrator role required
 */
router.post('/users', authenticate, requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const input = parse(
    credentials.extend({
      role: z.enum(['ADMIN', 'EDITOR', 'VERIFIER', 'VIEWER']).default('VIEWER')
    }),
    req.body
  );

  const user = await prisma.user.create({
    data: {
      email: input.email,
      passwordHash: await bcrypt.hash(input.password, 12),
      role: input.role
    },
    select: { id: true, email: true, role: true }
  });

  res.status(201).json({ data: user });
}));

module.exports = router;