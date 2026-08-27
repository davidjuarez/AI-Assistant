/**
 * conversation/flow.js
 * -----------------------------------------------------------------------
 * Máquina de estados del flujo de registro. Recibe el mensaje entrante
 * de un usuario + su estado actual, y retorna el/los mensaje(s) de
 * respuesta junto con el nuevo estado.
 *
 * Este módulo NO conoce nada de WhatsApp ni de HTTP: es puro y testeable.
 * whatsapp/messageRouter.js es quien lo conecta con el mundo exterior.
 * -----------------------------------------------------------------------
 */

const {
  STEPS,
  getConversation,
  setStep,
  setField,
  resetConversation,
  registerPendingRequest,
} = require('./stateManager');
const {
  validateFullName,
  validateDocumentId,
  validateEmail,
  validatePhone,
  parseYesNo,
} = require('./validators');
const rpaService = require('../services/rpaService');
const logger = require('../utils/logger');
const env = require('../config/env');

const RESET_COMMANDS = ['reiniciar', 'cancelar', 'salir', 'menu', 'menú'];

/**
 * Punto de entrada principal: procesa un mensaje entrante y devuelve
 * un arreglo de strings (uno o más mensajes) a enviar como respuesta.
 *
 * @param {string} jid - Identificador de WhatsApp del usuario (ej. 5219...@s.whatsapp.net)
 * @param {string} text - Texto del mensaje entrante
 * @returns {Promise<string[]>}
 */
async function handleIncomingMessage(jid, text) {
  const normalizedText = (text || '').trim();
  const convo = getConversation(jid);

  if (RESET_COMMANDS.includes(normalizedText.toLowerCase()) && convo.step !== STEPS.PROCESSING) {
    resetConversation(jid);
    return startFlow(jid);
  }

  switch (convo.step) {
    case STEPS.WELCOME:
      return startFlow(jid);

    case STEPS.ASK_NAME:
      return handleName(jid, normalizedText);

    case STEPS.ASK_DNI:
      return handleDocumentId(jid, normalizedText);

    case STEPS.ASK_EMAIL:
      return handleEmail(jid, normalizedText);

    case STEPS.ASK_PHONE:
      return handlePhone(jid, normalizedText);

    case STEPS.CONFIRM:
      return handleConfirmation(jid, normalizedText);

    case STEPS.PROCESSING:
      return [
        '⏳ Tu registro ya está en proceso. En cuanto tengamos el resultado, te lo enviaremos por aquí.',
      ];

    case STEPS.DONE:
      return handlePostRegistrationMessage(jid, normalizedText);

    default:
      resetConversation(jid);
      return startFlow(jid);
  }
}

function startFlow(jid) {
  setStep(jid, STEPS.ASK_NAME);
  return [
    `👋 ¡Hola! Bienvenido/a al registro de *${env.business.platformName}*.\n` +
      'Voy a pedirte algunos datos para crear tu cuenta. En cualquier momento puedes escribir *"cancelar"* para reiniciar.',
    '📝 Para empezar, ¿cuál es tu *nombre completo*?',
  ];
}

function handleName(jid, text) {
  const result = validateFullName(text);
  if (!result.valid) return [result.error];

  setField(jid, 'fullName', result.value);
  setStep(jid, STEPS.ASK_DNI);
  return [`Gracias, *${result.value}* 🙌\n\nAhora indícame tu *número de documento de identidad (DNI)*.`];
}

function handleDocumentId(jid, text) {
  const result = validateDocumentId(text);
  if (!result.valid) return [result.error];

  setField(jid, 'documentId', result.value);
  setStep(jid, STEPS.ASK_EMAIL);
  return ['📧 Perfecto. Ahora, ¿cuál es tu *correo electrónico*?'];
}

function handleEmail(jid, text) {
  const result = validateEmail(text);
  if (!result.valid) return [result.error];

  setField(jid, 'email', result.value);
  setStep(jid, STEPS.ASK_PHONE);
  return ['📱 Por último, indícame tu *número de teléfono* (con código de país). Ej: +51987654321'];
}

function handlePhone(jid, text) {
  const result = validatePhone(text);
  if (!result.valid) return [result.error];

  setField(jid, 'phone', result.value);
  setStep(jid, STEPS.CONFIRM);

  const { data } = getConversation(jid);
  return [buildConfirmationSummary(data)];
}

function buildConfirmationSummary(data) {
  return (
    '📋 *Por favor confirma tus datos:*\n\n' +
    `👤 Nombre: ${data.fullName}\n` +
    `🪪 DNI: ${data.documentId}\n` +
    `📧 Correo: ${data.email}\n` +
    `📱 Teléfono: ${data.phone}\n\n` +
    '¿Los datos son correctos? Responde *"si"* para confirmar o *"no"* para cancelar y volver a empezar.'
  );
}

async function handleConfirmation(jid, text) {
  const answer = parseYesNo(text);

  if (answer === null) {
    return ['❓ No entendí tu respuesta. Escribe *"si"* para confirmar o *"no"* para cancelar.'];
  }

  if (answer === 'no') {
    resetConversation(jid);
    return ['🔄 Sin problema, cancelé el registro. Empecemos de nuevo.', ...startFlow(jid)];
  }

  // answer === 'yes' -> enviar al RPA
  setStep(jid, STEPS.PROCESSING);
  const { data } = getConversation(jid);

  const rpaResponse = await rpaService.submitRegistration({ ...data, whatsappJid: jid });
  registerPendingRequest(rpaResponse.requestId, jid);

  if (rpaResponse.syncResult) {
    // El RPA respondió de forma síncrona con el resultado final.
    setStep(jid, STEPS.DONE);
    return [formatRpaResultMessage(rpaResponse.syncResult)];
  }

  // El RPA es asíncrono: el resultado llegará luego vía /webhook/rpa-callback
  // (ver whatsapp/messageRouter.js -> sendRpaResultToUser).
  return [
    '🚀 ¡Listo! Envié tus datos al sistema de registro.\n' +
      'Esto puede tardar unos minutos. Te avisaré por este mismo chat en cuanto tengamos una respuesta ✅',
  ];
}

function handlePostRegistrationMessage(jid, text) {
  if (RESET_COMMANDS.includes(text.toLowerCase())) {
    resetConversation(jid);
    return startFlow(jid);
  }
  return [
    'Tu registro ya fue procesado. Si deseas iniciar un nuevo registro, escribe *"reiniciar"*.',
  ];
}

/** Usado por services/apiServer.js cuando llega el callback asíncrono del RPA. */
function formatRpaResultMessage(result) {
  const icons = { SUCCESS: '✅', FAILED: '❌', ALREADY_EXISTS: 'ℹ️' };
  const icon = icons[result.status] || 'ℹ️';

  let extra = '';
  if (result.status === 'SUCCESS' && result.data?.userId) {
    extra = `\n🆔 ID de usuario: ${result.data.userId}`;
  }

  return `${icon} *${statusTitle(result.status)}*\n${result.message}${extra}`;
}

function statusTitle(status) {
  switch (status) {
    case 'SUCCESS':
      return 'Registro exitoso';
    case 'ALREADY_EXISTS':
      return 'Usuario ya registrado';
    default:
      return 'No se pudo completar el registro';
  }
}

module.exports = {
  handleIncomingMessage,
  formatRpaResultMessage,
};
