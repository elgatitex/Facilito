# SPEC.md — La Correspondencia de Santa

## Objetivo
Construir y publicar en Google Cloud Run la aplicación web **"La Correspondencia de Santa"** (entrega final v3), donde cada visitante redacta una carta al Polo Norte, interactúa con un sobre plegable en CSS 3D + SVG, persiste su registro privado en **Cloud Firestore** sin duplicados y recibe una postal personalizada generada por **Gemini** mediante `@google/genai` (Vertex AI).

## Stack técnico
- **Framework:** Next.js 16.5.2 (App Router, `output: "standalone"`)
- **Lenguaje:** TypeScript (`strict: true`)
- **Base de datos:** Cloud Firestore (edición Standard, modo Native, base `(default)`, colección `cartas`)
- **IA / SDK:** `@google/genai` (`vertexai: true`, `gemini-3.8-flash` en `global`, `ThinkingLevel.LOW`, `maxOutputTokens: 1024`, timeout 25 s)
- **Estilos e interacción:** Tailwind CSS v4, CSS 3D (`EnvelopeStage`), SVG propios y Google Fonts (`Playfair Display`, `Plus Jakarta Sans`, `Caveat`)
- **Runtime / Infraestructura:** Node.js 24 (`node:24-alpine` en `Dockerfile` multi-etapa, puerto `8080`) sobre Google Cloud Run (`--min=0 --max=2 --memory=512Mi`)

## Decisiones clave de arquitectura
- **Privacidad por sesión sin cuentas:** cookie `santa_session` (`HttpOnly; SameSite=Lax; Secure` en HTTPS) con token criptográfico opaco. Cada visitante solo lista, consulta y reintenta sus propias cartas (`where("sessionId", "==", sessionId)` sin índice compuesto).
- **Idempotencia y recuperación atómica:** el cliente envía un `clientRequestId` (UUID); el ID de documento en Firestore es `SHA-256(sessionId:clientRequestId)` creado con `docRef.create(...)` **antes** de invocar a Gemini. Doble clic o reintento no duplica cartas ni llamadas. Si Gemini falla tras guardar, la carta queda en `reply_failed` y se recupera mediante `POST /api/carta/[id]/reintentar`.
- **Seguridad:** cero API Keys, cero Project IDs hardcodeados en código (`process.env.GOOGLE_CLOUD_PROJECT`), sin logs del contenido de cartas, validación de `Origin`/`Sec-Fetch-Site` y `Content-Type: application/json` en `POST`, cabeceras HTTP de seguridad (`Strict-Transport-Security`, `Content-Security-Policy`, `nosniff`, `DENY`, `strict-origin-when-cross-origin`, `poweredByHeader: false`), rate limiting dual por IP hasheada + sesión (ráfaga y tope horario) y renderizado estricto en texto plano.
- **UI desacoplada del backend:** `EnvelopeStage` solo consume el estado real de la carta (`borrador`, `enviando`, `guardada`, `respondida`, `error_guardado`, `error_respuesta`), sin temporizadores falsos y respetando `prefers-reduced-motion`.

## Variables de entorno requeridas
Ver `.env.example` (sin valores privados ni secretos).

## Cómo probar y desplegar
```bash
npm install
npm test
npm run lint
npm run build
```

Despliegue en Cloud Run (requiere `GOOGLE_CLOUD_PROJECT` y roles `roles/aiplatform.user` y `roles/datastore.user` en la cuenta de servicio del servicio):
```bash
gcloud run deploy correspondencia-santa --source . --project=<TU-PROJECT-ID> --region=us-central1 --allow-unauthenticated --min=0 --max=2 --memory=512Mi --update-env-vars=GOOGLE_CLOUD_PROJECT=<TU-PROJECT-ID> --quiet
```
