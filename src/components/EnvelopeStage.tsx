"use client";

import { useState } from "react";
import type { EstadoVisualSobre } from "@/lib/types";

interface EnvelopeStageProps {
  estado: EstadoVisualSobre;
  nombre: string;
  ciudad: string;
  cartaIdCorto: string | null;
  errorMensaje: string | null;
  saltarAnimacion: boolean;
  onToggleSaltarAnimacion: () => void;
  onAbrirRespuesta: () => void;
  onReintentarRespuesta: () => void;
  reintentando: boolean;
}

/**
 * Representación visual desacoplada del estado real de una carta.
 * No conoce la base de datos ni el SDK de IA: reacciona únicamente a propiedades.
 */
export function EnvelopeStage({
  estado,
  nombre,
  ciudad,
  cartaIdCorto,
  errorMensaje,
  saltarAnimacion,
  onToggleSaltarAnimacion,
  onAbrirRespuesta,
  onReintentarRespuesta,
  reintentando,
}: EnvelopeStageProps) {
  const [volteado, setVolteado] = useState(false);

  const mostrarMatasellos =
    estado === "guardada" ||
    estado === "respondida" ||
    estado === "error_respuesta";

  const mostrarSobreCerrado = estado !== "borrador";

  const etiquetaEstado = (() => {
    switch (estado) {
      case "borrador":
        return "Borrador listo para doblar";
      case "enviando":
        return "Enviando al Polo Norte...";
      case "guardada":
        return "Recibida en el Polo Norte";
      case "respondida":
        return "Respuesta lista en el buzón";
      case "error_guardado":
        return "No se pudo guardar tu carta";
      case "error_respuesta":
        return "Carta recibida — respuesta pendiente";
    }
  })();

  return (
    <div
      className={`space-y-4 ${saltarAnimacion ? "motion-skipped" : ""}`}
      aria-live="polite"
    >
      {/* Indicador de estado real + control para saltar animación */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold border ${
            estado === "respondida"
              ? "border-[#e6c67c]/70 bg-[#c9973b]/20 text-[#f8e1a6]"
              : estado === "error_guardado"
                ? "border-[#f08b8b]/50 bg-[#8b1e24]/50 text-[#ffe4e4]"
                : estado === "error_respuesta"
                  ? "border-[#e6c67c]/50 bg-[#6e4c14]/60 text-[#fde9b8]"
                  : "border-[#c9973b]/35 bg-[#0c2319]/75 text-[#e6decb]"
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${
              estado === "respondida"
                ? "bg-[#f2ca6b]"
                : estado === "enviando"
                  ? "bg-[#e6c67c] animate-pulse"
                  : estado === "error_guardado"
                    ? "bg-[#f28b82]"
                    : estado === "error_respuesta"
                      ? "bg-[#f6c453]"
                      : "bg-[#65c18c]"
            }`}
          />
          {etiquetaEstado}
        </span>

        <button
          type="button"
          onClick={onToggleSaltarAnimacion}
          className="text-xs font-medium text-[#e6c67c] underline underline-offset-4 hover:text-[#fcf5e5] focus:outline-none focus:ring-2 focus:ring-[#c9973b] rounded cursor-pointer"
        >
          {saltarAnimacion ? "Activar animación" : "Saltar animación"}
        </button>
      </div>

      {/* Sobre interactivo con giro CSS 3D (sin bloquear scroll vertical en móvil) */}
      <div className="envelope-scene mx-auto max-w-md">
        <div
          className={`envelope-card ${
            volteado && !mostrarSobreCerrado ? "is-flipped" : ""
          } ${estado === "enviando" ? "is-sending" : ""}`}
        >
          {/* Cara frontal */}
          <div
            className={`envelope-face airmail-frame rounded-2xl ${
              volteado && !mostrarSobreCerrado ? "pointer-events-none" : ""
            } ${
              estado === "respondida" ? "compartment-glow" : "shadow-xl"
            }`}
          >
            <div className="parchment-surface relative rounded-xl p-5 sm:p-6 min-h-[235px] flex flex-col justify-between overflow-hidden">
              {/* Solapa decorativa superior (se cierra al enviar) */}
              <svg
                aria-hidden="true"
                viewBox="0 0 400 72"
                className={`envelope-flap pointer-events-none absolute left-0 right-0 top-0 w-full h-11 text-[#e9d9b7] ${
                  mostrarSobreCerrado ? "is-closed opacity-30" : "opacity-55"
                }`}
                preserveAspectRatio="none"
              >
                <polygon points="0,0 400,0 200,68" fill="currentColor" />
                <polyline
                  points="0,0 200,68 400,0"
                  fill="none"
                  stroke="#c9973b"
                  strokeOpacity="0.45"
                  strokeWidth="2"
                />
              </svg>

              {/* Cabecera del sobre */}
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#8b1e24]">
                    Correo Aéreo • Polo Norte
                  </p>
                  <p className="text-xs text-[#5f4739] mt-0.5">
                    {cartaIdCorto ? `Folio: ${cartaIdCorto}` : "Sin enviar todavía"}
                  </p>
                </div>

                {/* Estampilla SVG */}
                <div className="rounded-md border-2 border-dotted border-[#8b1e24] bg-[#fffaf0] px-2.5 py-1.5 text-center shadow-sm shrink-0">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="mx-auto h-5 w-5 text-[#8b1e24]"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93 4.93 19.07" />
                  </svg>
                  <span className="mt-0.5 block text-[9px] font-bold uppercase tracking-wider text-[#184a34]">
                    Expreso
                  </span>
                </div>
              </div>

              {/* Etiqueta de destinatario y remitente */}
              <div className="relative z-10 my-5 rounded-lg border border-[#c9973b]/35 bg-[#fffdf8]/85 px-4 py-3">
                <p
                  className="text-lg font-bold text-[#261611]"
                  style={{ fontFamily: "var(--font-display), Georgia, serif" }}
                >
                  Para: Santa Claus
                </p>
                <p className="text-xs text-[#5f4739]">Taller Postal del Polo Norte</p>
                <div className="mt-2 border-t border-dashed border-[#c9973b]/40 pt-2 text-xs text-[#261611]">
                  <span className="font-semibold">De:</span>{" "}
                  {nombre.trim() || "Tu apodo"}{" "}
                  <span className="text-[#5f4739]">
                    ({ciudad.trim() || "Tu ciudad general"})
                  </span>
                </div>
              </div>

              {/* Pie: matasellos real confirmado o estado */}
              <div className="relative z-10 flex items-center justify-between gap-2 min-h-[40px]">
                {mostrarMatasellos ? (
                  <div className="postmark-stamp inline-flex items-center gap-2 rounded-full border-2 border-dashed border-[#184a34] bg-[#184a34]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-[#143d2b]">
                    <span aria-hidden="true">✓</span>
                    Recibida en el Polo Norte
                  </div>
                ) : estado === "enviando" ? (
                  <p className="text-xs font-semibold text-[#70151b]">
                    Sellando tu sobre en el correo polar...
                  </p>
                ) : estado === "error_guardado" ? (
                  <p className="text-xs font-semibold text-[#70151b]">
                    Conservamos tu borrador intacto.
                  </p>
                ) : (
                  <p className="text-xs text-[#5f4739]">
                    Pulsa “Voltear sobre” para revisar el reverso.
                  </p>
                )}

                <span
                  aria-hidden="true"
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold shadow-md ${
                    mostrarMatasellos
                      ? "bg-[#8b1e24] text-[#fcf5e5]"
                      : "bg-[#c9973b]/30 text-[#5f4739]"
                  }`}
                >
                  SC
                </span>
              </div>
            </div>
          </div>

          {/* Cara trasera (visible al girar en borrador) */}
          <div
            className={`envelope-face envelope-face-back airmail-frame rounded-2xl shadow-xl ${
              volteado && !mostrarSobreCerrado ? "" : "pointer-events-none"
            }`}
          >
            <div className="parchment-surface relative rounded-xl p-5 sm:p-6 h-full flex flex-col items-center justify-center text-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 400 220"
                className="pointer-events-none absolute inset-0 w-full h-full opacity-25 text-[#c9973b]"
                preserveAspectRatio="none"
              >
                <polyline
                  points="0,0 200,115 400,0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
                <polyline
                  points="0,220 200,115 400,220"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
              </svg>
              <div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-full bg-[#8b1e24] text-[#fcf5e5] shadow-lg ring-4 ring-[#8b1e24]/25">
                <span
                  className="text-lg font-bold tracking-widest"
                  style={{ fontFamily: "var(--font-display), Georgia, serif" }}
                >
                  SC
                </span>
              </div>
              <p className="relative z-10 mt-4 text-xs font-bold uppercase tracking-[0.2em] text-[#8b1e24]">
                Reverso del sobre
              </p>
              <p className="relative z-10 mt-1.5 max-w-xs text-xs leading-relaxed text-[#5f4739]">
                Envío privado con sello de sesión. Solo tú puedes consultar esta
                carta y la postal de Santa en este navegador.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Acciones contextuales reales */}
      <div className="relative z-20 flex flex-wrap items-center justify-center gap-3">
        {estado === "borrador" && (
          <button
            type="button"
            onClick={() => setVolteado((prev) => !prev)}
            className="rounded-xl border border-[#c9973b]/55 bg-[#0c2319]/80 px-4 py-2 text-xs sm:text-sm font-semibold text-[#f5e6c4] transition hover:bg-[#1a4331] focus:outline-none focus:ring-2 focus:ring-[#c9973b] cursor-pointer"
          >
            {volteado ? "Ver frente del sobre" : "Voltear sobre"}
          </button>
        )}

        {estado === "respondida" && (
          <button
            type="button"
            onClick={onAbrirRespuesta}
            className="rounded-xl bg-[#c9973b] px-5 py-2.5 text-sm font-bold text-[#1a100c] shadow-lg transition hover:bg-[#dfb155] focus:outline-none focus:ring-2 focus:ring-[#fcf5e5] cursor-pointer"
          >
            Abrir respuesta de Santa
          </button>
        )}

        {estado === "error_respuesta" && (
          <button
            type="button"
            onClick={onReintentarRespuesta}
            disabled={reintentando}
            className="rounded-xl bg-[#c9973b] px-5 py-2.5 text-sm font-bold text-[#1a100c] shadow-lg transition hover:bg-[#dfb155] focus:outline-none focus:ring-2 focus:ring-[#fcf5e5] disabled:opacity-60 cursor-pointer"
          >
            {reintentando
              ? "Consultando de nuevo a Santa..."
              : "Reintentar respuesta de Santa"}
          </button>
        )}
      </div>

      {errorMensaje && (estado === "error_guardado" || estado === "error_respuesta") && (
        <div
          role="alert"
          className="rounded-xl border border-[#e6c67c]/40 bg-[#0c2319]/80 px-4 py-3 text-xs sm:text-sm leading-relaxed text-[#fdebd0]"
        >
          {errorMensaje}
        </div>
      )}
    </div>
  );
}
