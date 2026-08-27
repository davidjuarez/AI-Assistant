/**
 * config/env.js
 * -----------------------------------------------------------------------
 * Punto único de acceso a la configuración del sistema.
 * - Carga variables desde .env (dotenv)
 * - Valida que las variables críticas existan antes de arrancar
 * - Exporta un objeto de configuración inmutable y tipado "a mano"
 *
 * Nunca se deben leer process.env.* fuera de este archivo: así se evita
 * tener llaves/tokens dispersos por el código y se centraliza la validación.
 * -----------------------------------------------------------------------
 */

require('dotenv').config();

const REQUIRED_VARS = [
  'RPA_WEBHOOK_URL',
  'RPA_API_KEY',
  'INTERNAL_API_TOKEN',
];

function assertRequiredEnv() {
  const missing = REQUIRED_VARS.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    // Fallamos rápido y explícito: preferible a un error críptico en runtime.
    // eslint-disable-next-line no-console
    console.error(
      `[CONFIG] Faltan variables de entorno obligatorias: ${missing.join(', ')}\n` +
        'Copia .env.example a .env y complétalas antes de iniciar el bot.'
    );
    process.exit(1);
  }
}

assertRequiredEnv();

const env = Object.freeze({
  server: {
    port: Number(process.env.PORT) || 3000,
    internalApiToken: process.env.INTERNAL_API_TOKEN,
  },
  rpa: {
    webhookUrl: process.env.RPA_WEBHOOK_URL,
    apiKey: process.env.RPA_API_KEY,
    timeoutMs: Number(process.env.RPA_REQUEST_TIMEOUT_MS) || 10000,
    publicCallbackUrl:
      process.env.PUBLIC_CALLBACK_URL || 'http://localhost:3000/webhook/rpa-callback',
  },
  whatsapp: {
    sessionDir: process.env.WHATSAPP_SESSION_DIR || './sessions/auth_info_baileys',
    browserName: process.env.WHATSAPP_BROWSER_NAME || 'Registro-Gaming-Bot',
  },
  business: {
    platformName: process.env.GAMING_PLATFORM_NAME || 'Gaming Platform',
  },
  logLevel: process.env.LOG_LEVEL || 'info',
});

module.exports = env;
