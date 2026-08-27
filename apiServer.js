/**
 * services/apiServer.js
 * -----------------------------------------------------------------------
 * Servidor HTTP interno (middleware) que expone:
 *
 *   GET  /health                -> healthcheck simple
 *   POST /webhook/rpa-callback  -> recibe el resultado FINAL del proceso
 *                                   RPA (éxito / fallo / usuario existente)
 *                                   y reenvía la respuesta al usuario por
 *                                   WhatsApp.
 *
 * El endpoint de callback está protegido con un token compartido
 * (header "x-internal-token") que debe configurarse también del lado
 * del bot RPA (UiPath Orchestrator, Automation Anywhere, o el script
 * Selenium/Playwright) para autorizar la llamada de vuelta.
 * -----------------------------------------------------------------------
 */

const express = require('express');
const env = require('../config/env');
const logger = require('../utils/logger');
const { popPendingRequest } = require('../conversation/stateManager');
const { normalizeRpaResult } = require('./rpaService');

function createApiServer({ notifyUserOfRpaResult }) {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'whatsapp-registration-bot' });
  });

  app.post('/webhook/rpa-callback', authenticateInternalToken, async (req, res) => {
    const rawBody = req.body || {};

    if (!rawBody.requestId) {
      return res.status(400).json({ error: 'Falta el campo "requestId" en el payload.' });
    }

    const pending = popPendingRequest(rawBody.requestId);
    if (!pending) {
      logger.warn(
        { requestId: rawBody.requestId },
        '[API] Callback recibido para un requestId desconocido o ya procesado'
      );
      // Respondemos 200 igualmente para que el RPA no reintente indefinidamente.
      return res.status(200).json({ received: true, matched: false });
    }

    const result = normalizeRpaResult(rawBody);

    try {
      await notifyUserOfRpaResult(pending.whatsappJid, result);
    } catch (error) {
      logger.error(
        { err: error.message, requestId: rawBody.requestId },
        '[API] Error notificando al usuario por WhatsApp'
      );
      // El RPA ya completó su trabajo; devolvemos 200 para no bloquear su flujo,
      // pero queda registrado en logs para revisión/alerta manual.
    }

    return res.status(200).json({ received: true, matched: true });
  });

  // Manejador de errores genérico (debe ir al final)
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    logger.error({ err: err.message }, '[API] Error no controlado');
    res.status(500).json({ error: 'Error interno del servidor' });
  });

  return app;
}

function authenticateInternalToken(req, res, next) {
  const token = req.header('x-internal-token');
  if (!token || token !== env.server.internalApiToken) {
    logger.warn({ ip: req.ip }, '[API] Intento de acceso no autorizado al callback RPA');
    return res.status(401).json({ error: 'Token inválido o ausente.' });
  }
  return next();
}

function startApiServer(app) {
  return app.listen(env.server.port, () => {
    logger.info(`[API] Servidor middleware escuchando en el puerto ${env.server.port}`);
  });
}

module.exports = {
  createApiServer,
  startApiServer,
};
