const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { audit } = require('../lib/audit');
const { asyncHandler, HttpError, parse } = require('../lib/http');
const jwt = require('jsonwebtoken');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();
const relationTypes = ['NEIGHBORING', 'NEARBY', 'RELATED_TO'];

/**
 * @swagger
 * tags:
 *   name: Geographic Relations
 *   description: Relationships between villages
 *
 * components:
 *   schemas:
 *     RelatedVillage:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         slug:
 *           type: string
 *         currentNameAr:
 *           type: string
 *         currentNameEn:
 *           type: string
 *         governorate:
 *           type: string
 *         status:
 *           type: string
 *           enum: [DRAFT, PENDING, VERIFIED, PUBLISHED, ARCHIVED]
 *
 *     VillageRelation:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         villageId:
 *           type: string
 *           format: uuid
 *         relatedVillage:
 *           $ref: '#/components/schemas/RelatedVillage'
 *         relationType:
 *           type: string
 *           enum: [NEIGHBORING, NEARBY, RELATED_TO]
 *         distanceKm:
 *           type: number
 *           nullable: true
 *         description:
 *           type: string
 *           nullable: true
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedAt:
 *           type: string
 *           format: date-time
 *
 *     CreateVillageRelation:
 *       type: object
 *       required:
 *         - relatedVillageId
 *       additionalProperties: false
 *       properties:
 *         relatedVillageId:
 *           type: string
 *           format: uuid
 *         relationType:
 *           type: string
 *           enum: [NEIGHBORING, NEARBY, RELATED_TO]
 *           default: NEIGHBORING
 *         distanceKm:
 *           type: number
 *           exclusiveMinimum: 0
 *           maximum: 10000
 *           nullable: true
 *         description:
 *           type: string
 *           maxLength: 2000
 *           nullable: true
 *
 *     UpdateVillageRelation:
 *       type: object
 *       minProperties: 1
 *       additionalProperties: false
 *       properties:
 *         relationType:
 *           type: string
 *           enum: [NEIGHBORING, NEARBY, RELATED_TO]
 *         distanceKm:
 *           type: number
 *           exclusiveMinimum: 0
 *           maximum: 10000
 *           nullable: true
 *         description:
 *           type: string
 *           maxLength: 2000
 *           nullable: true
 *
 *     VillageRelationResponse:
 *       type: object
 *       properties:
 *         data:
 *           $ref: '#/components/schemas/VillageRelation'
 *
 *     VillageRelationsListResponse:
 *       type: object
 *       properties:
 *         data:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/VillageRelation'
 */

const createSchema = z.object({
  relatedVillageId: z.string().uuid(),
  relationType: z.enum(relationTypes).default('NEIGHBORING'),
  distanceKm: z.number().positive().max(10000).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional()
}).strict();

const updateSchema = z.object({
  relationType: z.enum(relationTypes).optional(),
  distanceKm: z.number().positive().max(10000).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional()
}).strict().refine(data => Object.keys(data).length > 0, 'At least one field is required');

// Store each undirected relationship in canonical ID order so A-B and B-A
// resolve to the same unique database pair.
function canonicalPair(firstId, secondId) {
  return firstId < secondId
    ? { villageAId: firstId, villageBId: secondId }
    : { villageAId: secondId, villageBId: firstId };
}

function presentFrom(villageId, relation) {
  const relatedVillage = relation.villageAId === villageId
    ? relation.villageB
    : relation.villageA;

  return {
    id: relation.id,
    villageId,
    relatedVillage,
    relationType: relation.relationType,
    distanceKm: relation.distanceKm,
    description: relation.description,
    createdAt: relation.createdAt,
    updatedAt: relation.updatedAt
  };
}

async function findVillage(tx, id) {
  const village = await tx.village.findUnique({ where: { id } });

  if (!village) {
    throw new HttpError(404, 'NOT_FOUND', 'Village not found');
  }

  return village;
}

// Public read access is consistent with public village data. Draft/archived
// villages are visible only to ADMIN users.

/**
 * @swagger
 * /api/v1/villages/{villageId}/relations:
 *   get:
 *     summary: Get geographic relations of a village
 *     description: Returns geographic relations. Public users can access published and verified villages. ADMIN users can also access non-public villages. Bearer authentication is optional.
 *     tags: [Geographic Relations]
 *     security:
 *       - bearerAuth: []
 *       - {}
 *     parameters:
 *       - in: path
 *         name: villageId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Village ID
 *     responses:
 *       200:
 *         description: Geographic relations retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/VillageRelationsListResponse'
 *       401:
 *         description: Invalid, expired, or malformed Bearer token
 *       404:
 *         description: Village not found or not publicly accessible
 */
router.get('/:villageId/relations', asyncHandler(async (req, res) => {
  let user;

  if (req.headers.authorization) {
    const token = /^Bearer (.+)$/i.exec(req.headers.authorization)?.[1];

    if (token) {
      // Optional auth is intentionally not used here: invalid supplied tokens
      // should not silently downgrade an authenticated request to public.
      try {
        user = jwt.verify(token, process.env.JWT_SECRET, {
          algorithms: ['HS256']
        });
      } catch {
        throw new HttpError(401, 'INVALID_TOKEN', 'Invalid or expired token');
      }
    } else {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Bearer token required');
    }
  }

  const village = await findVillage(prisma, req.params.villageId);

  if (
    village.status !== 'PUBLISHED' &&
    village.status !== 'VERIFIED' &&
    user?.role !== 'ADMIN'
  ) {
    throw new HttpError(404, 'NOT_FOUND', 'Village not found');
  }

  const rows = await prisma.villageRelation.findMany({
    where: {
      OR: [
        { villageAId: village.id },
        { villageBId: village.id }
      ]
    },
    include: {
      villageA: {
        select: {
          id: true,
          slug: true,
          currentNameAr: true,
          currentNameEn: true,
          governorate: true,
          status: true
        }
      },
      villageB: {
        select: {
          id: true,
          slug: true,
          currentNameAr: true,
          currentNameEn: true,
          governorate: true,
          status: true
        }
      }
    },
    orderBy: {
      createdAt: 'asc'
    }
  });

  const visible = rows.filter(row => {
    const other = row.villageAId === village.id
      ? row.villageB
      : row.villageA;

    return (
      other.status === 'PUBLISHED' ||
      other.status === 'VERIFIED' ||
      user?.role === 'ADMIN'
    );
  });

  res.json({
    data: visible.map(row => presentFrom(village.id, row))
  });
}));

// ADMIN and EDITOR can create relationships.

/**
 * @swagger
 * /api/v1/villages/{villageId}/relations:
 *   post:
 *     summary: Create a geographic relation
 *     description: Creates a relationship between two villages. A village cannot be related to itself.
 *     tags: [Geographic Relations]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: villageId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: First village ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreateVillageRelation'
 *     responses:
 *       201:
 *         description: Geographic relation created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/VillageRelationResponse'
 *       400:
 *         description: Invalid input or self-relation
 *       401:
 *         description: Authentication required
 *       403:
 *         description: ADMIN or EDITOR role required
 *       404:
 *         description: One of the villages was not found
 *       409:
 *         description: This relationship already exists
 */
router.post('/:villageId/relations', authenticate, requireRole('ADMIN', 'EDITOR'), asyncHandler(async (req, res) => {
  const input = parse(createSchema, req.body);

  if (input.relatedVillageId === req.params.villageId) {
    throw new HttpError(400, 'SELF_RELATION', 'A village cannot be related to itself');
  }

  const created = await prisma.$transaction(async tx => {
    await findVillage(tx, req.params.villageId);
    await findVillage(tx, input.relatedVillageId);

    const pair = canonicalPair(req.params.villageId, input.relatedVillageId);

    const relation = await tx.villageRelation.create({
      data: {
        ...pair,
        relationType: input.relationType,
        distanceKm: input.distanceKm ?? null,
        description: input.description ?? null,
        createdById: req.user.sub
      },
      include: {
        villageA: {
          select: {
            id: true,
            slug: true,
            currentNameAr: true,
            currentNameEn: true,
            governorate: true,
            status: true
          }
        },
        villageB: {
          select: {
            id: true,
            slug: true,
            currentNameAr: true,
            currentNameEn: true,
            governorate: true,
            status: true
          }
        }
      }
    });

    await audit(tx, {
      entityType: 'VillageRelation',
      entityId: relation.id,
      action: 'CREATE',
      userId: req.user.sub,
      after: relation
    });

    return presentFrom(req.params.villageId, relation);
  });

  res.status(201).json({ data: created });
}));

// ADMIN and EDITOR can update a relationship from either village endpoint.

/**
 * @swagger
 * /api/v1/villages/{villageId}/relations/{relationId}:
 *   patch:
 *     summary: Update a geographic relation
 *     description: Updates an existing relationship associated with the specified village. At least one field must be provided.
 *     tags: [Geographic Relations]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: villageId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Village ID
 *       - in: path
 *         name: relationId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Geographic relation ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateVillageRelation'
 *     responses:
 *       200:
 *         description: Geographic relation updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/VillageRelationResponse'
 *       400:
 *         description: Invalid input or empty update body
 *       401:
 *         description: Authentication required
 *       403:
 *         description: ADMIN or EDITOR role required
 *       404:
 *         description: Village or geographic relation not found
 */
router.patch('/:villageId/relations/:relationId', authenticate, requireRole('ADMIN', 'EDITOR'), asyncHandler(async (req, res) => {
  const input = parse(updateSchema, req.body);

  const updated = await prisma.$transaction(async tx => {
    await findVillage(tx, req.params.villageId);

    const old = await tx.villageRelation.findFirst({
      where: {
        id: req.params.relationId,
        OR: [
          { villageAId: req.params.villageId },
          { villageBId: req.params.villageId }
        ]
      }
    });

    if (!old) {
      throw new HttpError(404, 'NOT_FOUND', 'Geographic relation not found');
    }

    const relation = await tx.villageRelation.update({
      where: { id: old.id },
      data: input,
      include: {
        villageA: {
          select: {
            id: true,
            slug: true,
            currentNameAr: true,
            currentNameEn: true,
            governorate: true,
            status: true
          }
        },
        villageB: {
          select: {
            id: true,
            slug: true,
            currentNameAr: true,
            currentNameEn: true,
            governorate: true,
            status: true
          }
        }
      }
    });

    await audit(tx, {
      entityType: 'VillageRelation',
      entityId: old.id,
      action: 'UPDATE',
      userId: req.user.sub,
      before: old,
      after: relation
    });

    return presentFrom(req.params.villageId, relation);
  });

  res.json({ data: updated });
}));

// Deletion is ADMIN-only, matching the existing child-resource policy.

/**
 * @swagger
 * /api/v1/villages/{villageId}/relations/{relationId}:
 *   delete:
 *     summary: Delete a geographic relation
 *     description: Deletes a geographic relationship. Only ADMIN users can perform this operation.
 *     tags: [Geographic Relations]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: villageId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Village ID
 *       - in: path
 *         name: relationId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Geographic relation ID
 *     responses:
 *       204:
 *         description: Geographic relation deleted successfully
 *       401:
 *         description: Authentication required
 *       403:
 *         description: ADMIN role required
 *       404:
 *         description: Village or geographic relation not found
 */
router.delete('/:villageId/relations/:relationId', authenticate, requireRole('ADMIN'), asyncHandler(async (req, res) => {
  await prisma.$transaction(async tx => {
    await findVillage(tx, req.params.villageId);

    const old = await tx.villageRelation.findFirst({
      where: {
        id: req.params.relationId,
        OR: [
          { villageAId: req.params.villageId },
          { villageBId: req.params.villageId }
        ]
      }
    });

    if (!old) {
      throw new HttpError(404, 'NOT_FOUND', 'Geographic relation not found');
    }

    await tx.villageRelation.delete({
      where: { id: old.id }
    });

    await audit(tx, {
      entityType: 'VillageRelation',
      entityId: old.id,
      action: 'DELETE',
      userId: req.user.sub,
      before: old
    });
  });

  res.status(204).end();
}));

module.exports = router;
