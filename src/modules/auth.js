const express=require('express');
const bcrypt=require('bcryptjs');
const jwt=require('jsonwebtoken');
const {z}=require('zod');
const prisma=require('../lib/prisma');
const {asyncHandler,HttpError,parse}=require('../lib/http');
const {authenticate,requireRole}=require('../middleware/auth');

const router=express.Router();

const credentials=z.object({
 email:z.string().email(),
 password:z.string().min(8)
}).strict();

/**
 * @swagger
 * tags:
 *   - name: Authentication
 *     description: User authentication and account information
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
 *           example: user@example.com
 *         role:
 *           type: string
 *           enum: [ADMIN, EDITOR, VERIFIER, VIEWER]
 *
 *     LoginRequest:
 *       type: object
 *       required: [email, password]
 *       additionalProperties: false
 *       properties:
 *         email:
 *           type: string
 *           format: email
 *         password:
 *           type: string
 *           format: password
 *           minLength: 8
 *
 *     LoginResponse:
 *       type: object
 *       properties:
 *         token:
 *           type: string
 *           description: JWT access token
 *         tokenType:
 *           type: string
 *           example: Bearer
 *         role:
 *           type: string
 *           enum: [ADMIN, EDITOR, VERIFIER, VIEWER]
 */

/**
 * @swagger
 * /api/v1/auth/login:
 *   post:
 *     summary: User login
 *     description: Authenticates a user and returns a JWT access token.
 *     tags: [Authentication]
 *     security: []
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
 *
 *       400:
 *         description: Invalid email or password format
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *
 *       401:
 *         description: Incorrect email or password
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               error:
 *                 code: INVALID_CREDENTIALS
 *                 message: Incorrect email or password
 *
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */

router.post('/login',asyncHandler(async(req,res)=>{
 const {email,password}=parse(credentials,req.body);

 const user=await prisma.user.findUnique({
  where:{email}
 });

 if(!user||!(await bcrypt.compare(password,user.passwordHash)))
  throw new HttpError(
   401,
   'INVALID_CREDENTIALS',
   'Incorrect email or password'
  );

 const token=jwt.sign(
  {
   sub:user.id,
   role:user.role,
   email:user.email
  },
  process.env.JWT_SECRET,
  {
   expiresIn:process.env.JWT_EXPIRES_IN||'2h',
   algorithm:'HS256'
  }
 );

 res.json({
  token,
  tokenType:'Bearer',
  role:user.role
 });
}));

/**
 * @swagger
 * /api/v1/auth/me:
 *   get:
 *     summary: Get current user profile
 *     description: Returns the ID, email and role of the authenticated user.
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User profile retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   $ref: '#/components/schemas/UserProfile'
 *
 *       401:
 *         description: Missing or invalid token, or user not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             examples:
 *               missingToken:
 *                 summary: Missing token
 *                 value:
 *                   error:
 *                     code: UNAUTHENTICATED
 *                     message: Bearer token required
 *               userNotFound:
 *                 summary: User not found
 *                 value:
 *                   error:
 *                     code: INVALID_TOKEN
 *                     message: User not found
 *
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */

router.get('/me',authenticate,asyncHandler(async(req,res)=>{
 const user=await prisma.user.findUnique({
  where:{id:req.user.sub},
  select:{
   id:true,
   email:true,
   role:true
  }
 });

 if(!user)
  throw new HttpError(
   401,
   'INVALID_TOKEN',
   'User not found'
  );

 res.json({data:user});
}));

router.post(
 '/users',
 authenticate,
 requireRole('ADMIN'),
 asyncHandler(async(req,res)=>{

  const input=parse(
   credentials.extend({
    role:z.enum([
     'ADMIN',
     'EDITOR',
     'VERIFIER',
     'VIEWER'
    ]).default('VIEWER')
   }),
   req.body
  );

  const user=await prisma.user.create({
   data:{
    email:input.email,
    passwordHash:await bcrypt.hash(input.password,12),
    role:input.role
   },
   select:{
    id:true,
    email:true,
    role:true
   }
  });

  res.status(201).json({data:user});
 })
);

module.exports=router;