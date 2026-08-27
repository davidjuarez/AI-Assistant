/**
 * whatsapp/messageRouter.js
 * -----------------------------------------------------------------------
 * Capa de "pegamento" entre el transporte (WhatsApp) y la lógica pura
 * del flujo de conversación (conversation/flow.js). También expone la
 * función usada por el servidor HTTP para notificarle al usuario el
 * resultado final que envía el RPA de forma asíncrona.
 * -----------------------------------------------------------------------
 */

const whatsappClient = require('./client');
const { handleIncomingMessage, formatRpaResultMessage } = require('../conversation/flow');
const { setStep, STEPS } = require('../conversation/stateManager');
const logger = require('../utils/logger');

/** Callback registrado en whatsappClient.connectToWhatsApp(...) */
async function onIncomingMessage(jid, text) {
  logger.debug({ jid, text }, '[Router] Mensaje entrante');

  const replies = await handleIncomingMessage(jid, text);

  for (const reply of replies) {
    // Pausa breve entre mensajes múltiples para que se sientan naturales
    // y respeten el orden de lectura en el chat.
    // eslint-disable-next-line no-await-in-loop
    await whatsappClient.sendText(jid, reply);
  }
}

/**
 * Invocado por services/apiServer.js cuando el RPA hace el callback
 * asíncrono con el resultado final del registro.
 */
async function notifyUserOfRpaResult(jid, rpaResult) {
  setStep(jid, STEPS.DONE);
  const message = formatRpaResultMessage(rpaResult);
  await whatsappClient.sendText(jid, message);
}

module.exports = {
  onIncomingMessage,
  notifyUserOfRpaResult,
};
