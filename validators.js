/**
 * conversation/validators.js
 * -----------------------------------------------------------------------
 * Validaciones sintácticas (no de negocio) de cada campo solicitado
 * durante el flujo de registro. Cada validador retorna:
 *   { valid: boolean, value?: string, error?: string }
 *
 * "value" es la versión normalizada/saneada del input (trim, formato,
 * mayúsculas donde aplique) que debe usarse en vez del texto crudo.
 * -----------------------------------------------------------------------
 */

const validator = require('validator');

/** Nombre completo: al menos nombre + apellido, solo letras/espacios/acentos. */
function validateFullName(rawInput) {
  const value = (rawInput || '').trim().replace(/\s+/g, ' ');
  const nameRegex = /^[a-zA-ZÀ-ÿ\u00f1\u00d1'’.\- ]{5,80}$/;

  if (!nameRegex.test(value)) {
    return {
      valid: false,
      error:
        '❌ El nombre solo puede contener letras y espacios, y debe tener entre 5 y 80 caracteres. ' +
        'Ejemplo: _Juan Carlos Pérez Gómez_',
    };
  }

  const words = value.split(' ').filter(Boolean);
  if (words.length < 2) {
    return {
      valid: false,
      error: '❌ Por favor ingresa tu *nombre y apellido* completos.',
    };
  }

  return { valid: true, value };
}

/**
 * Documento de identidad (DNI). Configurado por defecto para un formato
 * numérico de 7 a 10 dígitos (ajustar MIN/MAX según el país de operación).
 */
function validateDocumentId(rawInput) {
  const value = (rawInput || '').trim().replace(/[.\-\s]/g, '');
  const MIN_LEN = 7;
  const MAX_LEN = 10;

  if (!/^\d+$/.test(value)) {
    return {
      valid: false,
      error: '❌ El documento de identidad debe contener solo números (sin puntos ni guiones).',
    };
  }

  if (value.length < MIN_LEN || value.length > MAX_LEN) {
    return {
      valid: false,
      error: `❌ El documento debe tener entre ${MIN_LEN} y ${MAX_LEN} dígitos. Recibí ${value.length}.`,
    };
  }

  return { valid: true, value };
}

/** Correo electrónico: validación RFC-compliant vía librería "validator". */
function validateEmail(rawInput) {
  const value = (rawInput || '').trim().toLowerCase();

  if (!validator.isEmail(value)) {
    return {
      valid: false,
      error: '❌ Ese correo no parece válido. Ejemplo: _nombre@dominio.com_',
    };
  }

  return { valid: true, value };
}

/**
 * Teléfono de contacto. Acepta formatos con o sin "+", espacios o guiones,
 * y lo normaliza a formato E.164 simplificado (solo dígitos, con "+").
 */
function validatePhone(rawInput) {
  const cleaned = (rawInput || '').trim().replace(/[\s\-()]/g, '');

  if (!validator.isMobilePhone(cleaned, 'any', { strictMode: false })) {
    return {
      valid: false,
      error:
        '❌ El teléfono no es válido. Inclúyelo con código de país. Ejemplo: _+51987654321_',
    };
  }

  const normalized = cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
  return { valid: true, value: normalized };
}

/** Confirmación tipo sí/no, tolerante a variantes comunes en español. */
function parseYesNo(rawInput) {
  const value = (rawInput || '').trim().toLowerCase();
  const yes = ['si', 'sí', 's', 'yes', 'confirmar', 'confirmo', '1', '✅'];
  const no = ['no', 'n', 'cancelar', 'cancel', '2', '❌'];

  if (yes.includes(value)) return 'yes';
  if (no.includes(value)) return 'no';
  return null;
}

module.exports = {
  validateFullName,
  validateDocumentId,
  validateEmail,
  validatePhone,
  parseYesNo,
};
