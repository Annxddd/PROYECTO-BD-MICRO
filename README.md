# PROYECTO-BD-MICRO
Fase demo del proyecto "Observatorio de contaminación acustica y vibración"
## Proyecto 2 — Smart City & Seguridad Industrial · Panamá
**Materias:** Microprocesadores / Base de Datos  
**Profesores:** Adrián Marín / Maryon Torres

---

## 📦 Componentes del Proyecto

| Componente | Función | Conexión |
|---|---|---|
| **Arduino UNO Q** | Microcontrolador + Wi-Fi 5 integrado | — |
| **INMP441** | Micrófono digital I2S (dB precisos) | Pines 5, 25, 8 |
| **MPU-6050 (GY-521)** | Vibración mecánica | I2C: A4/A5 |
| **BME280** | Temperatura, Humedad, Presión | I2C: A4/A5 |
| **DHT11** | Temperatura/Humedad respaldo | Pin digital |
| **LCD 16x2 I2C** | Pantalla de estado local | I2C: A4/A5 |
| **LEDs 5mm x3** | Semáforo verde/amarillo/rojo | Pines 10, 11, 12 |
| **Buzzer piezoeléctrico** | Alerta sonora local | Pin 9 |
| **Botones x4** | Selección de región | Pines 2, 3, 4, 6 |
| **Interruptor** | ON/OFF del sistema | Pin 7 |

---

## 🗂️ Estructura de Archivos

```
observatorio/
├── arduino/
│   └── observatorio_acustico.ino   ← Código Arduino UNO Q
├── backend/
│   ├── server.js                   ← API Node.js + MariaDB + Gmail
│   ├── schema.sql                  ← Esquema completo de MariaDB
│   └── .env.example                ← Plantilla de configuración
└── powerbi_setup/
    └── power_bi_queries.js         ← Scripts M + DAX + instrucciones
```

---

## 🚀 Guía de Instalación Paso a Paso

### PASO 1: Base de Datos MariaDB

```bash
# Instalar MariaDB (Windows: descargar de mariadb.org)
# Linux:
sudo apt update && sudo apt install mariadb-server -y
sudo mysql_secure_installation

# Crear la base de datos
mysql -u root -p < schema.sql
```

Verificar:
```sql
USE observatorio_acustico;
SHOW TABLES;
-- Debe mostrar: mediciones, alertas, regiones, reportes_semanales
SELECT * FROM regiones;
-- Debe mostrar: Chitre, David, Arraijan, Panama
```

---

### PASO 2: Backend Node.js

```bash
# Instalar Node.js desde nodejs.org (versión 18+)

# Instalar dependencias
npm install express cors body-parser mariadb nodemailer dotenv express-rate-limit

# Configurar variables de entorno
cp .env.example .env
# Editar .env con tus datos reales
```

**Configurar Gmail:**
1. Ir a [myaccount.google.com](https://myaccount.google.com)
2. Seguridad → Verificación en dos pasos → **Activar**
3. Volver a Seguridad → **Contraseñas de aplicaciones**
4. Tipo: "Correo" → Nombre: "Observatorio Arduino"
5. Copiar los **16 caracteres** generados → pegar en `.env` como `GMAIL_APP_PASS`

```bash
# Iniciar servidor
node server.js

# Salida esperada:
# ✅ MariaDB conectado
# ✅ Gmail SMTP listo
# 🚀 API corriendo en http://localhost:3000
```

---

### PASO 3: Arduino UNO Q

**Instalar librerías en Arduino IDE** (Sketch → Manage Libraries):
- `LiquidCrystal_I2C` by Frank de Brabander
- `Adafruit BME280 Library` by Adafruit
- `Adafruit Unified Sensor` by Adafruit
- `MPU6050_light` by rfetick
- `ArduinoJson` by Benoit Blanchon (versión 6.x)
- `WiFiS3` (incluida con soporte Arduino UNO Q/R4)
- `I2S` (incluida en core)

**Configurar el código:**
```cpp
// En observatorio_acustico.ino, editar estas líneas:
const char* WIFI_SSID    = "TU_RED_WIFI";
const char* WIFI_PASS    = "TU_PASSWORD";
const char* API_HOST     = "192.168.X.X";  // IP de tu computadora
const int   API_PORT     = 3000;
const char* API_KEY      = "la_misma_clave_que_en_.env";
```

> **Nota:** Para obtener la IP de tu PC:
> - Windows: `ipconfig` → "Dirección IPv4"
> - Linux: `ip a` → inet

**Subir al Arduino:**
1. Herramientas → Placa → "Arduino UNO R4 WiFi" (compatible con UNO Q)
2. Puerto → Seleccionar el COM correspondiente
3. Subir (Ctrl+U)

---

### PASO 4: Power BI Desktop

1. Descargar **Power BI Desktop** (gratis) desde [powerbi.microsoft.com](https://powerbi.microsoft.com)
2. Inicio → **Obtener datos** → Consulta en blanco
3. Vista → **Editor avanzado**
4. Copiar cada script M del archivo `power_bi_queries.js` (busca los bloques entre `/* ... */`)
5. Reemplazar `TU_SERVIDOR_IP` con tu IP real
6. Crear las **Medidas DAX** indicadas en el archivo
7. Construir las 4 páginas del dashboard según las instrucciones

**Actualización automática:**
- Inicio → Actualizar → **Programar actualización**
- Frecuencia recomendada: cada 30 minutos

---

## 🔌 Diagrama de Conexiones INMP441

```
INMP441          Arduino UNO Q
────────         ─────────────
VDD    ───────── 3.3V
GND    ───────── GND
SCK    ───────── Pin 5  (I2S Clock)
WS     ───────── Pin 25 (Word Select)
SD     ───────── Pin 8  (Serial Data)
L/R    ───────── GND   (Selecciona canal izquierdo)
```

> ⚠️ El INMP441 opera a **3.3V**. No conectar a 5V.

---

## 📊 Endpoints de la API

| Método | Endpoint | Descripción |
|---|---|---|
| `POST` | `/api/medicion` | Recibir dato del Arduino |
| `POST` | `/api/alerta` | Registrar alerta + enviar email |
| `GET` | `/api/tiempo-real` | Última medición |
| `GET` | `/api/resumen` | Promedios por región (7 días) |
| `GET` | `/api/serie-horaria?dias=7` | Serie temporal |
| `GET` | `/api/distribucion` | Distribución por nivel |
| `GET` | `/api/alertas` | Historial alertas |
| `GET` | `/api/powerbi/mediciones-raw?dias=30` | Tabla plana para Power BI |
| `GET` | `/api/powerbi/dashboard` | JSON completo para Power BI |

---

## 🧪 Probar la API manualmente

```bash
# Simular una lectura del Arduino (PowerShell o curl):

curl -X POST http://localhost:3000/api/medicion \
  -H "Content-Type: application/json" \
  -H "x-api-key: tu_api_key_aqui" \
  -d '{"region":"Panama","dB":78.5,"vibracion":0.42,"temperatura":28.3,"humedad":65.1,"presion":1012.8,"nivel":"Tolerable"}'

# Respuesta esperada: {"id":1,"ok":true}
```

---

## 📧 Sistema de Alertas

| Trigger | Condición |
|---|---|
| **Alerta inmediata** | > 90 dB por más de 15 minutos continuos |
| **Buzzer local** | Instantáneo al superar 90 dB |
| **Email automático** | Con detalle, región, nivel y recomendaciones |
| **Reporte semanal** | Cada domingo 23:59 automáticamente |

---

## 🗃️ Vistas MariaDB para Power BI

| Vista | Uso |
|---|---|
| `v_ultimas_24h` | Dashboard tiempo real |
| `v_resumen_region` | Mapa de calor |
| `v_serie_horaria` | Gráfica de líneas |
| `v_distribucion_nivel` | Gráfico de dona / barras |
