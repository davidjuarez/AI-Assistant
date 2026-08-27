/**
 * services/rpaService.js
 * -----------------------------------------------------------------------
 * Middleware de integración entre el chatbot y el bot RPA (UiPath /
 * Automation Anywhere / script Selenium-Playwright).
 *
 * Responsabilidad única: construir el payload, firmarlo con la API Key
 * del orquestador RPA, enviarlo por HTTP y normalizar la respuesta.
 *
 * Este servicio asume un patrón ASÍNCRONO típico de RPA:
 *   1) POST al webhook del RPA -> el RPA responde de inmediato con un ACK
 *      ("job encolado"), NO con el resultado final del registro.
 *   2) El RPA, al terminar de ejecutar en la plataforma de juegos, hace un
 *      POST de vuelta a nuestro propio endpoint /webhook/rpa-callback
 *      (ver services/apiServer.js) con el resultado real.
 *
 * Si tu RPA es síncrono (responde el resultado final en el mismo POST),
 * el flujo también funciona: `submitRegistration` devuelve el resultado y
 * el router puede responder al usuario sin esperar el callback.
 * -----------------------------------------------------------------------
 */

const axios = require('axios');
const { v4: uuidv4 } = require('uuid');
const env = require('../config/env');
const logger = require('../utils/logger');

const rpaClient = axios.create({
  baseURL: env.rpa.webhookUrl,
  timeout: env.rpa.timeoutMs,
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${env.rpa.apiKey}`,
  },
});

/**
 * Construye el payload estándar que se envía al RPA.
 * Ver schema/rpa-payload.schema.json para el contrato formal.
 */
function buildPayload({ fullName, documentId, email, phone, whatsappJid }) {
  return {
    requestId: uuidv4(),
    timestamp: new Date().toISOString(),
    source: 'whatsapp-bot',
    callbackUrl: env.rpa.publicCallbackUrl,
    platform: env.business.platformName,
    user: {
      fullName,
      documentId,
      email,
      phone,
    },
    metadata: {
      whatsappJid,
      channel: 'whatsapp',
    },
  };
}

/**
 * Envía el registro confirmado al RPA.
 * @returns {Promise<{ requestId: string, acknowledged: boolean, syncResult?: object }>}
 */
async function submitRegistration(userData) {
  const payload = buildPayload(userData);

  logger.info({ requestId: payload.requestId }, '[RPA] Enviando solicitud de registro');

  try {
    const response = await rpaClient.post('', payload);

    // Soporta tanto RPA síncrono (devuelve status final) como asíncrono (solo ACK).
    const body = response.data || {};
    const isFinalResult = ['SUCCESS', 'FAILED', 'ALREADY_EXISTS'].includes(body.status);

    return {
      requestId: payload.requestId,
      acknowledged: true,
      syncResult: isFinalResult ? normalizeRpaResult(body) : null,
    };
  } catch (error) {
    logger.error(
      { requestId: payload.requestId, err: error.message },
      '[RPA] Error al invocar el webhook del RPA'
    );
    return {
      requestId: payload.requestId,
      acknowledged: false,
      syncResult: {
        requestId: payload.requestId,
        status: 'FAILED',
        message: 'No se pudo contactar al sistema de registro (RPA). Intenta nuevamente en unos minutos.',
      },
    };
  }
}

/** Normaliza y valida defensivamente la respuesta proveniente del RPA. */
function normalizeRpaResult(rawBody) {
  const allowedStatuses = new Set(['SUCCESS', 'FAILED', 'ALREADY_EXISTS']);
  const status = allowedStatuses.has(rawBody.status) ? rawBody.status : 'FAILED';

  return {
    requestId: rawBody.requestId,
    status,
    message: rawBody.message || defaultMessageFor(status),
    data: rawBody.data || null,
  };
}

function defaultMessageFor(status) {
  switch (status) {
    case 'SUCCESS':
      return 'Registro completado exitosamente.';
    case 'ALREADY_EXISTS':
      return 'El usuario ya se encuentra registrado en la plataforma.';
    default:
      return 'No se pudo completar el registro. Intenta nuevamente más tarde.';
  }
}

module.exports = {
  submitRegistration,
  normalizeRpaResult,
};
