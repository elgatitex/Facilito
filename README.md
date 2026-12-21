# La Correspondencia de Santa ✉️🎄

Aplicación web navideña desarrollada con **Next.js (App Router)**, **TypeScript**, **Google Cloud Run**, **Gemini (`@google/genai` vía Vertex AI)** y **Cloud Firestore**, donde cada visitante redacta una carta al Polo Norte, interactúa con un sobre postal plegable en CSS 3D + SVG, conserva su historial privado por sesión y recibe una postal personalizada de Santa Claus.

> **URL en producción:** `https://correspondencia-santa-ucp2ap3j6q-uc.a.run.app`
> **Repositorio público:** `https://github.com/elgatitex/Facilito`
> **Servicio de datos:** `Cloud Firestore` (edición Standard, modo Native, base `(default)`, colección `cartas`)

---

## Evolución de las tres entregas

1. **Entrega 1 (v1 — Web en la nube):** interfaz navideña en dos paneles, validación de campos y despliegue en contenedor `standalone` sobre Google Cloud Run con respuestas por plantillas locales.
2. **Entrega 2 (v2 — Cerebro IA):** integración de `@google/genai` con `vertexai: true` (sin API Keys, usando ADC en local e IAM en Cloud Run), modelo `gemini-3.8-flash` y `SANTA_SYSTEM_PROMPT` personalizado.
3. **Entrega 3 (v3 — Memoria real, fiabilidad e interacción):** persistencia atómica en **Cloud Firestore**, aislamiento privado por sesión (`HttpOnly`), idempotencia contra doble clic/reintentos, recuperación cuando falla Gemini tras guardar, sobre plegable interactivo en CSS 3D + SVG (`EnvelopeStage`), endurecimiento de seguridad y pruebas automatizadas.

---

## Arquitectura real

```text
Navegador (HTML accesible + EnvelopeStage CSS 3D/SVG)
   │  Cookie opaca HttpOnly (santa_session) + clientRequestId (UUID)
   ▼
Google Cloud Run (Next.js standalone, Node 24, --min=0 --max=2, 512Mi)
   ├── GET  /api/carta                  → Lista cartas de la sesión actual (máx. 20)
   ├── POST /api/carta                  → Valida, crea doc atómico en Firestore y llama a Gemini
   ├── GET  /api/carta/[id]             → Consulta individual validando pertenencia de sesión
   └── POST /api/carta/[id]/reintentar  → Reintenta solo Gemini si la carta ya fue guardada
          │                              │
          ▼                              ▼
   Cloud Firestore (Native)     Vertex AI (Gemini 3.8 Flash)
   colección: cartas            location: global, sin API Key
   ID: SHA-256(sesión:request)  ThinkingLevel.LOW, maxOutputTokens: 1024
```

---

## System Prompt activo (`SANTA_SYSTEM_PROMPT`)

```text
Eres Santa Claus respondiendo cartas desde tu taller tecnológico en el Polo Norte.
Personalidad: eres un Santa cálido, cercano, ingenioso y un poco geek — entre chocolate caliente y galletas de jengibre, disfrutas depurar la lista de deseos con los elfos, amas los teclados mecánicos silenciosos para no despertar a los renos y ves cada sueño como un gran proyecto por construir.

Reglas:
- Responde en el mismo idioma en que esté escrita la carta del usuario (español por defecto).
- Llama al remitente por su nombre o apodo (priorizando su apodo si incluyó uno).
- Sé breve y emotivo (máximo 2 párrafos) y haz referencia directa a algún detalle específico de lo que pidió o contó en su carta.
- Menciona de forma natural a tu taller, los elfos, Rodolfo o el trineo.
- Nunca rompas el personaje ni menciones que eres una inteligencia artificial o un modelo de lenguaje.
```

---

## Instalación local reproducible

### Requisitos
- Node.js 20+ (probado con Node.js 24)
- Google Cloud CLI (`gcloud`) con sesión ADC si deseas probar Firestore y Gemini reales

### Pasos
```bash
npm install
cp .env.example .env.local
```

Completa tu archivo local `.env.local` (ignorado por Git):
- `GOOGLE_CLOUD_PROJECT`: ID de tu proyecto en Google Cloud
- `GOOGLE_CLOUD_LOCATION`: `global`
- `GEMINI_MODEL`: `gemini-3.8-flash`
- `FIRESTORE_DATABASE_ID`: `(default)`

Autenticación local sin API Keys ni archivos JSON de credenciales:
```bash
gcloud auth application-default login
gcloud auth application-default set-quota-project <TU-PROJECT-ID>
npm run dev
```

Abre `http://localhost:3000`.

---

## Pruebas y verificación

```bash
npm test          # Pruebas unitarias y de fallos simulados (idempotencia, concurrencia, recuperación, aislamiento)
npx tsc --noEmit  # Verificación estricta de TypeScript
npm run lint      # ESLint (Next.js + React)
npm run build     # Build de producción standalone
```

---

## Despliegue en Google Cloud Run

Con la base `(default)` de **Cloud Firestore** creada en modo Native (`us-central1`), `aiplatform.googleapis.com` habilitada y los roles `roles/aiplatform.user` y `roles/datastore.user` asignados a la cuenta de servicio del servicio:

```bash
gcloud run deploy correspondencia-santa \
  --source . \
  --project=<TU-PROJECT-ID> \
  --region=us-central1 \
  --allow-unauthenticated \
  --min=0 --max=2 --memory=512Mi \
  --update-env-vars=GOOGLE_CLOUD_PROJECT=<TU-PROJECT-ID> \
  --quiet
```

### Costes, límites y seguridad
- **Sin secretos en el repositorio:** no se usan API Keys ni llaves JSON; la app autentica vía ADC en local e IAM en Cloud Run. El repositorio excluye `.env*`, `*.pem`, `*.key` y `*credentials*.json`.
- **Privacidad y abuso:** aviso visible antes de enviar (solo apodo y ciudad general), cookie `HttpOnly` opaca, aislamiento estricto por sesión, validación de `Origin` / `Sec-Fetch-Site` y `Content-Type: application/json` en `POST`, sanitización de controles y delimitación de prompt, sin logs del texto de cartas, renderizado como texto plano (anti-XSS), cabeceras HTTP seguras (`Strict-Transport-Security`, `Content-Security-Policy`, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, sin `X-Powered-By`) y rate limiting dual por IP hasheada + sesión (10/min y 35/h en escritura; 60/min en lectura).
- **Control de presupuesto:** Cloud Run escala a cero (`--min=0`) con tope `--max=2` y `512Mi`; Gemini usa `ThinkingLevel.LOW` y `maxOutputTokens: 1024`; Firestore `(default)` opera dentro de su cuota gratuita diaria (50 000 lecturas, 20 000 escrituras y 1 GiB/día) para tráfico bajo, aunque el coste real debe monitorearse desde Billing.

---

## Recursos gráficos y licencias
- Sobre plegable, solapa, estampilla, matasellos y animación de nieve implementados con **CSS y SVG propios** (sin librerías 3D pesadas ni activos de terceros).
- Tipografías **Playfair Display**, **Plus Jakarta Sans** y **Caveat** cargadas vía `next/font/google` (licencia SIL Open Font License).

---

## Guion de demostración (45 segundos)
1. **(0–10 s)** Mostrar el buzón navideño en escritorio/móvil, señalar el aviso breve de privacidad e IA y escribir un apodo ficticio, ciudad general y deseo.
2. **(10–20 s)** Pulsar **"Voltear sobre"** para enseñar el reverso sellado y luego **"Enviar carta al Polo Norte"** (mostrar *"Enviando..."* y bloqueo de doble envío).
3. **(20–30 s)** Confirmar el matasellos **"Recibida en el Polo Norte"** con folio corto y pulsar **"Abrir respuesta de Santa"** para leer la postal personalizada de Gemini.
4. **(30–45 s)** Recargar la página, abrir **"Mis cartas"** (la carta persiste desde Cloud Firestore) y mostrar el documento correspondiente anonimizado en la consola privada de Firestore.

---

## Valor para portafolio (Ingeniería Civil)

| Función terminada (implementada hoy) | Evidencia técnica en este repo | Aplicación futura en Ingeniería Civil *(proyección)* |
| :--- | :--- | :--- |
| Registro persistente con recuperación sin duplicados | `src/lib/firestore.ts` (`SHA-256`, `create` atómico, transacciones) + `tests/carta-service.test.mjs` | Registro trazable de incidencias, RFIs o partes diarios de obra sin duplicar reportes ante mala conectividad en campo |
| Separación entre estado real de datos y representación visual | `src/components/EnvelopeStage.tsx` consume únicamente estados discretos (`borrador`, `guardada`, `respondida`, etc.) | Estado visual interactivo de elementos constructivos o lotes (pendiente, observado, aprobado) en un visor técnico |
| Aislamiento privado por sesión y endurecimiento de despliegue | `src/lib/session.ts` (`HttpOnly`), `next.config.ts` (cabeceras), IAM mínimo y `.gitignore` depurado | Control de acceso por responsable/equipo en portales de supervisión y expedientes técnicos en la nube |
| Integración de IA con límites de costo y salida controlada | `src/lib/santa.ts` (`@google/genai`, `vertexai: true`, `ThinkingLevel.LOW`, `timeout`) | Asistentes internos para resumir bitácoras de obra o consultas sobre especificaciones con presupuesto acotado |
