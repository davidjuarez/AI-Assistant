# Ejemplos de Payloads

## 1. Solicitud del Chatbot → RPA
`POST {RPA_WEBHOOK_URL}`
`Authorization: Bearer <RPA_API_KEY>`

```json
{
  "requestId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "timestamp": "2026-08-25T14:32:10.123Z",
  "source": "whatsapp-bot",
  "callbackUrl": "http://localhost:3000/webhook/rpa-callback",
  "platform": "NovaPlay Gaming",
  "user": {
    "fullName": "Juan Carlos Pérez Gómez",
    "documentId": "45678912",
    "email": "juan.perez@example.com",
    "phone": "+51987654321"
  },
  "metadata": {
    "whatsappJid": "51987654321@s.whatsapp.net",
    "channel": "whatsapp"
  }
}
```

## 2. ACK inmediato del RPA (patrón asíncrono)
El RPA responde de inmediato solo para confirmar que encoló el job. El
resultado real llega después vía callback (punto 3).

```json
{
  "requestId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "status": "QUEUED",
  "message": "Job encolado en el orquestador RPA."
}
```

## 3. Callback final del RPA → Chatbot
`POST {PUBLIC_CALLBACK_URL}` (por defecto `/webhook/rpa-callback`)
`x-internal-token: <INTERNAL_API_TOKEN>`

### Caso: Registro exitoso
```json
{
  "requestId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "status": "SUCCESS",
  "message": "Cuenta creada correctamente en la plataforma.",
  "data": {
    "userId": "NP-00123456"
  }
}
```

### Caso: Usuario ya existente
```json
{
  "requestId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "status": "ALREADY_EXISTS",
  "message": "Ya existe una cuenta asociada a este documento de identidad."
}
```

### Caso: Fallo en el proceso
```json
{
  "requestId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "status": "FAILED",
  "message": "El portal de la plataforma no respondió durante el registro automatizado."
}
```

## 4. Alternativa: RPA síncrono
Si tu integración RPA responde el resultado final en el mismo POST inicial
(sin usar callback), basta con que el `status` del punto 1 sea directamente
`SUCCESS`, `FAILED` o `ALREADY_EXISTS`. El middleware lo detecta
automáticamente (`rpaService.js -> isFinalResult`) y responde al usuario sin
esperar ningún callback adicional.
