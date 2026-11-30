
const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { audit } = require('../lib/audit');
const { asyncHandler, HttpError, parse } = require('../lib/http');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

// Optional authentication: allows public access,
// but identifies the user when a valid token is provided.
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
 *   name: Villages
 *   description: Village information and management
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     VillageInput:
 *       type: object
 *       required:
 *         - slug
 *         - currentNameAr
 *         - governorate
 *       properties:
 *         slug:
 *           type: string
 *           maxLength: 120
 *           example: nablus
 *         currentNameAr:
 *           type: string
 *           minLength: 2
 *           maxLength: 200
 *           example: نابلس
 *         currentNameEn:
 *           type: string
 *           nullable: true
 *           example: Nablus
 *         meaningOrigin:
 *           type: string
 *           nullable: true
 *         governorate:
 *           type: string
 *           example: نابلس
 *         municipality:
 *           type: string
 *           nullable: true
 *         locationDescription:
 *           type: string
 *           nullable: true
 *         latitude:
 *           type: number
 *           minimum: -90
 *           maximum: 90
 *           nullable: true
 *         longitude:
 *           type: number
 *           minimum: -180
 *           maximum: 180
 *           nullable: true
 *         elevationMeters:
 *           type: number
 *           nullable: true
 *         areaKm2:
 *           type: number
 *           minimum: 0
 *           exclusiveMinimum: true
 *           nullable: true
 *         historicalOverview:
 *           type: string
 *           nullable: true
 *       additionalProperties: false
 *
 *     VillageUpdate:
 *       type: object
 *       minProperties: 1
 *       properties:
 *         slug:
 *           type: string
 *           maxLength: 120
 *           pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$'
 *         currentNameAr:
 *           type: string
 *           minLength: 2
 *           maxLength: 200
 *         currentNameEn:
 *           type: string
 *           nullable: true
 *         meaningOrigin:
 *           type: string
 *           maxLength: 2000
 *           nullable: true
 *         governorate:
 *           type: string
 *           minLength: 2
 *           maxLength: 100
 *         municipality:
 *           type: string
 *           maxLength: 200
 *           nullable: true
 *         locationDescription:
 *           type: string
 *           maxLength: 2000
 *           nullable: true
 *         latitude:
 *           type: number
 *           minimum: -90
 *           maximum: 90
 *           nullable: true
 *         longitude:
 *           type: number
 *           minimum: -180
 *           maximum: 180
 *           nullable: true
 *         elevationMeters:
 *           type: number
 *           nullable: true
 *         areaKm2:
 *           type: number
 *           minimum: 0
 *           exclusiveMinimum: true
 *           nullable: true
 *         historicalOverview:
 *           type: string
 *           maxLength: 10000
 *           nullable: true
 *       additionalProperties: false
 *
 *     VillageSummary:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         slug:
 *           type: string
 *         currentNameAr:
 *           type: string
 *         currentNameEn:
 *           type: string
 *           nullable: true
 *         governorate:
 *           type: string
 *         status:
 *           type: string
 *           enum: [DRAFT, PUBLISHED, VERIFIED, ARCHIVED]
 *         updatedAt:
 *           type: string
 *           format: date-time
 *
 *     PaginationMeta:
 *       type: object
 *       properties:
 *         page:
 *           type: integer
 *         limit:
 *           type: integer
 *         total:
 *           type: integer
 *         pages:
 *           type: integer
 *
 *     VillageListResponse:
 *       type: object
 *       properties:
 *         data:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/VillageSummary'
 *         meta:
 *           $ref: '#/components/schemas/PaginationMeta'
 *
 *     PopulationStatistics:
 *       type: object
 *       properties:
 *         governorate:
 *           type: string
 *         total_population:
 *           type: integer
 *
 *     ErrorResponse:
 *       type: object
 *       properties:
 *         error:
 *           type: object
 *           properties:
 *             code:
 *               type: string
 *             message:
 *               type: string
 */

/**
 * @swagger
 * /api/v1/villages:
 *   get:
 *     summary: Get all villages
 *     description: Returns a paginated list of villages. Public users can only see published and verified villages. Administrators can access other statuses.
 *     tags: [Villages]
 *     security:
 *       - bearerAuth: []
 *       - {}
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *           default: 10
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Search by Arabic name, English name, slug, or alternative names.
 *       - in: query
 *         name: governorate
 *         schema:
 *           type: string
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [DRAFT, PUBLISHED, VERIFIED, ARCHIVED]
 *       - in: query
 *         name: sort
 *         schema:
 *           type: string
 *           enum: [currentNameAr, createdAt, updatedAt]
 *           default: currentNameAr
 *       - in: query
 *         name: order
 *         schema:
 *           type: string
 *           enum: [asc, desc]
 *           default: asc
 *     responses:
 *       200:
 *         description: Villages retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/VillageListResponse'
 *       400:
 *         description: Invalid query parameters
 *
 *   post:
 *     summary: Create a village
 *     description: Creates a new village. Requires ADMIN or EDITOR role.
 *     tags: [Villages]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/VillageInput'
 *     responses:
 *       201:
 *         description: Village created successfully
 *       400:
 *         description: Invalid village data
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 *       409:
 *         description: Village with these unique values already exists
 */

/**
 * @swagger
 * /api/v1/villages/stats/population:
 *   get:
 *     summary: Get population statistics by governorate
 *     description: Calculates total population from the latest year per village. If multiple sources report the same year, the most recently added record is selected; ties are resolved by record ID. Only PUBLISHED and VERIFIED villages are included.
 *     tags: [Villages]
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
 */

/**
 * @swagger
 * /api/v1/villages/{id}:
 *   get:
 *     summary: Get village details
 *     description: Returns village information and its related records. Public users can access published and verified villages. Administrators can access other statuses.
 *     tags: [Villages]
 *     security:
 *       - bearerAuth: []
 *       - {}
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Village details retrieved successfully
 *       404:
 *         description: Village not found
 *
 *   patch:
 *     summary: Update village information
 *     description: Updates village fields and changes its status to DRAFT. Requires ADMIN or EDITOR role.
 *     tags: [Villages]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/VillageUpdate'
 *     responses:
 *       200:
 *         description: Village updated successfully
 *       400:
 *         description: Invalid update data
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 *       404:
 *         description: Village not found
 */

/**
 * @swagger
 * /api/v1/villages/{id}/status:
 *   patch:
 *     summary: Change village status
 *     description: Changes the publication or verification status. Requires ADMIN or VERIFIER role.
 *     tags: [Villages]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - status
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [DRAFT, PUBLISHED, VERIFIED, ARCHIVED]
 *     responses:
 *       200:
 *         description: Village status updated successfully
 *       400:
 *         description: Invalid status
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 *       404:
 *         description: Village not found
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

// GET population statistics
router.get('/stats/population', asyncHandler(async (req, res) => {

  const rows = await prisma.$queryRaw`
    SELECT v.governorate, SUM(p.population)::bigint AS total_population
    FROM "Village" v
    JOIN LATERAL (
      SELECT population
      FROM "PopulationRecord"
      WHERE "villageId" = v.id
      -- Latest year first; for the same year, select the newest entry consistently.
      ORDER BY year DESC, "createdAt" DESC, id ASC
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
