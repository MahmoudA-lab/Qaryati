
const swaggerJsdoc = require('swagger-jsdoc');
const path = require('path');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Qaryati API',
      version: '1.0.0',
      description: 'API documentation for Qaryati project'
    },
    servers: [
      {
        url: 'http://localhost:8000',
        description: 'Local Development Server'
      }
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT'
        }
      }
    }
  },
  apis: [
    path.join(__dirname, 'app.js').replace(/\\/g, '/'),
    path.join(__dirname, 'modules', '*.js').replace(/\\/g, '/')
  ]
};

module.exports = swaggerJsdoc(options);
