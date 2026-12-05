require('dotenv').config();

const crypto = require('node:crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const morgan = require('morgan');
const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./swagger');

const { HttpError } = require('./lib/http');

const app = express();

app.disable('x-powered-by');

// Security middleware
app.use(helmet());

// CORS
app.use(cors({
  origin: (process.env.CORS_ORIGIN || 'http://localhost:3000').split(',')
}));

// Request Tracing Middleware
app.use((req, res, next) => {
  const requestId = crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);

  next();
});

// Logging with Request ID
// Placed before rate limiting to capture rejected requests.
morgan.token('request-id', (req) => req.requestId);

app.use(morgan(':request-id :method :url :status :response-time ms'));

// JSON body parser
app.use(express.json({ limit: '256kb' }));

// Configurable rate limiting
function positiveInteger(value, fallback) {
  const number = Number(value);

  return Number.isSafeInteger(number) && number > 0
    ? number
    : fallback;
}

// Shared rate limiter factory
function createRateLimiter(limit) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,

    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests. Please try again later.'
        },
        requestId: req.requestId
      });
    }
  });
}

// General API protection
app.use(createRateLimiter(
  positiveInteger(process.env.RATE_LIMIT_MAX, 600)
));

// Additional protection against brute-force login attempts
app.use('/api/v1/auth/login', createRateLimiter(
  positiveInteger(process.env.AUTH_RATE_LIMIT_MAX, 20)
));

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    version: 'v1'
  });
});

// Swagger documentation
app.get('/api-docs.json', (req, res) => {
  res.json(swaggerSpec);
});

app.use(
  '/api-docs',
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec)
);

// API routes
app.use('/api/v1/auth', require('./modules/auth'));
app.use('/api/v1/village-info', require('./modules/village-info'));
app.use('/api/v1/villages', require('./modules/villages'));
app.use('/api/v1/villages', require('./modules/geography'));
app.use('/api/v1/villages', require('./modules/weather'));
app.use('/api/v1/villages/:villageId', require('./modules/children'));
app.use('/api/v1/geocode', require('./modules/geocode'));

// 404 handler
app.use((req, res, next) => {
  next(new HttpError(
    404,
    'NOT_FOUND',
    'Route not found'
  ));
});

// Error handler
app.use((err, req, res, next) => {
  if (err?.code === 'P2002') {
    err = new HttpError(
      409,
      'CONFLICT',
      'A record with these unique values already exists'
    );
  } else if (err?.code === 'P2025') {
    err = new HttpError(
      404,
      'NOT_FOUND',
      'Record not found'
    );
  }

  if (
    err instanceof SyntaxError &&
    err.status === 400 &&
    'body' in err
  ) {
    err = new HttpError(
      400,
      'INVALID_JSON',
      'Malformed JSON body'
    );
  }

  const status = err.status || 500;

  if (status >= 500) {
    console.error(`[${req.requestId}]`, err);
  }

  res.status(status).json({
    error: {
      code: err.code || 'INTERNAL_ERROR',
      message:
        status >= 500 && !(err instanceof HttpError)
          ? 'Unexpected server error'
          : err.message,
      ...(err.details ? { details: err.details } : {})
    },
    requestId: req.requestId
  });
});

module.exports = app;