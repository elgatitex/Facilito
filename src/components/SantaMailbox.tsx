"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { EnvelopeStage } from "@/components/EnvelopeStage";
import type { CartaPublica, EstadoVisualSobre } from "@/lib/types";

const MAX_CARTA_CHARS = 500;

const SUGERENCIAS_RAPIDAS = [
  "Quiero un perro",
  "Quiero aprender a programar",
  "Un teclado mecánico para mis proyectos",
  "Salud, paz y alegría para toda mi familia",
  "Una bicicleta roja para recorrer la ciudad",
];

type TabActiva = "postal" | "historial";

function generarUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function formatearFecha(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-ES", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function etiquetaEstadoCarta(carta: CartaPublica): {
  texto: string;
  clase: string;
} {
  if (carta.status === "replied") {
    return {
      texto: "Respondida",
      clase: "bg-[#184a34]/15 text-[#143d2b] border-[#184a34]/30",
    };
  }
  if (carta.status === "reply_failed") {
    return {
      texto: "Guardada · reintentar respuesta",
      clase: "bg-[#c9973b]/20 text-[#6e4608] border-[#c9973b]/45",
    };
  }
  return {
    texto: "Recibida · pendiente",
    clase: "bg-[#8b1e24]/10 text-[#70151b] border-[#8b1e24]/30",
  };
}

export function SantaMailbox() {
  const [nombre, setNombre] = useState("");
  const [ciudad, setCiudad] = useState("");
  const [carta, setCarta] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [reintentandoId, setReintentandoId] = useState<string | null>(null);
  const [cargandoHistorial, setCargandoHistorial] = useState(true);
  const [actualizandoHistorial, setActualizandoHistorial] = useState(false);
  const [errorForm, setErrorForm] = useState<string | null>(null);
  const [errorRed, setErrorRed] = useState<string | null>(null);
  const [tab, setTab] = useState<TabActiva>("postal");
  const [postalActual, setPostalActual] = useState<CartaPublica | null>(null);
  const [postalAbierta, setPostalAbierta] = useState(false);
  const [saltarAnimacion, setSaltarAnimacion] = useState(false);
  const [estadoSobre, setEstadoSobre] = useState<EstadoVisualSobre>("borrador");
  const [misCartas, setMisCartas] = useState<CartaPublica[]>([]);

  const cartaInputRef = useRef<HTMLTextAreaElement | null>(null);
  const envioEnCursoRef = useRef(false);
  const requestIdRef = useRef<string | null>(null);

  const integrarCartaEnLista = useCallback((nueva: CartaPublica) => {
    setMisCartas((prev) => {
      const sinDuplicado = prev.filter((item) => item.id !== nueva.id);
      return [nueva, ...sinDuplicado].slice(0, 20);
    });
  }, []);

  const recargarHistorial = useCallback(async () => {
    setActualizandoHistorial(true);
    try {
      const res = await fetch("/api/carta", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { cartas?: CartaPublica[] };
      if (Array.isArray(data.cartas)) {
        setMisCartas(data.cartas);
      }
    } catch {
      setErrorRed("No pudimos actualizar tu buzón en este momento.");
    } finally {
      setActualizandoHistorial(false);
    }
  }, []);

  useEffect(() => {
    let cancelado = false;

    async function cargarInicial() {
      try {
        const res = await fetch("/api/carta", { cache: "no-store" });
        if (!res.ok || cancelado) return;
        const data = (await res.json()) as { cartas?: CartaPublica[] };
        if (!cancelado && Array.isArray(data.cartas)) {
          setMisCartas(data.cartas);
        }
      } catch {
        // Silencioso en carga inicial; se reintenta al actualizar o enviar
      } finally {
        if (!cancelado) {
          setCargandoHistorial(false);
        }
      }
    }

    void cargarInicial();
    return () => {
      cancelado = true;
    };
  }, []);

  function aplicarSugerencia(texto: string) {
    setErrorForm(null);
    setCarta((prev) => {
      const base = prev.trim();
      if (!base) return texto;
      if (base.includes(texto)) return prev;
      return `${base}. ${texto}`.slice(0, MAX_CARTA_CHARS);
    });
    cartaInputRef.current?.focus();
  }

  function prepararNuevaCarta() {
    setPostalActual(null);
    setPostalAbierta(false);
    setEstadoSobre("borrador");
    setErrorForm(null);
    setErrorRed(null);
    requestIdRef.current = null;
    setTab("postal");
    cartaInputRef.current?.focus();
  }

  function abrirCartaDelHistorial(item: CartaPublica) {
    setPostalActual(item);
    setErrorRed(item.replyErrorMessage);
    setTab("postal");
    if (item.status === "replied" && item.respuesta) {
      setEstadoSobre("respondida");
      setPostalAbierta(true);
    } else if (item.status === "reply_failed") {
      setEstadoSobre("error_respuesta");
      setPostalAbierta(false);
    } else {
      setEstadoSobre("guardada");
      setPostalAbierta(false);
    }
  }

  async function handleReintentarRespuesta(cartaObjetivo: CartaPublica) {
    if (reintentandoId) return;
    setReintentandoId(cartaObjetivo.id);
    setErrorRed(null);
    setEstadoSobre("enviando");

    try {
      const res = await fetch(`/api/carta/${cartaObjetivo.id}/reintentar`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        saved?: boolean;
        carta?: CartaPublica;
        respuesta?: string | null;
        inProgress?: boolean;
        error?: string;
      };

      if (data.carta) {
        setPostalActual(data.carta);
        integrarCartaEnLista(data.carta);
      }

      if (res.ok && data.carta?.status === "replied" && data.carta.respuesta) {
        setEstadoSobre("respondida");
        setPostalAbierta(saltarAnimacion);
      } else if (data.inProgress) {
        setEstadoSobre("guardada");
        setErrorRed("Santa sigue escribiendo tu postal. Actualiza en unos segundos.");
      } else {
        setEstadoSobre("error_respuesta");
        setErrorRed(
          data.error ||
            "Tu carta sigue guardada en el Polo Norte, pero Santa aún no pudo responder."
        );
      }
    } catch {
      setEstadoSobre("error_respuesta");
      setErrorRed(
        "Se perdió la conexión al reintentar. Tu carta sigue guardada; intenta nuevamente."
      );
    } finally {
      setReintentandoId(null);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (envioEnCursoRef.current || enviando) return;

    setErrorForm(null);
    setErrorRed(null);

    const nombreLimpio = nombre.trim();
    const ciudadLimpia = ciudad.trim();
    const cartaLimpia = carta.trim();

    if (!nombreLimpio || !ciudadLimpia || !cartaLimpia) {
      setErrorForm(
        "Por favor completa tu nombre o apodo, tu ciudad general y tu carta para Santa."
      );
      return;
    }

    if (cartaLimpia.length > MAX_CARTA_CHARS) {
      setErrorForm(`Tu carta no debe superar los ${MAX_CARTA_CHARS} caracteres.`);
      return;
    }

    const requestId = requestIdRef.current ?? generarUuid();
    requestIdRef.current = requestId;

    envioEnCursoRef.current = true;
    setEnviando(true);
    setTab("postal");
    setPostalAbierta(false);
    setEstadoSobre("enviando");

    try {
      const res = await fetch("/api/carta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre: nombreLimpio,
          ciudad: ciudadLimpia,
          carta: cartaLimpia,
          clientRequestId: requestId,
        }),
      });

      const data = (await res.json()) as {
        saved?: boolean;
        duplicado?: boolean;
        inProgress?: boolean;
        respuesta?: string | null;
        carta?: CartaPublica;
        error?: string;
      };

      if (!data.saved || !data.carta) {
        setEstadoSobre("error_guardado");
        setErrorRed(
          data.error ||
            "No pudimos guardar tu carta en el buzón. Tu borrador sigue intacto; intenta de nuevo."
        );
        return;
      }

      // Guardado confirmado en Cloud Firestore: renovamos requestId para futuras cartas nuevas
      setPostalActual(data.carta);
      integrarCartaEnLista(data.carta);
      setCarta("");
      requestIdRef.current = null;

      if (data.carta.status === "replied" && data.carta.respuesta) {
        setEstadoSobre("respondida");
        if (saltarAnimacion) {
          setPostalAbierta(true);
        }
      } else if (data.carta.status === "reply_failed") {
        setEstadoSobre("error_respuesta");
        setErrorRed(data.error || data.carta.replyErrorMessage);
      } else {
        setEstadoSobre("guardada");
        if (data.inProgress) {
          setErrorRed("Tu carta ya fue recibida y Santa la está respondiendo.");
        }
      }
    } catch {
      // Mantenemos el mismo clientRequestId para que un reintento no duplique la carta
      setEstadoSobre("error_guardado");
      setErrorRed(
        "Se interrumpió la conexión con el Polo Norte. Tu borrador sigue intacto y puedes volver a intentar sin duplicar tu carta."
      );
    } finally {
      envioEnCursoRef.current = false;
      setEnviando(false);
    }
  }

  return (
    <div className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      {/* Encabezado postal */}
      <header className="mb-8 sm:mb-10 flex flex-col md:flex-row md:items-end md:justify-between gap-4 border-b border-[#c9973b]/30 pb-6">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#c9973b]/45 bg-[#163d2c]/80 px-3.5 py-1 text-xs font-semibold uppercase tracking-widest text-[#e6c67c] mb-3">
            <span aria-hidden="true">★</span>
            Servicio Postal del Polo Norte
          </div>
          <h1
            className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#fcf5e5]"
            style={{ fontFamily: "var(--font-display), Georgia, serif" }}
          >
            La Correspondencia de Santa
          </h1>
          <p className="mt-2 max-w-2xl text-sm sm:text-base text-[#e6decb]">
            Escribe tus deseos en papel del taller, revisa tu sobre sellado y guarda tu
            postal privada en el registro del Polo Norte.
          </p>
        </div>

        <div className="inline-flex items-center gap-3 self-start md:self-auto rounded-2xl border border-[#c9973b]/40 bg-[#143527]/90 px-4 py-2.5 shadow-lg">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#8b1e24] text-lg text-[#fcf5e5] shadow-inner"
          >
            ✉
          </span>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#e6c67c]">
              Mis cartas
            </p>
            <p className="text-xl font-bold leading-tight text-[#fcf5e5]">
              {misCartas.length}
            </p>
          </div>
        </div>
      </header>

      {/* Diseño principal en dos paneles */}
      <main className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Panel izquierdo: Formulario */}
        <section
          aria-labelledby="titulo-formulario"
          className="lg:col-span-5 parchment-surface rounded-2xl border-2 border-[#c9973b]/60 p-5 sm:p-7 shadow-[0_20px_50px_rgba(0,0,0,0.45)]"
        >
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#c9973b]/35">
            <div>
              <h2
                id="titulo-formulario"
                className="text-2xl font-bold text-[#70151b]"
                style={{ fontFamily: "var(--font-display), Georgia, serif" }}
              >
                Redacta tu carta
              </h2>
              <p className="text-xs text-[#5f4739] mt-0.5">
                Entrega privada con sello de tu navegador
              </p>
            </div>
            <span
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-[#8b1e24]/60 bg-[#8b1e24]/10 text-xs font-bold uppercase tracking-tighter text-[#8b1e24] -rotate-6"
            >
              25 DIC
            </span>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <div>
              <label
                htmlFor="nombre"
                className="block text-sm font-semibold text-[#261611] mb-1.5"
              >
                Tu nombre o apodo
              </label>
              <input
                id="nombre"
                name="nombre"
                type="text"
                maxLength={80}
                required
                value={nombre}
                onChange={(e) => {
                  setNombre(e.target.value);
                  if (estadoSobre === "error_guardado") setEstadoSobre("borrador");
                }}
                placeholder="Ej. Valeria o tu apodo navideño"
                className="w-full rounded-xl border border-[#b99b6b] bg-[#fffdf8] px-3.5 py-2.5 text-sm text-[#261611] placeholder:text-[#8b7362] shadow-sm focus:border-[#8b1e24] focus:outline-none focus:ring-2 focus:ring-[#8b1e24]/25"
              />
            </div>

            <div>
              <label
                htmlFor="ciudad"
                className="block text-sm font-semibold text-[#261611] mb-1.5"
              >
                Tu ciudad general
              </label>
              <input
                id="ciudad"
                name="ciudad"
                type="text"
                maxLength={80}
                required
                value={ciudad}
                onChange={(e) => {
                  setCiudad(e.target.value);
                  if (estadoSobre === "error_guardado") setEstadoSobre("borrador");
                }}
                placeholder="Ej. Arequipa, Lima, Bogotá..."
                className="w-full rounded-xl border border-[#b99b6b] bg-[#fffdf8] px-3.5 py-2.5 text-sm text-[#261611] placeholder:text-[#8b7362] shadow-sm focus:border-[#8b1e24] focus:outline-none focus:ring-2 focus:ring-[#8b1e24]/25"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="carta"
                  className="block text-sm font-semibold text-[#261611]"
                >
                  Tu carta para Santa
                </label>
                <span
                  className={`text-xs font-medium ${
                    carta.length >= MAX_CARTA_CHARS
                      ? "text-[#8b1e24] font-bold"
                      : "text-[#5f4739]"
                  }`}
                >
                  {carta.length} / {MAX_CARTA_CHARS}
                </span>
              </div>
              <textarea
                ref={cartaInputRef}
                id="carta"
                name="carta"
                rows={4}
                maxLength={MAX_CARTA_CHARS}
                required
                value={carta}
                onChange={(e) => {
                  setCarta(e.target.value);
                  if (estadoSobre === "error_guardado") setEstadoSobre("borrador");
                }}
                placeholder="Querido Santa, este año me esforcé mucho y me gustaría contarte..."
                className="w-full resize-y rounded-xl border border-[#b99b6b] bg-[#fffdf8] px-3.5 py-2.5 text-sm leading-relaxed text-[#261611] placeholder:text-[#8b7362] shadow-sm focus:border-[#8b1e24] focus:outline-none focus:ring-2 focus:ring-[#8b1e24]/25"
              />
            </div>

            {/* Chips de sugerencias rápidas */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#5f4739] mb-2">
                Sugerencias rápidas
              </p>
              <div className="flex flex-wrap gap-1.5">
                {SUGERENCIAS_RAPIDAS.map((sugerencia) => (
                  <button
                    key={sugerencia}
                    type="button"
                    onClick={() => aplicarSugerencia(sugerencia)}
                    className="rounded-full border border-[#184a34]/30 bg-[#184a34]/10 px-3 py-1 text-xs font-medium text-[#143d2b] transition hover:border-[#8b1e24]/50 hover:bg-[#8b1e24]/15 hover:text-[#70151b] focus:outline-none focus:ring-2 focus:ring-[#8b1e24]/30 cursor-pointer"
                  >
                    + {sugerencia}
                  </button>
                ))}
              </div>
            </div>

            {/* Aviso breve de privacidad e IA */}
            <p className="rounded-xl border border-[#c9973b]/40 bg-[#f6ebd3] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#4f392d]">
              <strong>Aviso breve:</strong> usa solo un apodo y tu ciudad general (sin
              dirección, teléfono, correo ni escuela). Tu carta se guarda de forma
              privada para tu sesión y se procesa con IA para crear la respuesta de Santa.
            </p>

            {errorForm && (
              <div
                role="alert"
                className="rounded-xl border border-[#8b1e24]/40 bg-[#8b1e24]/10 px-3.5 py-2.5 text-sm font-medium text-[#70151b]"
              >
                {errorForm}
              </div>
            )}

            <button
              type="submit"
              disabled={enviando}
              className="w-full rounded-xl bg-[#8b1e24] px-5 py-3.5 text-sm sm:text-base font-bold text-[#fcf5e5] shadow-md transition hover:bg-[#70151b] focus:outline-none focus:ring-2 focus:ring-[#c9973b] focus:ring-offset-2 focus:ring-offset-[#fcf5e5] disabled:cursor-not-allowed disabled:opacity-65 cursor-pointer"
            >
              {enviando ? "Enviando..." : "Enviar carta al Polo Norte"}
            </button>
          </form>
        </section>

        {/* Panel derecho: Escena del sobre / Postal y Mis cartas */}
        <section
          aria-label="Buzón postal navideño"
          className="lg:col-span-7 rounded-2xl border border-[#c9973b]/40 bg-[#133325]/95 p-5 sm:p-7 shadow-[0_20px_50px_rgba(0,0,0,0.45)]"
        >
          {/* Pestañas */}
          <div
            role="tablist"
            aria-label="Secciones del buzón"
            className="relative z-20 flex flex-wrap items-center justify-between gap-2 border-b border-[#c9973b]/25 pb-4 mb-6"
          >
            <div className="flex flex-wrap gap-2">
              <button
                role="tab"
                type="button"
                aria-selected={tab === "postal"}
                onClick={() => setTab("postal")}
                className={`rounded-xl px-4 py-2 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#c9973b] cursor-pointer ${
                  tab === "postal"
                    ? "bg-[#c9973b] text-[#1a100c] shadow"
                    : "bg-[#0c2319]/70 text-[#e6decb] hover:bg-[#194432]"
                }`}
              >
                Sobre y Postal
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={tab === "historial"}
                onClick={() => setTab("historial")}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#c9973b] cursor-pointer ${
                  tab === "historial"
                    ? "bg-[#c9973b] text-[#1a100c] shadow"
                    : "bg-[#0c2319]/70 text-[#e6decb] hover:bg-[#194432]"
                }`}
              >
                Mis cartas
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                    tab === "historial"
                      ? "bg-[#1a100c]/15 text-[#1a100c]"
                      : "bg-[#c9973b]/20 text-[#e6c67c]"
                  }`}
                >
                  {misCartas.length}
                </span>
              </button>
            </div>

            {tab === "historial" && (
              <button
                type="button"
                onClick={() => void recargarHistorial()}
                disabled={actualizandoHistorial}
                className="rounded-lg border border-[#c9973b]/40 bg-[#0c2319]/70 px-3 py-1.5 text-xs font-semibold text-[#e6c67c] transition hover:bg-[#1a4331] focus:outline-none focus:ring-2 focus:ring-[#c9973b] disabled:opacity-60 cursor-pointer"
              >
                {actualizandoHistorial ? "Actualizando..." : "Actualizar buzón"}
              </button>
            )}
          </div>

          {tab === "postal" ? (
            postalAbierta && postalActual && postalActual.respuesta ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full border border-[#65c18c]/40 bg-[#184a34]/60 px-3 py-1 text-xs font-semibold text-[#dff5e7]">
                    <span aria-hidden="true">✓</span>
                    Recibida en el Polo Norte · Folio {postalActual.id.slice(0, 8)}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPostalAbierta(false)}
                      className="text-xs font-medium text-[#e6c67c] underline underline-offset-4 hover:text-[#fcf5e5] cursor-pointer"
                    >
                      Ver sobre
                    </button>
                    <button
                      type="button"
                      onClick={prepararNuevaCarta}
                      className="text-xs font-medium text-[#fcf5e5] underline underline-offset-4 hover:text-[#e6c67c] cursor-pointer"
                    >
                      Nueva carta
                    </button>
                  </div>
                </div>

                <article className="airmail-frame rounded-2xl shadow-2xl">
                  <div className="parchment-surface rounded-xl p-6 sm:p-8">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#c9973b]/40 pb-4">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#8b1e24]">
                          Correo Aéreo • Polo Norte
                        </p>
                        <h3
                          className="mt-1 text-xl sm:text-2xl font-bold text-[#261611]"
                          style={{ fontFamily: "var(--font-display), Georgia, serif" }}
                        >
                          Para {postalActual.nombre}
                        </h3>
                        <p className="text-xs font-medium text-[#5f4739]">
                          Destino: {postalActual.ciudad}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="hidden sm:flex flex-col items-center justify-center h-14 w-14 rounded-full border-2 border-dashed border-[#184a34]/50 text-[9px] font-bold uppercase tracking-tight text-[#184a34] text-center leading-tight -rotate-12">
                          <span>Polo</span>
                          <span>Norte</span>
                          <span>★ ★</span>
                        </div>
                        <div className="rounded-md border-2 border-dotted border-[#8b1e24] bg-[#fffaf0] px-3 py-2 text-center shadow-sm">
                          <span className="block text-lg leading-none text-[#8b1e24]">
                            ❄
                          </span>
                          <span className="mt-1 block text-[10px] font-bold uppercase tracking-wider text-[#184a34]">
                            Expreso
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Respuesta renderizada estrictamente como texto plano seguro */}
                    <div
                      className="mt-5 space-y-3 text-2xl sm:text-[26px] leading-snug text-[#261611] whitespace-pre-line break-words"
                      style={{ fontFamily: "var(--font-handwriting), Georgia, cursive" }}
                    >
                      {postalActual.respuesta}
                    </div>

                    <div className="mt-7 flex flex-wrap items-end justify-between gap-4 border-t border-[#c9973b]/35 pt-4">
                      <div>
                        <p className="text-xs uppercase tracking-wider text-[#5f4739]">
                          Con todo el espíritu navideño,
                        </p>
                        <p
                          className="text-3xl font-bold text-[#8b1e24]"
                          style={{
                            fontFamily: "var(--font-handwriting), Georgia, cursive",
                          }}
                        >
                          Santa Claus, Polo Norte
                        </p>
                      </div>

                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#8b1e24] text-[#f5e9cf] shadow-md ring-4 ring-[#8b1e24]/25">
                        <span className="text-sm font-bold tracking-widest">SC</span>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            ) : (
              <div className="space-y-4">
                <EnvelopeStage
                  estado={estadoSobre}
                  nombre={postalActual?.nombre || nombre}
                  ciudad={postalActual?.ciudad || ciudad}
                  cartaIdCorto={postalActual ? postalActual.id.slice(0, 8) : null}
                  errorMensaje={errorRed}
                  saltarAnimacion={saltarAnimacion}
                  onToggleSaltarAnimacion={() => setSaltarAnimacion((prev) => !prev)}
                  onAbrirRespuesta={() => setPostalAbierta(true)}
                  onReintentarRespuesta={() => {
                    if (postalActual) {
                      void handleReintentarRespuesta(postalActual);
                    }
                  }}
                  reintentando={Boolean(
                    postalActual && reintentandoId === postalActual.id
                  )}
                />

                {postalActual && estadoSobre !== "borrador" && estadoSobre !== "enviando" && (
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={prepararNuevaCarta}
                      className="text-xs font-medium text-[#e6decb] underline underline-offset-4 hover:text-[#e6c67c] cursor-pointer"
                    >
                      Escribir otra carta nueva
                    </button>
                  </div>
                )}
              </div>
            )
          ) : (
            <div className="space-y-3.5">
              {cargandoHistorial ? (
                <div className="rounded-xl border border-[#c9973b]/30 bg-[#0c2319]/60 p-6 text-center text-sm text-[#e6decb]">
                  Revisando tus cartas guardadas en el Polo Norte...
                </div>
              ) : misCartas.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#c9973b]/35 bg-[#0c2319]/60 p-8 text-center">
                  <p className="text-base font-semibold text-[#fcf5e5]">
                    Tu buzón personal aún está vacío
                  </p>
                  <p className="mt-1 text-sm text-[#d6cbb3]">
                    Las cartas que envíes desde este navegador aparecerán aquí de forma
                    privada y seguirán disponibles al recargar.
                  </p>
                </div>
              ) : (
                misCartas.map((item) => {
                  const badge = etiquetaEstadoCarta(item);
                  return (
                    <article
                      key={item.id}
                      className="parchment-surface rounded-xl border border-[#c9973b]/55 p-4 sm:p-5 shadow-md transition hover:border-[#8b1e24]/60"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#8b1e24] text-xs font-bold text-[#fcf5e5]">
                            {item.nombre.charAt(0).toUpperCase()}
                          </span>
                          <div>
                            <h4 className="text-sm font-bold text-[#261611]">
                              {item.nombre}{" "}
                              <span className="font-normal text-[#5f4739]">
                                desde {item.ciudad}
                              </span>
                            </h4>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.clase}`}
                          >
                            {badge.texto}
                          </span>
                          <time className="text-xs font-medium text-[#5f4739]">
                            {formatearFecha(item.createdAt)}
                          </time>
                        </div>
                      </div>

                      <p className="mt-2.5 text-sm text-[#261611] bg-[#fffdf8]/80 rounded-lg border border-[#c9973b]/25 px-3 py-2 break-words">
                        “{item.carta}”
                      </p>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#8b1e24]">
                        <span className="text-[#5f4739] font-normal">
                          Folio: {item.id.slice(0, 8)}
                        </span>
                        {item.status === "reply_failed" ? (
                          <button
                            type="button"
                            onClick={() => void handleReintentarRespuesta(item)}
                            disabled={reintentandoId === item.id}
                            className="underline hover:text-[#70151b] cursor-pointer disabled:opacity-60"
                          >
                            {reintentandoId === item.id
                              ? "Reintentando..."
                              : "Reintentar respuesta →"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => abrirCartaDelHistorial(item)}
                            className="underline hover:text-[#70151b] cursor-pointer"
                          >
                            {item.status === "replied"
                              ? "Abrir postal →"
                              : "Ver estado del sobre →"}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
