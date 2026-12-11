"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAppChrome } from "@/lib/appChrome";

const AVISO_SALIR =
  "Hay un análisis en curso. Si sales de esta página, se pierde lo que va hecho hasta ahora. ¿Quieres salir igual?";

export function Header() {
  const { pipeline, trabajoEnCurso } = useAppChrome();
  const pathname = usePathname();

  // Con un análisis a medias, salir por un enlace del encabezado lo pierde: se pregunta antes.
  function confirmarSalida(e: React.MouseEvent) {
    if (trabajoEnCurso && !window.confirm(AVISO_SALIR)) e.preventDefault();
  }

  return (
    <header className="app-header">
      <div className="app-header-top">
        <Link href="/" className="app-header-title" onClick={confirmarSalida}>
          {/* eslint-disable-next-line @next/next/no-img-element -- dos íconos fijos, uno por esquema de color */}
          <img
            src="/Logo_Fondo_Claro_icono.png"
            alt=""
            className="app-header-logo app-header-logo-claro"
          />
          {/* eslint-disable-next-line @next/next/no-img-element -- dos íconos fijos, uno por esquema de color */}
          <img
            src="/Logo_Fondo_Oscuro_icono.png"
            alt=""
            className="app-header-logo app-header-logo-oscuro"
          />
          <strong>Agente Deutsch</strong>
        </Link>
        <nav className="app-header-nav">
          <Link href="/nuevo" aria-current={pathname === "/nuevo" ? "page" : undefined} onClick={confirmarSalida}>
            + Nuevo análisis
          </Link>
          <Link href="/biblioteca" aria-current={pathname === "/biblioteca" ? "page" : undefined} onClick={confirmarSalida}>
            Biblioteca
          </Link>
          <Link href="/acerca" aria-current={pathname === "/acerca" ? "page" : undefined} onClick={confirmarSalida}>
            Acerca de
          </Link>
        </nav>
      </div>

      {pipeline && (
        <div className="steps-indicator app-header-steps">
          {pipeline.steps.map((label, i) => {
            const reached = i <= pipeline.furthestIndex;
            const clickable = reached && i !== pipeline.activeIndex && !pipeline.loading;
            return (
              <button
                key={label}
                type="button"
                className={`step-dot ${i === pipeline.activeIndex ? "active" : reached ? "done" : ""}`}
                disabled={!clickable}
                onClick={() => pipeline.onStepClick(i)}
              >
                {i + 1}. {label}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
