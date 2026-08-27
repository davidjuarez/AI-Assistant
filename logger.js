/**
 * utils/logger.js
 * -----------------------------------------------------------------------
 * Logger centralizado (pino). Usar SIEMPRE este logger en vez de
 * console.log para tener niveles, timestamps y formato consistente,
 * tanto en desarrollo (pretty-print) como en producción (JSON).
 * -----------------------------------------------------------------------
 */

const pino = require('pino');
const env = require('../config/env');

const isProd = process.env.NODE_ENV === 'production';

const logger = pino({
  level: env.logLevel,
  transport: isProd
    ? undefined
    : {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:yyyy-mm-dd HH:MM:ss',
          ignore: 'pid,hostname',
        },
      },
});

module.exports = logger;
