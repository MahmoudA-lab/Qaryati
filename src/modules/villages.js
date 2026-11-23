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