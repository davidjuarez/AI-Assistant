# 🎮 WhatsApp Registration Bot — Integración RPA para Plataformas de Juegos

Chatbot de WhatsApp que guía a un usuario a través de un flujo conversacional
de registro (nombre, DNI, correo, teléfono), valida sus datos y dispara un
**bot RPA** (UiPath, Automation Anywhere o un script Selenium/Playwright)
para completar el alta en el sistema de la plataforma de juegos —
sin intervención humana.

> **Estado:** Listo para producción (con las recomendaciones de escalado
> indicadas en la sección [Notas de Producción](#-notas-de-producción)).

---

## 📑 Tabla de Contenidos

- [Arquitectura](#-arquitectura)
- [Diagrama de Flujo](#-diagrama-de-flujo)
- [Estructura del Proyecto](#-estructura-del-proyecto)
- [Requisitos Previos](#-requisitos-previos)
- [Instalación](#-instalación)
- [Configuración (.env)](#-configuración-env)
- [Ejecución](#-ejecución)
- [Contrato de Integración con el RPA](#-contrato-de-integración-con-el-rpa)
- [Seguridad](#-seguridad)
- [Notas de Producción](#-notas-de-producción)
- [Roadmap / Mejoras Sugeridas](#-roadmap--mejoras-sugeridas)
- [Licencia](#-licencia)

---

## 🏗 Arquitectura

El sistema se compone de **tres capas desacopladas**:

| Capa | Responsabilidad | Tecnología |
|---|---|---|
| **Interfaz conversacional** | Recibe/envía mensajes de WhatsApp | Node.js + [`@whiskeysockets/baileys`](https://github.com/WhiskeySockets/Baileys) |
| **Motor de conversación** | Máquina de estados, validaciones, orquestación | JS puro (sin dependencias externas) |
| **Middleware / API REST** | Traduce el registro confirmado en un payload JSON, lo envía al RPA y recibe su callback | Express.js |
| **Ejecución RPA** | Automatiza el alta real en la plataforma de juegos (fuera de este repo) | UiPath / Automation Anywhere / Selenium-Playwright |

Se eligió **Baileys** (conexión directa vía WhatsApp Web, self-hosted) sobre
gateways de pago como Twilio o Evolution API porque:

- No requiere aprobación de plantillas de Meta para un flujo conversacional libre.
- Cero costo por mensaje.
- El módulo `whatsapp/client.js` expone una interfaz mínima (`sendText`,
  `connectToWhatsApp`) que puede sustituirse por otro proveedor sin tocar el
  resto de la aplicación (patrón *adapter*).

---

## 🔄 Diagrama de Flujo

```mermaid
flowchart TD
    A([Usuario escribe al Bot]) --> B{"¿Existe conversación\nprevia activa?"}
    B -- No --> C[Enviar bienvenida\ny solicitar Nombre]
    B -- Sí --> D[Continuar en el paso actual]

    C --> E[Usuario envía Nombre]
    E --> F{"¿Formato válido?"}
    F -- No --> E2[Responder error\ny repetir pregunta]
    E2 --> E
    F -- Sí --> G[Solicitar DNI]

    G --> H[Usuario envía DNI]
    H --> I{"¿Formato válido?"}
    I -- No --> H2[Responder error]
    H2 --> H
    I -- Sí --> J[Solicitar Correo]

    J --> K[Usuario envía Correo]
    K --> L{"¿Formato válido?"}
    L -- No --> K2[Responder error]
    K2 --> K
    L -- Sí --> M[Solicitar Teléfono]

    M --> N[Usuario envía Teléfono]
    N --> O{"¿Formato válido?"}
    O -- No --> N2[Responder error]
    N2 --> N
    O -- Sí --> P[Mostrar resumen\ny pedir confirmación]

    P --> Q{"¿Usuario confirma?"}
    Q -- No --> C
    Q -- Sí --> R[POST al Middleware API]

    R --> S[Middleware construye\npayload JSON]
    S --> T[POST al Webhook RPA\nUiPath / AA / Selenium-Playwright]
    T --> U{"¿RPA responde\nsíncrono o async?"}

    U -- Síncrono --> V[Formatear resultado]
    U -- Asíncrono --> W["Bot responde: 'Procesando...'"]
    W --> X[RPA ejecuta el registro\nen la plataforma de juegos]
    X --> Y[RPA hace POST a\n/webhook/rpa-callback]
    Y --> V

    V --> Z{Estado del resultado}
    Z -- SUCCESS --> Z1["✅ Registro exitoso"]
    Z -- ALREADY_EXISTS --> Z2["ℹ️ Usuario ya existe"]
    Z -- FAILED --> Z3["❌ Falló el registro"]

    Z1 --> AA([Enviar mensaje final\npor WhatsApp])
    Z2 --> AA
    Z3 --> AA
```

---

## 📂 Estructura del Proyecto

```
whatsapp-registration-bot/
├── .env.example                  # Plantilla de variables de entorno
├── .gitignore
├── package.json
├── README.md
├── schema/
│   ├── rpa-payload.schema.json   # JSON Schema formal del payload al RPA
│   └── examples.md               # Ejemplos de request/response reales
└── src/
    ├── index.js                  # Bootstrap: arranca API + WhatsApp
    ├── config/
    │   └── env.js                 # Carga y valida variables de entorno
    ├── conversation/
    │   ├── stateManager.js        # Estado por usuario (máquina de estados)
    │   ├── flow.js                 # Lógica del flujo de registro
    │   └── validators.js           # Validaciones sintácticas de inputs
    ├── services/
    │   ├── rpaService.js           # Cliente HTTP hacia el webhook del RPA
    │   └── apiServer.js            # Servidor Express (recibe callback RPA)
    ├── whatsapp/
    │   ├── client.js                # Conexión Baileys (QR, sesión, envío)
    │   └── messageRouter.js         # Conecta WhatsApp <-> flow.js
    └── utils/
        └── logger.js                # Logger centralizado (pino)
```

---

## ✅ Requisitos Previos

- **Node.js** >= 18
- Un **número de WhatsApp dedicado** para el bot (recomendado: no usar tu número personal)
- Endpoint del bot RPA ya desplegado y accesible (UiPath Orchestrator, Automation Anywhere Control Room, o tu propio servidor Selenium/Playwright)
- (Opcional) `ngrok` o similar si tu RPA corre en otra red y necesita alcanzar tu `PUBLIC_CALLBACK_URL`

---

## 📦 Instalación

```bash
git clone https://github.com/tu-usuario/whatsapp-registration-bot.git
cd whatsapp-registration-bot
npm install
cp .env.example .env
```

---

## ⚙️ Configuración (.env)

Completa `.env` con tus valores reales:

```bash
PORT=3000
INTERNAL_API_TOKEN=un-token-largo-y-aleatorio

RPA_WEBHOOK_URL=https://tu-orquestador-rpa.com/trigger/registro
RPA_API_KEY=tu-api-key-del-orquestador
RPA_REQUEST_TIMEOUT_MS=10000
PUBLIC_CALLBACK_URL=https://tu-dominio-publico.com/webhook/rpa-callback

WHATSAPP_SESSION_DIR=./sessions/auth_info_baileys
WHATSAPP_BROWSER_NAME=Registro-Gaming-Bot

GAMING_PLATFORM_NAME=NovaPlay Gaming
LOG_LEVEL=info
```

> 🔐 **Nunca subas tu archivo `.env` al repositorio.** Ya está excluido en `.gitignore`.

---

## ▶️ Ejecución

```bash
# Desarrollo (con recarga automática)
npm run dev

# Producción
npm start
```

Al iniciar por primera vez:

1. Se imprimirá un **código QR** en la terminal.
2. Escanéalo desde WhatsApp en tu teléfono: `Ajustes > Dispositivos vinculados > Vincular un dispositivo`.
3. La sesión quedará persistida en `WHATSAPP_SESSION_DIR`; no necesitarás volver a escanear en próximos arranques (salvo que cierres sesión desde el teléfono).

---

## 🔌 Contrato de Integración con el RPA

El middleware envía un `POST` a `RPA_WEBHOOK_URL` con el payload descrito en
[`schema/rpa-payload.schema.json`](schema/rpa-payload.schema.json). Ver
ejemplos completos en [`schema/examples.md`](schema/examples.md).

**Resumen del contrato:**

1. **Chatbot → RPA** (`POST {RPA_WEBHOOK_URL}`): envía los datos del usuario + un `requestId` (UUID) + una `callbackUrl`.
2. **RPA → Chatbot** (`POST {PUBLIC_CALLBACK_URL}`, header `x-internal-token`): informa el resultado final:
   - `status: "SUCCESS"` → registro completado
   - `status: "ALREADY_EXISTS"` → el usuario ya tenía cuenta
   - `status: "FAILED"` → no se pudo completar el registro

El middleware soporta **ambos patrones**: si tu RPA es síncrono y devuelve
el resultado final en el mismo POST inicial, el bot responde de inmediato;
si es asíncrono, el bot avisa "procesando" y responde cuando llega el callback.

---

## 🔒 Seguridad

- **Sin llaves en duro:** todas las credenciales (`RPA_API_KEY`, `INTERNAL_API_TOKEN`) se cargan vía `.env` y se validan al arrancar (`src/config/env.js`); la app falla rápido si falta alguna.
- **Autenticación del callback:** el endpoint `/webhook/rpa-callback` exige el header `x-internal-token`, comparado contra `INTERNAL_API_TOKEN`. Cualquier llamada sin el token correcto recibe `401`.
- **Autenticación saliente al RPA:** cada request al webhook del RPA incluye `Authorization: Bearer {RPA_API_KEY}`.
- **Validación de entrada:** todos los campos del usuario se validan sintácticamente antes de ser enviados (`conversation/validators.js`) y el servidor Express limita el tamaño del body (`256kb`) para mitigar payloads abusivos.
- **Sesión de WhatsApp aislada:** las credenciales de sesión de Baileys se guardan en `WHATSAPP_SESSION_DIR`, excluido del control de versiones.

---

## 🚀 Notas de Producción

Este proyecto está listo para ejecutarse, pero considera lo siguiente al
escalar más allá de un piloto:

- **Estado en memoria → Redis:** `conversation/stateManager.js` usa `Map` en memoria. Para múltiples instancias o alta concurrencia, migra el estado a Redis con TTL.
- **Colas para el envío al RPA:** si el volumen de registros es alto, encola las solicitudes (ej. BullMQ/RabbitMQ) en vez de llamar al RPA de forma directa y síncrona desde el request HTTP.
- **Observabilidad:** integra el logger (`pino`) con un colector centralizado (Datadog, Grafana Loki, CloudWatch) y agrega métricas de tasa de éxito/fallo del RPA.
- **Reintentos:** agrega una política de reintentos con backoff exponencial en `rpaService.js` para fallos transitorios de red.
- **Números verificados / WhatsApp Business API:** para volúmenes altos o requisitos de cumplimiento de Meta, evalúa migrar `whatsapp/client.js` a la Cloud API oficial de WhatsApp Business.

---

## 🗺 Roadmap / Mejoras Sugeridas

- [ ] Persistencia de conversaciones en Redis/PostgreSQL
- [ ] Panel de administración para monitorear registros en curso
- [ ] Soporte multi-idioma
- [ ] Rate limiting por número de teléfono
- [ ] Tests automatizados (Jest) para `validators.js` y `flow.js`

---

## 📄 Licencia

MIT — libre para uso comercial y personal. Ver [`LICENSE`](LICENSE) si se incluye en el repositorio.
