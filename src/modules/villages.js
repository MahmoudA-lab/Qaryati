const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { audit } = require('../lib/audit');
const { asyncHandler, HttpError, parse } = require('../lib/http');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

// Optional authentication
function optionalAuthenticate(req, res, next) {
  if (!req.headers.authorization) {
    return next();
  }

  authenticate(req, res, next);
}

const fields = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120),
  currentNameAr: z.string().trim().min(2).max(200),
  currentNameEn: z.string().trim().max(200).nullable().optional(),
  meaningOrigin: z.string().max(2000).nullable().optional(),
  governorate: z.string().trim().min(2).max(100),
  municipality: z.string().max(200).nullable().optional(),
  locationDescription: z.string().max(2000).nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  elevationMeters: z.number().nullable().optional(),
  areaKm2: z.number().positive().nullable().optional(),
  historicalOverview: z.string().max(10000).nullable().optional()
}).strict();

const view = {
  id: true,
  slug: true,
  currentNameAr: true,
  currentNameEn: true,
  governorate: true,
  status: true,
  updatedAt: true
};

/**
 * @swagger
 * tags:
 *   - name: Villages
 *     description: Palestinian villages API
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     VillageSummary:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         slug:
 *           type: string
 *           example: aqraba
 *         currentNameAr:
 *           type: string
 *           example: عقربا
 *         currentNameEn:
 *           type: string
 *           nullable: true
 *           example: Aqraba
 *         governorate:
 *           type: string
 *           example: Nablus
 *         status:
 *           type: string
 *           enum: [DRAFT, PUBLISHED, VERIFIED, ARCHIVED]
 *           example: PUBLISHED
 *         updatedAt:
 *           type: string
 *           format: date-time
 *
 *     PaginationMeta:
 *       type: object
 *       properties:
 *         page:
 *           type: integer
 *           example: 1
 *         limit:
 *           type: integer
 *           example: 10
 *         total:
 *           type: integer
 *           example: 25
 *         pages:
 *           type: integer
 *           example: 3
 *
 *     ErrorResponse:
 *       type: object
 *       required: [error]
 *       properties:
 *         error:
 *           type: object
 *           required: [code, message]
 *           properties:
 *             code:
 *               type: string
 *             message:
 *               type: string
 *             details:
 *               type: object
 *               description: Optional error details, including validation errors
 *               properties:
 *                 formErrors:
 *                   type: array
 *                   items:
 *                     type: string
 *                 fieldErrors:
 *                   type: object
 *                   additionalProperties:
 *                     type: array
 *                     items:
 *                       type: string
 *
 *     PopulationStatistics:
 *       type: object
 *       properties:
 *         governorate:
 *           type: string
 *           example: Nablus
 *         total_population:
 *           type: integer
 *           format: int64
 *           example: 15000
 *
 *     VillageDetails:
 *       allOf:
 *         - $ref: '#/components/schemas/VillageSummary'
 *         - type: object
 *           properties:
 *             meaningOrigin:
 *               type: string
 *               nullable: true
 *             municipality:
 *               type: string
 *               nullable: true
 *             locationDescription:
 *               type: string
 *               nullable: true
 *             latitude:
 *               type: number
 *               nullable: true
 *             longitude:
 *               type: number
 *               nullable: true
 *             elevationMeters:
 *               type: number
 *               nullable: true
 *             areaKm2:
 *               type: number
 *               nullable: true
 *             historicalOverview:
 *               type: string
 *               nullable: true
 *             createdAt:
 *               type: string
 *               format: date-time
 *             names:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/VillageName'
 *             populations:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/PopulationRecord'
 *             events:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/HistoricalEvent'
 *             landmarks:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Landmark'
 *             economies:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/EconomyItem'
 *             facilities:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/PublicFacility'
 */

/**
 * @swagger
 * /api/v1/villages:
 *   get:
 *     summary: Get all villages
 *     description: >
 *       Returns a paginated list of villages with optional search,
 *       filtering and sorting. Public users can only access
 *       published and verified villages. Administrators can access
 *       villages with all statuses.
 *     tags: [Villages]
 *     security:
 *       - {}
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         description: Page number
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *
 *       - in: query
 *         name: limit
 *         description: Number of villages per page
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *           default: 10
 *
 *       - in: query
 *         name: search
 *         description: Search by village name, slug or alternative name
 *         schema:
 *           type: string
 *         example: Aqraba
 *
 *       - in: query
 *         name: governorate
 *         description: Filter villages by governorate
 *         schema:
 *           type: string
 *         example: Nablus
 *
 *       - in: query
 *         name: status
 *         description: Filter villages by status, subject to user permissions
 *         schema:
 *           type: string
 *           enum: [DRAFT, PUBLISHED, VERIFIED, ARCHIVED]
 *
 *       - in: query
 *         name: sort
 *         description: Field used to sort the results
 *         schema:
 *           type: string
 *           enum: [currentNameAr, createdAt, updatedAt]
 *           default: currentNameAr
 *
 *       - in: query
 *         name: order
 *         description: Sorting direction
 *         schema:
 *           type: string
 *           enum: [asc, desc]
 *           default: asc
 *
 *     responses:
 *       200:
 *         description: Villages retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/VillageSummary'
 *                 meta:
 *                   $ref: '#/components/schemas/PaginationMeta'
 *
 *       400:
 *         description: Invalid query parameters
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               error:
 *                 code: VALIDATION_ERROR
 *                 message: Invalid request data
 *                 details:
 *                   formErrors: []
 *                   fieldErrors:
 *                     page:
 *                       - Number must be greater than or equal to 1
 *
 *       401:
 *         description: Invalid authentication token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */

// GET all villages
router.get('/', optionalAuthenticate, asyncHandler(async (req, res) => {

  const q = parse(
    z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(10),
      search: z.string().optional(),
      governorate: z.string().optional(),
      status: z.enum(['DRAFT', 'PUBLISHED', 'VERIFIED', 'ARCHIVED']).optional(),
      sort: z.enum(['currentNameAr', 'createdAt', 'updatedAt']).default('currentNameAr'),
      order: z.enum(['asc', 'desc']).default('asc')
    }).strict(),
    req.query
  );

  const isAdmin = req.user?.role === 'ADMIN';

  const statusFilter = isAdmin
    ? (q.status ? { status: q.status } : {})
    : {
        status: q.status && ['PUBLISHED', 'VERIFIED'].includes(q.status)
          ? q.status
          : { in: ['PUBLISHED', 'VERIFIED'] }
      };

  const where = {
    ...(q.governorate ? { governorate: q.governorate } : {}),
    ...statusFilter,
    ...(q.search ? {
      OR: [
        { currentNameAr: { contains: q.search, mode: 'insensitive' } },
        { currentNameEn: { contains: q.search, mode: 'insensitive' } },
        { slug: { contains: q.search, mode: 'insensitive' } },
        {
          names: {
            some: {
              name: { contains: q.search, mode: 'insensitive' }
            }
          }
        }
      ]
    } : {})
  };

  const [total, data] = await prisma.$transaction([
    prisma.village.count({ where }),
    prisma.village.findMany({
      where,
      select: view,
      orderBy: { [q.sort]: q.order },
      skip: (q.page - 1) * q.limit,
      take: q.limit
    })
  ]);

  res.json({
    data,
    meta: {
      page: q.page,
      limit: q.limit,
      total,
      pages: Math.ceil(total / q.limit)
    }
  });
}));

/**
 * @swagger
 * /api/v1/villages/stats/population:
 *   get:
 *     summary: Get population statistics
 *     description: >
 *       Returns total population grouped by governorate using
 *       the latest population record of each published or verified village.
 *     tags: [Villages]
 *     security: []
 *     responses:
 *       200:
 *         description: Population statistics retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/PopulationStatistics'
 *             example:
 *               data:
 *                 - governorate: Nablus
 *                   total_population: 15000
 *
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */

// GET population statistics
router.get('/stats/population', asyncHandler(async (req, res) => {

  const rows = await prisma.$queryRaw`
    SELECT v.governorate, SUM(p.population)::bigint AS total_population
    FROM "Village" v
    JOIN LATERAL (
      SELECT population
      FROM "PopulationRecord"
      WHERE "villageId" = v.id
      ORDER BY year DESC
      LIMIT 1
    ) p ON TRUE
    WHERE v.status IN ('PUBLISHED', 'VERIFIED')
    GROUP BY v.governorate
    ORDER BY v.governorate
  `;

  res.json({
    data: rows.map(r => ({
      ...r,
      total_population: Number(r.total_population)
    }))
  });
}));

/**
 * @swagger
 * /api/v1/villages/{id}:
 *   get:
 *     summary: Get village by ID
 *     description: >
 *       Returns village details including alternative names,
 *       population records, historical events, landmarks,
 *       economic activities and facilities.
 *       Public users can only access published and verified villages.
 *     tags: [Villages]
 *     security:
 *       - {}
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: Unique village ID
 *         schema:
 *           type: string
 *
 *     responses:
 *       200:
 *         description: Village retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   $ref: '#/components/schemas/VillageDetails'
 *
 *       401:
 *         description: Invalid authentication token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *
 *       404:
 *         description: Village not found or not publicly accessible
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               error:
 *                 code: NOT_FOUND
 *                 message: Village not found
 *
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */

// GET village by ID
router.get('/:id', optionalAuthenticate, asyncHandler(async (req, res) => {

  const village = await prisma.village.findUnique({
    where: { id: req.params.id },
    include: {
      names: true,
      populations: { orderBy: { year: 'desc' } },
      events: { orderBy: { year: 'asc' } },
      landmarks: true,
      economies: true,
      facilities: true
    }
  });

  const isAdmin = req.user?.role === 'ADMIN';

  if (
    !village ||
    (!isAdmin && !['PUBLISHED', 'VERIFIED'].includes(village.status))
  ) {
    throw new HttpError(404, 'NOT_FOUND', 'Village not found');
  }

  res.json({ data: village });
}));

// CREATE village
router.post(
  '/',
  authenticate,
  requireRole('ADMIN', 'EDITOR'),
  asyncHandler(async (req, res) => {

    const data = parse(fields, req.body);

    const village = await prisma.$transaction(async tx => {
      const v = await tx.village.create({ data });

      await audit(tx, {
        entityType: 'Village',
        entityId: v.id,
        action: 'CREATE',
        userId: req.user.sub,
        after: v
      });

      return v;
    });

    res.status(201).json({ data: village });
  })
);

// UPDATE village
router.patch(
  '/:id',
  authenticate,
  requireRole('ADMIN', 'EDITOR'),
  asyncHandler(async (req, res) => {

    const data = parse(
      fields.partial().refine(
        v => Object.keys(v).length > 0,
        'At least one field required'
      ),
      req.body
    );

    const village = await prisma.$transaction(async tx => {

      const old = await tx.village.findUnique({
        where: { id: req.params.id }
      });

      if (!old) {
        throw new HttpError(404, 'NOT_FOUND', 'Village not found');
      }

      const updated = await tx.village.update({
        where: { id: old.id },
        data: { ...data, status: 'DRAFT' }
      });

      await audit(tx, {
        entityType: 'Village',
        entityId: updated.id,
        action: 'UPDATE',
        userId: req.user.sub,
        before: old,
        after: updated
      });

      return updated;
    });

    res.json({ data: village });
  })
);

// CHANGE village status
router.patch(
  '/:id/status',
  authenticate,
  requireRole('ADMIN', 'VERIFIER'),
  asyncHandler(async (req, res) => {

    const { status } = parse(
      z.object({
        status: z.enum(['DRAFT', 'PUBLISHED', 'VERIFIED', 'ARCHIVED'])
      }).strict(),
      req.body
    );

    const village = await prisma.$transaction(async tx => {

      const old = await tx.village.findUnique({
        where: { id: req.params.id }
      });

      if (!old) {
        throw new HttpError(404, 'NOT_FOUND', 'Village not found');
      }

      const v = await tx.village.update({
        where: { id: old.id },
        data: { status }
      });

      await audit(tx, {
        entityType: 'Village',
        entityId: v.id,
        action: 'STATUS_CHANGE',
        userId: req.user.sub,
        before: old,
        after: v
      });

      return v;
    });

    res.json({ data: village });
  })
);

module.exports = router;