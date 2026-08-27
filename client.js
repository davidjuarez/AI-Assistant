/**
 * whatsapp/client.js
 * -----------------------------------------------------------------------
 * Inicializa la conexión con WhatsApp Web usando Baileys, persiste la
 * sesión en disco (multi-file auth state) y expone un socket reutilizable
 * para enviar mensajes desde el resto de la aplicación.
 *
 * Elegido sobre Twilio/Evolution API por ser 100% self-hosted, sin costo
 * por mensaje y sin depender de aprobación de plantillas de Meta para un
 * flujo conversacional simple como este. Para un despliegue empresarial
 * con altos volúmenes o necesidad de números verificados oficialmente,
 * considera migrar a la API oficial de WhatsApp Business (Cloud API) o a
 * un gateway como Evolution API / Twilio; la interfaz `sendText` de este
 * módulo fue diseñada para poder sustituirse sin tocar el resto del código.
 * -----------------------------------------------------------------------
 */

const {
  default: makeWASocket,
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
} = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const qrcode = require('qrcode-terminal');
const env = require('../config/env');
const logger = require('../utils/logger');

let sock = null;

/**
 * Inicia (o reinicia tras un corte) la conexión con WhatsApp.
 * @param {(jid: string, text: string) => void} onMessage - callback invocado por cada mensaje entrante de texto
 */
async function connectToWhatsApp(onMessage) {
  const { state, saveCreds } = await useMultiFileAuthState(env.whatsapp.sessionDir);
  const { version } = await fetchLatestBaileysVersion();

  sock = makeWASocket({
    version,
    auth: state,
    browser: [env.whatsapp.browserName, 'Chrome', '1.0.0'],
    printQRInTerminal: false, // manejamos el QR manualmente para loggear con estilo propio
    logger: require('pino')({ level: 'silent' }), // silenciamos el logger interno de Baileys
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      logger.info('[WhatsApp] Escanea este código QR con tu teléfono:');
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'close') {
      const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

      logger.warn(
        { statusCode, shouldReconnect },
        '[WhatsApp] Conexión cerrada'
      );

      if (shouldReconnect) {
        connectToWhatsApp(onMessage);
      } else {
        logger.error(
          '[WhatsApp] Sesión cerrada (logout). Borra la carpeta de sesión y vuelve a escanear el QR.'
        );
      }
    } else if (connection === 'open') {
      logger.info('[WhatsApp] ✅ Conexión establecida correctamente.');
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const msg of messages) {
      if (!msg.message || msg.key.fromMe) continue;

      const jid = msg.key.remoteJid;
      const isGroup = jid?.endsWith('@g.us');
      if (isGroup) continue; // el bot solo atiende chats individuales

      const text = extractTextFromMessage(msg);
      if (text === null) continue;

      try {
        await onMessage(jid, text);
      } catch (error) {
        logger.error({ err: error.message, jid }, '[WhatsApp] Error procesando mensaje entrante');
      }
    }
  });

  return sock;
}

function extractTextFromMessage(msg) {
  const m = msg.message;
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.buttonsResponseMessage?.selectedDisplayText ||
    m.listResponseMessage?.title ||
    null
  );
}

/** Envía un mensaje de texto plano a un JID de WhatsApp. */
async function sendText(jid, text) {
  if (!sock) {
    throw new Error('El socket de WhatsApp aún no está inicializado.');
  }
  await sock.sendMessage(jid, { text });
}

function getSocket() {
  return sock;
}

module.exports = {
  connectToWhatsApp,
  sendText,
  getSocket,
};
