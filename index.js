/**
 * index.js
 * -----------------------------------------------------------------------
 * Bootstrap de la aplicación:
 *   1) Levanta el servidor HTTP interno (recibe callbacks del RPA)
 *   2) Conecta el cliente de WhatsApp (Baileys)
 *   3) Conecta ambos mundos a través de whatsapp/messageRouter.js
 *
 * Ejecutar con: npm start
 * -----------------------------------------------------------------------
 */

const env = require('./config/env');
const logger = require('./utils/logger');
const { connectToWhatsApp } = require('./whatsapp/client');
const { onIncomingMessage, notifyUserOfRpaResult } = require('./whatsapp/messageRouter');
const { createApiServer, startApiServer } = require('./services/apiServer');
const { startStaleCleanupJob } = require('./conversation/stateManager');

async function bootstrap() {
  logger.info('🚀 Iniciando WhatsApp Registration Bot...');

  // 1) Servidor HTTP interno (callback del RPA)
  const app = createApiServer({ notifyUserOfRpaResult });
  const httpServer = startApiServer(app);

  // 2) Limpieza periódica de conversaciones/solicitudes abandonadas
  startStaleCleanupJob();

  // 3) Cliente de WhatsApp
  await connectToWhatsApp(onIncomingMessage);

  logger.info(
    `✅ Bot listo. Plataforma: "${env.business.platformName}" | Puerto API: ${env.server.port}`
  );

  setupGracefulShutdown(httpServer);
}

function setupGracefulShutdown(httpServer) {
  const shutdown = (signal) => {
    logger.warn(`[Shutdown] Señal recibida: ${signal}. Cerrando servicios...`);
    httpServer.close(() => {
      logger.info('[Shutdown] Servidor HTTP cerrado. Adiós 👋');
      process.exit(0);
    });

    // Failsafe: si algo no cierra a tiempo, forzamos salida.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((error) => {
  logger.fatal({ err: error.message, stack: error.stack }, '❌ Error fatal al iniciar el bot');
  process.exit(1);
});
