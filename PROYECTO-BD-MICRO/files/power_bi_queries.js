// ══════════════════════════════════════════════════════════════════
//  POWER BI — INSTRUCCIONES Y SCRIPTS M (Power Query)
//  Observatorio de Contaminación Acústica y Vibración
// ══════════════════════════════════════════════════════════════════
//  CÓMO USAR ESTOS SCRIPTS EN POWER BI:
//  1. Abrir Power BI Desktop
//  2. Inicio → Obtener datos → Consulta en blanco
//  3. Vista → Editor avanzado
//  4. Pegar el script M correspondiente y hacer clic en Listo
//  5. Nombrar la consulta según el comentario de cada bloque
// ══════════════════════════════════════════════════════════════════

// ────────────────────────────────────────────────────────────────
// CONSULTA 1: "MedicionesRaw"
// Tabla principal con todas las mediciones (últimos 30 días)
// ────────────────────────────────────────────────────────────────
/*
let
    // Cambiar la URL por la IP real de tu servidor
    URL_BASE = "http://TU_SERVIDOR_IP:3000",

    Origen = Json.Document(
        Web.Contents(URL_BASE & "/api/powerbi/mediciones-raw?dias=30")
    ),
    
    // Convertir lista JSON a tabla
    #"Convertido a tabla" = Table.FromList(
        Origen, 
        Splitter.SplitByNothing(), 
        null, null, 
        ExtraValues.Error
    ),
    
    // Expandir columnas del objeto JSON
    #"Columnas expandidas" = Table.ExpandRecordColumn(
        #"Convertido a tabla", "Column1",
        {"Timestamp", "Region", "Decibeles", "Nivel", 
         "Vibracion_ms2", "Temperatura_C", "Humedad_pct", "Presion_hPa"},
        {"Timestamp", "Region", "Decibeles", "Nivel",
         "Vibracion_ms2", "Temperatura_C", "Humedad_pct", "Presion_hPa"}
    ),
    
    // Cambiar tipos de datos
    #"Tipos cambiados" = Table.TransformColumnTypes(
        #"Columnas expandidas", {
            {"Timestamp",     type datetime},
            {"Region",        type text},
            {"Decibeles",     type number},
            {"Nivel",         type text},
            {"Vibracion_ms2", type number},
            {"Temperatura_C", type number},
            {"Humedad_pct",   type number},
            {"Presion_hPa",   type number}
        }
    ),
    
    // Agregar columna de Color Semáforo para formato condicional
    #"Color agregado" = Table.AddColumn(
        #"Tipos cambiados", "ColorSemaforo",
        each if [Decibeles] <= 60 then "Verde"
             else if [Decibeles] <= 75 then "Amarillo"
             else "Rojo",
        type text
    ),
    
    // Agregar columna Código de Color (para gráficos)
    #"Codigo color" = Table.AddColumn(
        #"Color agregado", "CodigoHex",
        each if [Decibeles] <= 60 then "#00C853"
             else if [Decibeles] <= 75 then "#FFD600"
             else "#FF3C3C",
        type text
    ),
    
    // Agregar columna Hora del día
    #"Hora agregada" = Table.AddColumn(
        #"Codigo color", "HoraDelDia",
        each Time.Hour(DateTime.Time([Timestamp])),
        Int64.Type
    ),
    
    // Agregar columna Período del día
    #"Periodo dia" = Table.AddColumn(
        #"Hora agregada", "PeriodoDia",
        each if [HoraDelDia] < 6 then "Madrugada"
             else if [HoraDelDia] < 12 then "Mañana"
             else if [HoraDelDia] < 18 then "Tarde"
             else "Noche",
        type text
    )

in
    #"Periodo dia"
*/

// ────────────────────────────────────────────────────────────────
// CONSULTA 2: "ResumenRegion"
// Tabla de resumen por región (para mapa de calor y KPIs)
// ────────────────────────────────────────────────────────────────
/*
let
    URL_BASE = "http://TU_SERVIDOR_IP:3000",

    Origen = Json.Document(
        Web.Contents(URL_BASE & "/api/resumen")
    ),
    
    #"Convertido a tabla" = Table.FromList(
        Origen, Splitter.SplitByNothing(), null, null, ExtraValues.Error
    ),
    
    #"Columnas expandidas" = Table.ExpandRecordColumn(
        #"Convertido a tabla", "Column1",
        {"region", "provincia", "latitud", "longitud",
         "promedio_dB", "maximo_dB", "minimo_dB",
         "promedio_vibracion", "max_vibracion",
         "promedio_temp", "promedio_humedad",
         "total_muestras", "muestras_criticas", "ultima_muestra"},
        {"Region", "Provincia", "Latitud", "Longitud",
         "Promedio_dB", "Maximo_dB", "Minimo_dB",
         "Promedio_Vibracion", "Max_Vibracion",
         "Promedio_Temp", "Promedio_Humedad",
         "Total_Muestras", "Muestras_Criticas", "Ultima_Muestra"}
    ),
    
    #"Tipos cambiados" = Table.TransformColumnTypes(
        #"Columnas expandidas", {
            {"Region",            type text},
            {"Provincia",         type text},
            {"Latitud",           type number},
            {"Longitud",          type number},
            {"Promedio_dB",       type number},
            {"Maximo_dB",         type number},
            {"Minimo_dB",         type number},
            {"Promedio_Vibracion",type number},
            {"Max_Vibracion",     type number},
            {"Promedio_Temp",     type number},
            {"Promedio_Humedad",  type number},
            {"Total_Muestras",    Int64.Type},
            {"Muestras_Criticas", Int64.Type},
            {"Ultima_Muestra",    type datetime}
        }
    ),
    
    // Porcentaje de criticidad
    #"Pct criticidad" = Table.AddColumn(
        #"Tipos cambiados", "Pct_Critico",
        each if [Total_Muestras] > 0 
             then Number.Round([Muestras_Criticas] / [Total_Muestras] * 100, 1)
             else 0,
        type number
    )

in
    #"Pct criticidad"
*/

// ────────────────────────────────────────────────────────────────
// CONSULTA 3: "SerieHoraria"
// Serie temporal por hora (para gráfica de líneas)
// ────────────────────────────────────────────────────────────────
/*
let
    URL_BASE = "http://TU_SERVIDOR_IP:3000",

    Origen = Json.Document(
        Web.Contents(URL_BASE & "/api/serie-horaria?dias=7")
    ),
    
    #"Convertido a tabla" = Table.FromList(
        Origen, Splitter.SplitByNothing(), null, null, ExtraValues.Error
    ),
    
    #"Columnas expandidas" = Table.ExpandRecordColumn(
        #"Convertido a tabla", "Column1",
        {"region", "hora", "promedio_dB", "pico_dB", "promedio_vibracion", "muestras"},
        {"Region", "Hora", "Promedio_dB", "Pico_dB", "Promedio_Vibracion", "Muestras"}
    ),
    
    #"Tipos cambiados" = Table.TransformColumnTypes(
        #"Columnas expandidas", {
            {"Region",             type text},
            {"Hora",               type datetime},
            {"Promedio_dB",        type number},
            {"Pico_dB",            type number},
            {"Promedio_Vibracion", type number},
            {"Muestras",           Int64.Type}
        }
    )

in
    #"Tipos cambiados"
*/

// ────────────────────────────────────────────────────────────────
// CONSULTA 4: "Alertas"
// Historial de alertas generadas
// ────────────────────────────────────────────────────────────────
/*
let
    URL_BASE = "http://TU_SERVIDOR_IP:3000",

    Origen = Json.Document(
        Web.Contents(URL_BASE & "/api/alertas")
    ),
    
    #"Convertido a tabla" = Table.FromList(
        Origen, Splitter.SplitByNothing(), null, null, ExtraValues.Error
    ),
    
    #"Columnas expandidas" = Table.ExpandRecordColumn(
        #"Convertido a tabla", "Column1",
        {"id", "timestamp", "region", "dB", "nivel",
         "minutos_exceso", "email_enviado"},
        {"ID", "Timestamp", "Region", "Decibeles", "Nivel",
         "Minutos_Exceso", "Email_Enviado"}
    ),
    
    #"Tipos cambiados" = Table.TransformColumnTypes(
        #"Columnas expandidas", {
            {"ID",             Int64.Type},
            {"Timestamp",      type datetime},
            {"Region",         type text},
            {"Decibeles",      type number},
            {"Nivel",          type text},
            {"Minutos_Exceso", Int64.Type},
            {"Email_Enviado",  type logical}
        }
    )

in
    #"Tipos cambiados"
*/

// ════════════════════════════════════════════════════════════════════
//  MEDIDAS DAX — Crear en Power BI (Modelado → Nueva medida)
// ════════════════════════════════════════════════════════════════════

/*
MEDIDA 1: Promedio dB actual
──────────────────────────
Promedio_dB = AVERAGE(MedicionesRaw[Decibeles])

MEDIDA 2: Máximo dB
──────────────────
Maximo_dB = MAX(MedicionesRaw[Decibeles])

MEDIDA 3: % Muestras en zona roja
──────────────────────────────────
Pct_Zona_Roja = 
    DIVIDE(
        COUNTROWS(FILTER(MedicionesRaw, MedicionesRaw[Decibeles] > 85)),
        COUNTROWS(MedicionesRaw),
        0
    ) * 100

MEDIDA 4: Total alertas
────────────────────────
Total_Alertas = COUNTROWS(Alertas)

MEDIDA 5: Nivel de riesgo calculado (texto dinámico)
─────────────────────────────────────────────────────
Nivel_Riesgo = 
    VAR PromDB = [Promedio_dB]
    RETURN
        IF(PromDB <= 60, "🟢 ZONA SEGURA",
        IF(PromDB <= 75, "🟡 TOLERABLE",
        IF(PromDB <= 85, "🔴 RIESGO AUDITIVO",
                         "🔴 CONTAMINACIÓN ALTA")))

MEDIDA 6: Índice de vibración promedio
───────────────────────────────────────
Promedio_Vibracion = 
    ROUND(AVERAGE(MedicionesRaw[Vibracion_ms2]), 3)

MEDIDA 7: Temperatura promedio
───────────────────────────────
Promedio_Temp = 
    ROUND(AVERAGE(MedicionesRaw[Temperatura_C]), 1)

MEDIDA 8: Última actualización
───────────────────────────────
Ultima_Actualizacion = 
    FORMAT(MAX(MedicionesRaw[Timestamp]), "DD/MM/YYYY HH:MM:SS")
*/

// ════════════════════════════════════════════════════════════════════
//  INSTRUCCIONES PARA CONSTRUIR EL DASHBOARD EN POWER BI
// ════════════════════════════════════════════════════════════════════

/*
📊 VISUALIZACIONES RECOMENDADAS:

PÁGINA 1: "Monitoreo en Tiempo Real"
┌─────────────────────────────────────────────────────┐
│  [Tarjeta] Promedio dB     [Tarjeta] Máximo dB       │
│  [Tarjeta] Nivel Riesgo    [Tarjeta] Última Medición │
│                                                       │
│  [Gráfico de Líneas]                                 │
│   Eje X: Hora  |  Eje Y: Promedio_dB                │
│   Leyenda: Region   (datos de SerieHoraria)          │
│                                                       │
│  [Segmentador] Región       [Segmentador] Fecha      │
└─────────────────────────────────────────────────────┘

PÁGINA 2: "Mapa de Calor Panamá"
┌─────────────────────────────────────────────────────┐
│  [Mapa de Burbujas ArcGIS o Mapa Relleno]            │
│   Latitud: Latitud  |  Longitud: Longitud            │
│   Tamaño: Promedio_dB  |  Color: Pct_Critico         │
│   Información: Region, Promedio_dB, Nivel            │
│                                                       │
│  [Tabla] ResumenRegion                               │
│   Columnas: Region, Provincia, Promedio_dB,          │
│             Maximo_dB, Total_Muestras, Pct_Critico   │
│   Formato condicional en Promedio_dB:                │
│     ≤60 → Verde  |  61-75 → Amarillo  |  >75 → Rojo │
└─────────────────────────────────────────────────────┘

PÁGINA 3: "Análisis Multivariable"
┌─────────────────────────────────────────────────────┐
│  [Gráfico de Barras Apiladas]                        │
│   Distribución por Nivel y Región                    │
│   (datos de v_distribucion_nivel via /api/distribucion)│
│                                                       │
│  [Dispersión / Scatter]                              │
│   Eje X: Temperatura_C  |  Eje Y: Decibeles          │
│   Tamaño: Vibracion_ms2  |  Color: Region            │
│                                                       │
│  [Gráfico de Anillo]                                 │
│   Valores: cantidad  |  Leyenda: nivel               │
└─────────────────────────────────────────────────────┘

PÁGINA 4: "Alertas y Reportes"
┌─────────────────────────────────────────────────────┐
│  [Tabla] Alertas                                     │
│   Columnas: Timestamp, Region, Decibeles,            │
│             Nivel, Minutos_Exceso, Email_Enviado     │
│                                                       │
│  [Gráfico de Barras] Alertas por región              │
│  [Gráfico de Líneas] dB promedio por semana          │
└─────────────────────────────────────────────────────┘

──────────────────────────────────────────────────────
ACTUALIZACIÓN AUTOMÁTICA:
Inicio → Actualizar → Programar actualización
  · Frecuencia: Cada 1 hora (o 30 min)
  · O usar modo "DirectQuery" con la API para tiempo real
──────────────────────────────────────────────────────

COLORES TEMA:
  Fondo oscuro:  #060A0F
  Azul primario: #00C6FF
  Verde:         #00C853
  Amarillo:      #FFD600
  Rojo:          #FF3C3C
  Texto:         #C8DDE8
*/
