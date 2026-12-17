export type Explicacion = {
  id: string;
  problemaId: string;
  cita: string;
  resumen: string;
  /** El mecanismo universal ("parroquial" no) que resumen aplica al caso concreto del texto. */
  mecanismoGeneral: string;
  /** Si esta explicación resuelve un problema local sin argumentar cómo se conecta con el maestro. */
  puente: {
    laguna: boolean;
    justificacion: string;
  };
  /** Si "resumen" (aplicación específica) le añade a "mecanismoGeneral" (versión despojada) una imagen o
   * analogía concreta que carga peso connotativo (moral, emocional) que el mecanismo desnudo no sostiene. */
  imagenCentral: {
    presente: boolean;
    imagen: string | null;
    connotacionAñadida: string | null;
  };
  /** Si el mecanismo mezcla una afirmación estructural/causal con un juicio de valor no argumentado sobre
   * cómo se experimentaría esa estructura (asumido como parte del hecho mismo, no defendido aparte). */
  premisaValorOculta: {
    presente: boolean;
    justificacion: string | null;
  };
  /** Afirmaciones del mapa de dependencias (A1, A2...) en que se apoya esta explicación. Las explicaciones se
   * anclan al mapa (dic 2026) para que la lista salga igual de una corrida a otra; los análisis viejos no lo
   * traen, y si el mapa falla tampoco. */
  apoyos?: string[];
};

export type Descartada = {
  cita: string;
  tipo: "narracion" | "descripcion" | "juicio_normativo" | "distincion_conceptual" | "de_un_tercero" | "detalle_suelto";
  motivo: string;
};

export type Problema = {
  id: string;
  tipo: "maestro" | "local";
  enunciado: string;
};

/** Pregunta que el Paso 1 consideró y descartó; solo llega cuando no aceptó ningún problema (Sprint 3: se muestra
 * lo encontrado en vez de un rechazo seco, y el lector puede seguir con una de estas preguntas). */
export type CandidatoProblema = {
  enunciado: string;
  motivo: string;
};

export type VarianteAceptada = {
  id: string;
  explicacionId: string;
  descripcion: string;
  /** "conocimiento_nuevo" prueba algo distinto de una sustitución mínima de dominio — nunca cuenta para el
   * veredicto principal, se evalúa y reporta por separado (ver Veredicto.resisteConocimientoNuevo). */
  tipo: "sustitucion_minima" | "conocimiento_nuevo";
  /** Chequeo obligatorio del modelo, por variante: qué elemento fijo preciso preserva y por qué no es una
   * conflación conceptual (test de independencia lógica) — ver step3VariantesPrompt. */
  elementoFijoVerificado: string;
  /** La pieza del mecanismo que esta variante reemplaza (método por piezas, dic 2026). Ausente en análisis
   * anteriores y en la variante de conocimiento nuevo. */
  pieza?: string;
};

export type VarianteDescartada = {
  explicacionId: string;
  descripcion: string;
  motivo: string;
};

/** Salida del paso 1 de 2 de generación de variantes (ver step3IdentificarPrompt) — separa identificar qué es
 * fijo/variable de generar los sustitutos, para no mezclar ambas tareas en una sola llamada. */
export type IdentificacionVariante = {
  tipo: "actor_con_motivo" | "cadena_causal" | "hibrido";
  /** Desde dic 2026 se llenan a partir de queExplica/piezas (ver normalizarIdentificacion); se conservan para
   * los análisis guardados antes de ese cambio. */
  elementoFijo: string;
  ingredienteVariable: string;
  dominio: string;
  /** Método por piezas (dic 2026): lo que la explicación pretende explicar, fijo en toda la prueba. */
  queExplica?: string;
  /** Las piezas del mecanismo que hacen el trabajo de explicar; cada una recibe una rival. */
  piezas?: PiezaMecanismo[];
  /** Ejemplos, casos, instrumentos o ámbitos que solo ilustran: nunca se cambian en la prueba. */
  ilustraciones?: string[];
};

export type PiezaMecanismo = {
  pieza: string;
  /** Qué trabajo hace esa pieza para dar cuenta de lo que se explica. */
  papel: string;
};

/** Identificación de cada explicación, atada a su id — antes se calculaba en step3/route.ts y se descartaba
 * después de construir el prompt de variantes; ahora viaja con el resto de los datos de la corrida para que
 * quede algo persistido más allá del resumen comprimido en `tripletas`. */
export type IdentificacionExplicacion = {
  explicacionId: string;
  identificacion: IdentificacionVariante;
};

export type ResultadoVariante = {
  varianteId: string;
  resultado: "rompe" | "sobrevive";
  justificacion: string;
  /** false cuando el paso de resultados nota que la variante no era una rival de verdad (solo cambiaba el
   * ejemplo o llevaba la idea a otro caso): no cuenta para el resultado principal. Ausente = cuenta. */
  cuenta?: boolean;
};

export type Veredicto = {
  explicacionId: string;
  resultadosVariantes: ResultadoVariante[];
  /** Calculado SOLO sobre variantes de tipo "sustitucion_minima" — la de "conocimiento_nuevo" nunca cuenta aquí. */
  veredicto: "DificilDeVariar" | "FacilDeVariar" | "Mixta" | "SinSustitutoGenuino";
  justificacion: string;
  /** Resultado de la variante de conocimiento nuevo, aparte del veredicto principal — null si no aplicaba
   * (la explicación no hacía ninguna afirmación sobre el futuro) o si no hubo sustituto genuino que evaluar. */
  resisteConocimientoNuevo: { resultado: "rompe" | "sobrevive"; justificacion: string } | null;
  /** Si el veredicto calculado por piezas era Firme y el mapa marca un paso débil dentro de las afirmaciones en
   * que se apoya la explicación, el veredicto baja a Mixta y aquí queda el paso, en palabras para el lector
   * (ver pasoDebilDeApoyos en mapa.ts). Ausente en análisis viejos o sin mapa. */
  limitadoPorMapa?: string;
};

export type ProblemaNuevo = {
  id: string;
  explicacionId: string;
  enunciado: string;
  reconocidoPorAutor: "Si" | "No";
  justificacion: string;
};

export type Relacion = {
  explicacionAId: string;
  explicacionBId: string;
  tipo: "compite_con" | "complementa";
  justificacion: string;
  /** Solo en "compite_con": qué tendría que ser falso de una si la otra es verdad (ver step6Prompt). */
  contradiccion?: string;
};

export type Alcance = {
  explicacionId: string;
  tipo: "Amplio" | "Limitado";
  justificacion: string;
};

export type PasajePersuasivo = {
  id: string;
  cita: string;
  /** "Mixto": una parte de la cita sostiene algo sustantivo y otra parte todavía se apoya en carga emocional
   * sin argumento — mecanismo se CALCULA de analisisPorOracion (ver step1b/route.ts), nunca lo reporta el
   * modelo directamente, mismo patrón que IntentoMejoraPasaje.mecanismo. */
  mecanismo: "Racional" | "AntiRacional" | "Mixto";
  /** El desglose oración por oración del que se deriva mecanismo. Opcional porque los análisis guardados
   * antes de este campo (2026-09-29) no lo tienen — sin migración, esos registros simplemente no tienen
   * desglose que mostrar. */
  analisisPorOracion?: { oracion: string; sobreviveDespojo: boolean; razon: string }[];
  tecnicas: string[];
  justificacion: string;
};

export type Comparacion = {
  id: string;
  analisisAId: string;
  analisisBId: string;
  mismoProblema: boolean;
  justificacionProblema: string;
  /** Independiente por análisis — nunca se fusiona con "cuál describe mejor la realidad". */
  firmezaPuenteA: { firme: boolean; justificacion: string };
  firmezaPuenteB: { firme: boolean; justificacion: string };
  /** Síntesis de estructura y rigor — nunca declara cuál descripción es más cercana a la realidad. */
  sintesis: string;
  creadoPor: string;
  creadoEn: string;
};

/**
 * Un intento dentro de una sesión de Mejora de EXPLICACIÓN: el fragmento editado por el usuario y la salida
 * REAL del mismo mecanismo de Variantes/Resultado ya existente (step3Identificar → step3Variantes → step4),
 * sin resumir ni inferir nada después. Se persiste completo (no solo el veredicto final) para no perder
 * trazabilidad y para alimentar el ensamblaje de TextoV2 más adelante.
 */
export type IntentoMejoraExplicacion = {
  /** "I1".."I5" — secuencial dentro de la sesión; también el número que se muestra ("intento 3 de 5"). */
  id: string;
  /** El fragmento tal como se envió a evaluar en ESTE intento (no la cita original de la explicación). */
  texto: string;
  creadoEn: string;
  identificacion: IdentificacionVariante;
  variantes: VarianteAceptada[];
  resultadosVariantes: ResultadoVariante[];
  /** Mismo cuarto estado que el veredicto principal del análisis: si step3Variantes no logró generar ningún
   * sustituto genuino para este intento, el resultado es SinSustitutoGenuino, no FacilDeVariar ni DificilDeVariar
   * — no fue puesto a prueba, así que no hay base para llamarlo firme ni frágil. */
  veredicto: "DificilDeVariar" | "FacilDeVariar" | "Mixta" | "SinSustitutoGenuino";
  justificacion: string;
  resisteConocimientoNuevo: { resultado: "rompe" | "sobrevive"; justificacion: string } | null;
  /** Nota narrada con tono de mentor para ESTE intento — contrasta contra el intento anterior. */
  notaMentor: string;
};

/**
 * Un intento dentro de una sesión de Mejora de PASAJE PERSUASIVO: el fragmento editado y la salida real del
 * mismo test de despojo ya existente (ver step1BPrompt/mejoraDespojoPasajePrompt) — no hay mecanismo de
 * sustitución acá, solo re-clasificación (Racional/AntiRacional) del fragmento editado.
 */
export type IntentoMejoraPasaje = {
  /** "I1".."IN" — secuencial dentro de la sesión (tope MAX_INTENTOS_PASAJE en mejora-limites.ts). */
  id: string;
  texto: string;
  creadoEn: string;
  /** "Mixto": una parte del fragmento sostiene algo sustantivo y otra parte todavía se apoya en carga
   * emocional sin argumento — igual que Veredicto.veredicto tiene "Mixta" para el mismo motivo (no forzar un
   * binario a promediar en silencio cuando la evidencia real está dividida). Confirmado con un caso real
   * (2026-09-28): sin este estado, la nota de mentor describía correctamente un resultado mixto mientras el
   * campo mecanismo quedaba forzado a "Racional". mecanismo se CALCULA de analisisPorOracion (ver
   * calcularMecanismo en la ruta evaluar) — nunca lo reporta el modelo directamente. */
  mecanismo: "Racional" | "AntiRacional" | "Mixto";
  /** El desglose oración-por-oración del que se deriva mecanismo — persistido (no solo usado en el momento del
   * cálculo) para que la nota de mentor y cualquier vista de historial puedan citar la oración puntual que no
   * sobrevivió el despojo, en vez de depender solo de la síntesis en prosa de justificacion. */
  analisisPorOracion: { oracion: string; sobreviveDespojo: boolean; razon: string }[];
  tecnicas: string[];
  justificacion: string;
  notaMentor: string;
};

/**
 * Sesión de Mejora para UNA explicación de UN análisis guardado. Cubre solo explicaciones con veredicto
 * FacilDeVariar. `aplicadoIntentoId` es la única fuente de verdad de qué intento quedó aplicado — nunca se
 * infiere si fue "confirmado Firme" o no por la sola presencia de este campo: siempre hay que mirar el
 * `veredicto` del intento al que apunta (`intentos.find(i => i.id === aplicadoIntentoId)`), porque el usuario
 * puede aplicar un intento que no llegó a DificilDeVariar.
 */
export type MejoraSesionExplicacion = {
  tipo: "explicacion";
  id: string;
  analisisId: string;
  explicacionId: string;
  /** Snapshot fijo del mecanismoGeneral original — de solo lectura durante toda la sesión, nunca editable. */
  mecanismoGeneral: string;
  /** Snapshot de la justificación del veredicto original (por qué salió FacilDeVariar). */
  razonFragil: string;
  /** Máximo MAX_INTENTOS_EXPLICACION (5). */
  intentos: IntentoMejoraExplicacion[];
  aplicadoIntentoId: string | null;
  usuario: string;
  creadoEn: string;
  actualizadoEn: string;
};

/**
 * Sesión de Mejora para UN pasaje persuasivo de UN análisis guardado. Cubre solo pasajes con mecanismo
 * AntiRacional ("cierra el argumento"). Misma regla de "nunca inferido" que MejoraSesionExplicacion: mirar
 * siempre el `mecanismo` del intento al que apunta `aplicadoIntentoId`, nunca asumir que aplicado == Racional.
 */
export type MejoraSesionPasaje = {
  tipo: "pasaje";
  id: string;
  analisisId: string;
  pasajeId: string;
  /** Snapshot de las técnicas ya identificadas en el análisis original — de solo lectura. */
  tecnicasOriginales: string[];
  /** Snapshot de la justificación original de por qué no sobrevivió el despojo. */
  razonDespojo: string;
  /** Máximo MAX_INTENTOS_PASAJE (3). */
  intentos: IntentoMejoraPasaje[];
  aplicadoIntentoId: string | null;
  usuario: string;
  creadoEn: string;
  actualizadoEn: string;
};

export type MejoraSesion = MejoraSesionExplicacion | MejoraSesionPasaje;

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// Mejora con versiones (2026-10): cada modificación del texto es una VERSIÓN que pasa de nuevo por todo el
// pipeline, y un paso aparte la compara con la versión anterior. Nada de esto toca los tipos de arriba.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Los seis tipos de cambio entre dos versiones. Los cuatro primeros vienen de la Prueba 2; los dos últimos
 * son nuevos y todavía no se han probado (ver el documento de diseño). "varios" ya no existe: cada cambio va
 * como un elemento aparte de la lista. */
export type TipoCambioVersion =
  | "cosmetico"
  | "problema"
  | "explicacion_anadida"
  | "explicacion_quitada"
  | "contenido_sin_explicacion"
  | "afirmacion_modificada";

export type CitaVerificadaVersion = {
  texto: string;
  vacia: boolean;
  /** null cuando la cita está vacía (ni válida ni inválida). */
  valida: boolean | null;
  partes: number;
};

export type CambioVersion = {
  tipo: TipoCambioVersion;
  /** Fragmento literal de la versión anterior (vacío si el cambio solo agrega texto). */
  citaAnterior: CitaVerificadaVersion;
  /** Fragmento literal de la versión nueva (vacío si el cambio solo quita texto). */
  citaNueva: CitaVerificadaVersion;
  comentario: string;
};

export type EtiquetaTransicion = "sin_pareja" | "sin_cambio" | "avance" | "cambio" | "no_comparable";

/** Qué pasó con UNA explicación de la versión nueva respecto a la anterior. "avance" solo existe cuando una
 * explicación pasó de Frágil a Firme y el problema NO cambió entre versiones. Nunca se llama "mejora" ni
 * "retroceso": la app señala, no juzga. */
export type TransicionExplicacion = {
  explicacionNuevaId: string;
  /** null = sin pareja en la versión anterior (explicación nueva, o el modelo no pudo emparejarla). */
  explicacionAnteriorId: string | null;
  veredictoAnterior: Veredicto["veredicto"] | null;
  veredictoNuevo: Veredicto["veredicto"] | null;
  etiqueta: EtiquetaTransicion;
  razonPareja: string;
};

export type ComparacionVersiones = {
  /** Es también el id de este registro: hay una comparación por versión nueva. */
  analisisNuevoId: string;
  analisisAnteriorId: string;
  creadoPor: string;
  creadoEn: string;
  cambios: CambioVersion[];
  /** true si algún cambio de la lista es de tipo "problema" — decide en código si las transiciones se pueden
   * comparar explicación por explicación o no. */
  cambioElProblema: boolean;
  transiciones: TransicionExplicacion[];
  /** Explicaciones de la versión anterior que no quedaron emparejadas con ninguna de la nueva. */
  explicacionesAnterioresSinPareja: string[];
};

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// Mapa de dependencias (2026-11): lectura aparte del texto entero, como la de Persuasión. Muestra qué
// afirmaciones necesita cada una para sostenerse hasta llegar a lo que el texto quiere explicar, y señala
// detalles sueltos, saltos, flechas flojas, alcance y riesgo. No alimenta el veredicto Firme/Frágil: es una
// vista para el autor (el papel de "tutor"), para comparar con el veredicto antes de decidir si se usa para
// algo más.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export type AfirmacionMapa = {
  /** "A1", "A2"... en el orden en que aparecen en el texto. */
  id: string;
  /** La afirmación en palabras del modelo, corta. */
  enunciado: string;
  /** Fragmento literal del texto que la respalda. */
  cita: string;
  /** Calculado en código con verificarCita (versiones-citas.ts): false si la cita no aparece en el texto. */
  citaVerificada: boolean;
  /** Ids de las afirmaciones que esta necesita para sostenerse (las flechas que entran). Limpiado en código:
   * sin ids inexistentes, sin autorreferencias y sin ciclos. */
  necesita: string[];
  /** Si esta afirmación llega directamente a lo que el texto quiere explicar. */
  llegaALoQueSeExplica: boolean;
};

export type DetalleSueltoMapa = { afirmacionId: string; razon: string };

/** Una pieza que el texto no dice y que la afirmación necesita. Se dibuja como un recuadro punteado "Falta". */
export type SaltoMapa = { id: string; afirmacionId: string; piezaFaltante: string; razon: string };

/** Una flecha que existe pero que aguanta un cambio: la primera pieza se podría reemplazar y la segunda
 * seguiría igual. Solo se conserva si la flecha existe en el mapa. */
export type FlechaFlojaMapa = { desde: string; hacia: string; ejemploCambio: string };

/** Qué clase de eslabón es una flecha (criterio del podcast de Deutsch, dic 2026): "explicada" si el texto dice
 * por qué la primera afirmación lleva a la segunda; "solo_datos" si las une solo con una cifra, una comparación,
 * una encuesta, un conteo, un historial o la falta de pruebas de lo contrario, sin decir por qué eso vale aquí;
 * "sin_razon" si el texto da el paso sin razón ni dato. */
export type TipoEslabon = "explicada" | "solo_datos" | "sin_razon";

/** Una flecha del mapa con su tipo y la observación que la pondría a prueba. Solo se conserva si la flecha
 * existe en el mapa. */
export type EslabonMapa = { desde: string; hacia: string; tipo: TipoEslabon; razon: string; comoProbarla: string };

/** El eslabón que conviene revisar primero. Lo elige el programa con una regla fija (ver eslabonMasDebil en
 * mapa.ts), nunca el modelo, para que dos corridas con el mismo mapa elijan el mismo. */
export type EslabonDebil =
  | { clase: "salto"; afirmacionId: string; saltoId: string }
  | { clase: "sin_razon" | "solo_datos" | "floja"; desde: string; hacia: string };

export type MapaDependencias = {
  queSeExplica: { enunciado: string; inferido: boolean };
  /** El texto es una pregunta y no una explicación: lo mapeado es el argumento que lleva a la pregunta. */
  esPregunta: boolean;
  afirmaciones: AfirmacionMapa[];
  /** Calculados en código a partir de las flechas (ninguna otra afirmación los necesita y no llegan a lo que
   * se quiere explicar); el modelo solo aporta la razón en prosa cuando la dio. */
  detallesSueltos: DetalleSueltoMapa[];
  saltos: SaltoMapa[];
  flechasFlojas: FlechaFlojaMapa[];
  /** Tipo de cada flecha. Opcional: los análisis guardados antes de diciembre de 2026 no lo tienen. */
  eslabones?: EslabonMapa[];
  /** Consecuencias que la cadena explica sin haberlas buscado (puede estar vacío). */
  alcance: string[];
  /** afirmacionId: la afirmación del mapa que dice cómo se pondría a prueba el texto ("" si ninguna). Esa
   * afirmación no se cuenta como detalle suelto aunque nada la necesite: no es un paso de la cadena, pero
   * tampoco es adorno. */
  riesgo: { presente: boolean; descripcion: string; cita: string; afirmacionId: string };
  sugerencias: { sobre: string; sugerencia: string }[];
};
