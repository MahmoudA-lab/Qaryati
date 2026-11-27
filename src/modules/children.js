const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { audit } = require('../lib/audit');
const { asyncHandler, HttpError, parse } = require('../lib/http');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router({ mergeParams: true });

const short = z.string().trim().min(1).max(200);

const schemas = {
  names: {
    model: 'villageName',
    schema: z.object({
      name: short,
      type: z.enum(['ALTERNATIVE', 'TRANSLITERATION', 'FORMER', 'HISTORICAL']),
      language: z.string().max(20).optional(),
      source: z.string().max(1000).optional()
    }).strict()
  },

  populations: {
    model: 'populationRecord',
    schema: z.object({
      year: z.number().int().min(1800).max(2200),
      population: z.number().int().min(0),
      source: short,
      notes: z.string().max(1000).optional()
    }).strict()
  },

  events: {
    model: 'historicalEvent',
    schema: z.object({
      title: short,
      year: z.number().int().min(-10000).max(2200).nullable().optional(),
      description: z.string().min(2).max(10000),
      source: z.string().max(1000).optional()
    }).strict()
  },

  landmarks: {
    model: 'landmark',
    schema: z.object({
      name: short,
      category: short,
      description: z.string().max(5000).optional(),
      source: z.string().max(1000).optional(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional()
    }).strict()
  },

  economy: {
    model: 'economyItem',
    schema: z.object({
      name: short,
      category: short,
      description: z.string().max(5000).optional(),
      source: z.string().max(1000).optional()
    }).strict()
  },

  facilities: {
    model: 'publicFacility',
    schema: z.object({
      name: short,
      category: short,
      description: z.string().max(5000).optional(),
      address: z.string().max(500).optional()
    }).strict()
  }
};

/**
 * @swagger
 * tags:
 *   name: Village Children
 *   description: Manage information records associated with villages.
 *
 * components:
 *   schemas:
 *     VillageNameInput:
 *       type: object
 *       required:
 *         - name
 *         - type
 *       properties:
 *         name:
 *           type: string
 *           minLength: 1
 *           maxLength: 200
 *         type:
 *           type: string
 *           enum: [ALTERNATIVE, TRANSLITERATION, FORMER, HISTORICAL]
 *         language:
 *           type: string
 *           maxLength: 20
 *         source:
 *           type: string
 *           maxLength: 1000
 *
 *     PopulationRecordInput:
 *       type: object
 *       required:
 *         - year
 *         - population
 *         - source
 *       properties:
 *         year:
 *           type: integer
 *           minimum: 1800
 *           maximum: 2200
 *         population:
 *           type: integer
 *           minimum: 0
 *         source:
 *           type: string
 *           minLength: 1
 *           maxLength: 200
 *         notes:
 *           type: string
 *           maxLength: 1000
 *
 *     HistoricalEventInput:
 *       type: object
 *       required:
 *         - title
 *         - description
 *       properties:
 *         title:
 *           type: string
 *           minLength: 1
 *           maxLength: 200
 *         year:
 *           type: integer
 *           nullable: true
 *           minimum: -10000
 *           maximum: 2200
 *         description:
 *           type: string
 *           minLength: 2
 *           maxLength: 10000
 *         source:
 *           type: string
 *           maxLength: 1000
 *
 *     LandmarkInput:
 *       type: object
 *       required:
 *         - name
 *         - category
 *       properties:
 *         name:
 *           type: string
 *           minLength: 1
 *           maxLength: 200
 *         category:
 *           type: string
 *           minLength: 1
 *           maxLength: 200
 *         description:
 *           type: string
 *           maxLength: 5000
 *         source:
 *           type: string
 *           maxLength: 1000
 *         latitude:
 *           type: number
 *           minimum: -90
 *           maximum: 90
 *         longitude:
 *           type: number
 *           minimum: -180
 *           maximum: 180
 *
 *     EconomyItemInput:
 *       type: object
 *       required:
 *         - name
 *         - category
 *       properties:
 *         name:
 *           type: string
 *           minLength: 1
 *           maxLength: 200
 *         category:
 *           type: string
 *           minLength: 1
 *           maxLength: 200
 *         description:
 *           type: string
 *           maxLength: 5000
 *         source:
 *           type: string
 *           maxLength: 1000
 *
 *     PublicFacilityInput:
 *       type: object
 *       required:
 *         - name
 *         - category
 *       properties:
 *         name:
 *           type: string
 *           minLength: 1
 *           maxLength: 200
 *         category:
 *           type: string
 *           minLength: 1
 *           maxLength: 200
 *         description:
 *           type: string
 *           maxLength: 5000
 *         address:
 *           type: string
 *           maxLength: 500
 *
 *     ChildRecordResponse:
 *       type: object
 *       properties:
 *         data:
 *           type: array
 *           items:
 *             type: object
 *             additionalProperties: true
 *
 *     ChildRecordSingleResponse:
 *       type: object
 *       properties:
 *         data:
 *           type: object
 *           additionalProperties: true
 */

/**
 * @swagger
 * /api/v1/villages/{villageId}/{resource}:
 *   get:
 *     summary: Get village-related records
 *     description: |
 *       Returns up to 100 records for the selected resource belonging to a village.
 *       Only villages with PUBLISHED or VERIFIED status are publicly accessible.
 *     tags: [Village Children]
 *     parameters:
 *       - in: path
 *         name: villageId
 *         required: true
 *         schema:
 *           type: string
 *         description: Village ID.
 *       - in: path
 *         name: resource
 *         required: true
 *         schema:
 *           type: string
 *           enum: [names, populations, events, landmarks, economy, facilities]
 *         description: Type of village-related records.
 *     responses:
 *       200:
 *         description: Records retrieved successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ChildRecordResponse'
 *       404:
 *         description: Village not found or resource is unknown.
 */
router.get('/:resource', asyncHandler(async (req, res) => {
  const village = await owner(req.params.villageId);

  if (!['PUBLISHED', 'VERIFIED'].includes(village.status)) {
    throw new HttpError(404, 'NOT_FOUND', 'Village not found');
  }

  const data = await prisma[req.resource.model].findMany({
    where: { villageId: village.id },
    take: 100,
    orderBy: req.resourceName === 'populations'
      ? { year: 'desc' }
      : { id: 'asc' }
  });

  res.json({ data });
}));

/**
 * @swagger
 * /api/v1/villages/{villageId}/{resource}:
 *   post:
 *     summary: Create a village-related record
 *     description: |
 *       Creates a record for the selected village resource.
 *       Requires ADMIN or EDITOR role.
 *       The village status is changed to DRAFT after creation.
 *     tags: [Village Children]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: villageId
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: resource
 *         required: true
 *         schema:
 *           type: string
 *           enum: [names, populations, events, landmarks, economy, facilities]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             oneOf:
 *               - $ref: '#/components/schemas/VillageNameInput'
 *               - $ref: '#/components/schemas/PopulationRecordInput'
 *               - $ref: '#/components/schemas/HistoricalEventInput'
 *               - $ref: '#/components/schemas/LandmarkInput'
 *               - $ref: '#/components/schemas/EconomyItemInput'
 *               - $ref: '#/components/schemas/PublicFacilityInput'
 *     responses:
 *       201:
 *         description: Record created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ChildRecordSingleResponse'
 *       400:
 *         description: Invalid request data.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: ADMIN or EDITOR role required.
 *       404:
 *         description: Village not found or resource is unknown.
 */
router.post('/:resource', authenticate, requireRole('ADMIN', 'EDITOR'), asyncHandler(async (req, res) => {
  const village = await owner(req.params.villageId);
  const data = parse(req.resource.schema, req.body);

  const created = await prisma.$transaction(async tx => {
    const item = await tx[req.resource.model].create({
      data: { ...data, villageId: village.id }
    });

    await tx.village.update({
      where: { id: village.id },
      data: { status: 'DRAFT' }
    });

    await audit(tx, {
      entityType: req.resource.model,
      entityId: item.id,
      action: 'CREATE',
      userId: req.user.sub,
      after: item
    });

    return item;
  });

  res.status(201).json({ data: created });
}));

/**
 * @swagger
 * /api/v1/villages/{villageId}/{resource}/{id}:
 *   patch:
 *     summary: Update a village-related record
 *     description: |
 *       Updates selected fields of an existing record.
 *       At least one field must be provided.
 *       Requires ADMIN or EDITOR role.
 *       The record must belong to the specified village.
 *       The village status is changed to DRAFT after the update.
 *     tags: [Village Children]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: villageId
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: resource
 *         required: true
 *         schema:
 *           type: string
 *           enum: [names, populations, events, landmarks, economy, facilities]
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Record ID.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             minProperties: 1
 *             additionalProperties: true
 *           examples:
 *             updateName:
 *               summary: Update a village name
 *               value:
 *                 name: New village name
 *     responses:
 *       200:
 *         description: Record updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ChildRecordSingleResponse'
 *       400:
 *         description: Invalid request data or empty update body.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: ADMIN or EDITOR role required.
 *       404:
 *         description: Village or record not found.
 */
router.patch('/:resource/:id', authenticate, requireRole('ADMIN', 'EDITOR'), asyncHandler(async (req, res) => {
  await owner(req.params.villageId);

  const data = parse(
    req.resource.schema.partial().refine(
      v => Object.keys(v).length > 0,
      'At least one field required'
    ),
    req.body
  );

  const item = await prisma.$transaction(async tx => {
    const old = await tx[req.resource.model].findFirst({
      where: {
        id: req.params.id,
        villageId: req.params.villageId
      }
    });

    if (!old) {
      throw new HttpError(404, 'NOT_FOUND', 'Record not found');
    }

    const updated = await tx[req.resource.model].update({
      where: { id: old.id },
      data
    });

    await tx.village.update({
      where: { id: req.params.villageId },
      data: { status: 'DRAFT' }
    });

    await audit(tx, {
      entityType: req.resource.model,
      entityId: old.id,
      action: 'UPDATE',
      userId: req.user.sub,
      before: old,
      after: updated
    });

    return updated;
  });

  res.json({ data: item });
}));

/**
 * @swagger
 * /api/v1/villages/{villageId}/{resource}/{id}:
 *   delete:
 *     summary: Delete a village-related record
 *     description: |
 *       Deletes an existing record belonging to the specified village.
 *       Requires ADMIN role.
 *       The village status is changed to DRAFT after deletion.
 *     tags: [Village Children]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: villageId
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: resource
 *         required: true
 *         schema:
 *           type: string
 *           enum: [names, populations, events, landmarks, economy, facilities]
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       204:
 *         description: Record deleted successfully.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: ADMIN role required.
 *       404:
 *         description: Village or record not found.
 */
router.delete('/:resource/:id', authenticate, requireRole('ADMIN'), asyncHandler(async (req, res) => {
  await owner(req.params.villageId);

  await prisma.$transaction(async tx => {
    const old = await tx[req.resource.model].findFirst({
      where: {
        id: req.params.id,
        villageId: req.params.villageId
      }
    });

    if (!old) {
      throw new HttpError(404, 'NOT_FOUND', 'Record not found');
    }

    await tx[req.resource.model].delete({
      where: { id: old.id }
    });

    await tx.village.update({
      where: { id: req.params.villageId },
      data: { status: 'DRAFT' }
    });

    await audit(tx, {
      entityType: req.resource.model,
      entityId: old.id,
      action: 'DELETE',
      userId: req.user.sub,
      before: old
    });
  });

  res.status(204).end();
}));

const owner = async (villageId) => {
  const village = await prisma.village.findUnique({
    where: { id: villageId }
  });

  if (!village) {
    throw new HttpError(404, 'NOT_FOUND', 'Village not found');
  }

  return village;
};

router.param('resource', (req, res, next, value) => {
  if (!schemas[value]) {
    return next(new HttpError(404, 'NOT_FOUND', 'Unknown resource'));
  }

  req.resource = schemas[value];
  req.resourceName = value;

  next();
});

module.exports = router;