/**
 * conversation/stateManager.js
 * -----------------------------------------------------------------------
 * Almacén en memoria del estado conversacional de cada usuario (por JID
 * de WhatsApp) y de las solicitudes RPA pendientes de respuesta.
 *
 * NOTA DE PRODUCCIÓN:
 * En memoria es suficiente para una demo o un volumen bajo/medio de
 * conversaciones concurrentes. Para producción a escala, reemplazar estos
 * Map por Redis (con TTL) de forma que el estado sobreviva a reinicios y
 * sea compartido entre múltiples instancias del bot.
 * -----------------------------------------------------------------------
 */

const STEPS = Object.freeze({
  WELCOME: 'WELCOME',
  ASK_NAME: 'ASK_NAME',
  ASK_DNI: 'ASK_DNI',
  ASK_EMAIL: 'ASK_EMAIL',
  ASK_PHONE: 'ASK_PHONE',
  CONFIRM: 'CONFIRM',
  PROCESSING: 'PROCESSING',
  DONE: 'DONE',
});

/** @type {Map<string, { step: string, data: object, updatedAt: number }>} */
const conversations = new Map();

/** @type {Map<string, { whatsappJid: string, requestId: string, createdAt: number }>} */
const pendingRpaRequests = new Map();

function getConversation(jid) {
  if (!conversations.has(jid)) {
    conversations.set(jid, { step: STEPS.WELCOME, data: {}, updatedAt: Date.now() });
  }
  return conversations.get(jid);
}

function setStep(jid, step) {
  const convo = getConversation(jid);
  convo.step = step;
  convo.updatedAt = Date.now();
  conversations.set(jid, convo);
  return convo;
}

function setField(jid, field, value) {
  const convo = getConversation(jid);
  convo.data[field] = value;
  convo.updatedAt = Date.now();
  conversations.set(jid, convo);
  return convo;
}

function resetConversation(jid) {
  conversations.set(jid, { step: STEPS.WELCOME, data: {}, updatedAt: Date.now() });
}

function registerPendingRequest(requestId, whatsappJid) {
  pendingRpaRequests.set(requestId, { whatsappJid, requestId, createdAt: Date.now() });
}

function popPendingRequest(requestId) {
  const entry = pendingRpaRequests.get(requestId);
  pendingRpaRequests.delete(requestId);
  return entry;
}

/**
 * Limpieza periódica de conversaciones/solicitudes abandonadas
 * (ej. usuario dejó el flujo a medias hace más de 30 minutos).
 */
function startStaleCleanupJob({ maxAgeMs = 30 * 60 * 1000, intervalMs = 5 * 60 * 1000 } = {}) {
  setInterval(() => {
    const now = Date.now();
    for (const [jid, convo] of conversations.entries()) {
      if (now - convo.updatedAt > maxAgeMs && convo.step !== STEPS.DONE) {
        conversations.delete(jid);
      }
    }
    for (const [reqId, req] of pendingRpaRequests.entries()) {
      if (now - req.createdAt > maxAgeMs) {
        pendingRpaRequests.delete(reqId);
      }
    }
  }, intervalMs).unref();
}

module.exports = {
  STEPS,
  getConversation,
  setStep,
  setField,
  resetConversation,
  registerPendingRequest,
  popPendingRequest,
  startStaleCleanupJob,
};
