require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const morgan = require('morgan');
const { Prisma } = require('@prisma/client');
const { HttpError } = require('./lib/http');

const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./swagger');

const app = express();
app.disable('x-powered-by');

app.use(helmet());

app.use(cors({
  origin: (process.env.CORS_ORIGIN || 'http://localhost:3000').split(',')
}));

app.use(express.json({ limit: '256kb' }));

app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: 'draft-7',
  legacyHeaders: false
}));

app.use(morgan('combined'));

/**
 * @swagger
 * /health:
 *   get:
 *     summary: Check API health
 *     description: Checks whether the API server is running.
 *     tags: [Health]
 *     security: []
 *     responses:
 *       200:
 *         description: API is running successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: ok
 *                 version:
 *                   type: string
 *                   example: v1
 *             example:
 *               status: ok
 *               version: v1
 */

app.get('/health', (req, res) =>
  res.json({ status: 'ok', version: 'v1' })
);

// Swagger documentation
app.get('/api-docs.json', (req, res) => {
  res.json(swaggerSpec);
});

app.use(
  '/api-docs',
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec)
);

app.use('/api/v1/auth', require('./modules/auth'));
app.use('/api/v1/villages', require('./modules/villages'));
app.use('/api/v1/villages/:villageId', require('./modules/children'));
app.use('/api/v1/geocode', require('./modules/geocode'));

app.use((req, res, next) =>
  next(new HttpError(404, 'NOT_FOUND', 'Route not found'))
);

app.use((err, req, res, next) => {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002')
      err = new HttpError(409, 'CONFLICT',
        'A record with these unique values already exists');
    else if (err.code === 'P2025')
      err = new HttpError(404, 'NOT_FOUND', 'Record not found');
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err)
    err = new HttpError(400, 'INVALID_JSON', 'Malformed JSON body');

  const status = err.status || 500;
  if (status >= 500) console.error(err);

  res.status(status).json({
    error: {
      code: err.code || 'INTERNAL_ERROR',
      message: status >= 500 && !(err instanceof HttpError)
        ? 'Unexpected server error'
        : err.message,
      ...(err.details ? { details: err.details } : {})
    }
  });
});

module.exports = app;