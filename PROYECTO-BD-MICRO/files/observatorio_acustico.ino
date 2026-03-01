/*
 ╔══════════════════════════════════════════════════════════════════╗
 ║   OBSERVATORIO DE CONTAMINACIÓN ACÚSTICA Y VIBRACIÓN             ║
 ║   Proyecto 2 — Smart City & Seguridad Industrial                 ║
 ║   Profesores: Adrián Marín / Maryon Torres                       ║
 ╠══════════════════════════════════════════════════════════════════╣
 ║  PLATAFORMA:   Arduino UNO Q (STM32U585 + Qualcomm QRB2210)      ║
 ║  SENSORES:     INMP441 (I2S), MPU-6050 (I2C), BME280 (I2C)      ║
 ║  ACTUADORES:   LCD 16x2 I2C, LEDs 5mm, Buzzer piezoeléctrico     ║
 ║  CONECTIVIDAD: Wi-Fi 5 integrado → MariaDB via API REST           ║
 ╠══════════════════════════════════════════════════════════════════╣
 ║  DIAGRAMA DE PINES:                                               ║
 ║                                                                   ║
 ║  INMP441 (I2S digital):                                           ║
 ║    VDD  → 3.3V                                                    ║
 ║    GND  → GND                                                     ║
 ║    SCK  → Pin 5  (I2S_SCK  / Arduino UNO Q)                      ║
 ║    WS   → Pin 25 (I2S_WS)                                         ║
 ║    SD   → Pin 8  (I2S_SD)                                         ║
 ║    L/R  → GND   (canal izquierdo)                                 ║
 ║                                                                   ║
 ║  MPU-6050 (I2C):                                                  ║
 ║    VCC  → 3.3V                                                    ║
 ║    GND  → GND                                                     ║
 ║    SDA  → A4                                                      ║
 ║    SCL  → A5                                                      ║
 ║    AD0  → GND  (dirección 0x68)                                   ║
 ║                                                                   ║
 ║  BME280 (I2C):                                                    ║
 ║    VCC  → 3.3V                                                    ║
 ║    GND  → GND                                                     ║
 ║    SDA  → A4  (mismo bus I2C, dirección 0x76)                    ║
 ║    SCL  → A5                                                      ║
 ║                                                                   ║
 ║  LCD 16x2 I2C:                                                    ║
 ║    VCC  → 5V                                                      ║
 ║    GND  → GND                                                     ║
 ║    SDA  → A4                                                      ║
 ║    SCL  → A5                                                      ║
 ║                                                                   ║
 ║  LEDs (con resistencia 220Ω en serie):                            ║
 ║    Verde    → Pin 10                                              ║
 ║    Amarillo → Pin 11                                              ║
 ║    Rojo     → Pin 12                                              ║
 ║                                                                   ║
 ║  Buzzer piezoeléctrico:                                           ║
 ║    + → Pin 9                                                      ║
 ║    - → GND                                                        ║
 ║                                                                   ║
 ║  Botones selección región (con resistencia 10kΩ a GND):          ║
 ║    Chitré   → Pin 2                                               ║
 ║    David    → Pin 3                                               ║
 ║    Arraiján → Pin 4                                               ║
 ║    Panamá   → Pin 6                                               ║
 ║                                                                   ║
 ║  Interruptor ON/OFF → Pin 7 (con pull-up interno)                 ║
 ╠══════════════════════════════════════════════════════════════════╣
 ║  LIBRERÍAS REQUERIDAS (Arduino IDE → Sketch → Manage Libraries): ║
 ║    · "WiFiS3"           (incluida con Arduino UNO R4/Q)           ║
 ║    · "LiquidCrystal_I2C" by Frank de Brabander                   ║
 ║    · "Adafruit BME280"  by Adafruit                               ║
 ║    · "Adafruit Unified Sensor" by Adafruit (dependencia)          ║
 ║    · "MPU6050_light"    by rfetick                                ║
 ║    · "ArduinoJson"      by Benoit Blanchon (v6.x)                 ║
 ║    · "I2S"              incluida en el core del Arduino UNO Q     ║
 ╚══════════════════════════════════════════════════════════════════╝
*/

// ── INCLUDES ────────────────────────────────────────────────────────
#include <Wire.h>
#include <WiFiS3.h>              // Wi-Fi 5 integrado del Arduino UNO Q
#include <WiFiSSLClient.h>
#include <I2S.h>                 // I2S para INMP441
#include <LiquidCrystal_I2C.h>
#include <Adafruit_BME280.h>
#include <Adafruit_Sensor.h>
#include <MPU6050_light.h>
#include <ArduinoJson.h>

// ════════════════════════════════════════════════════════════════════
//  ⚙️  CONFIGURACIÓN — EDITAR AQUÍ
// ════════════════════════════════════════════════════════════════════
const char* WIFI_SSID     = "TU_RED_WIFI";
const char* WIFI_PASS     = "TU_PASSWORD";
const char* API_HOST      = "tu-servidor.com";       // IP o dominio
const int   API_PORT      = 3000;
const char* API_ENDPOINT  = "/api/medicion";
const char* API_KEY       = "CLAVE_SECRETA_API";     // Header x-api-key
// ════════════════════════════════════════════════════════════════════

// ── PINES ────────────────────────────────────────────────────────────
#define PIN_LED_VERDE     10
#define PIN_LED_AMARILLO  11
#define PIN_LED_ROJO      12
#define PIN_BUZZER        9
#define PIN_BTN_R1        2    // Chitré
#define PIN_BTN_R2        3    // David
#define PIN_BTN_R3        4    // Arraiján
#define PIN_BTN_R4        6    // Panamá
#define PIN_SWITCH        7    // ON/OFF

// ── INMP441 I2S ──────────────────────────────────────────────────────
#define I2S_SCK_PIN       5
#define I2S_WS_PIN        25
#define I2S_SD_PIN        8
#define I2S_SAMPLE_RATE   16000
#define I2S_BUFFER_SIZE   512

// ── UMBRALES ACÚSTICOS (dB) ──────────────────────────────────────────
#define UMBRAL_VERDE      60.0   // ≤ 60 dB  → Zona Segura
#define UMBRAL_AMARILLO   75.0   // ≤ 75 dB  → Tolerable
#define UMBRAL_ROJO       85.0   // ≤ 85 dB  → Riesgo Auditivo
#define UMBRAL_ALERTA     90.0   // > 90 dB  → Contaminación Alta
#define TIEMPO_ALERTA_MS  (15UL * 60UL * 1000UL)   // 15 minutos

// ── UMBRAL VIBRACIÓN ─────────────────────────────────────────────────
#define UMBRAL_VIB        1.5    // m/s² → vibración notable

// ── INTERVALOS ───────────────────────────────────────────────────────
#define INTERVALO_MUESTRA 5000   // ms entre mediciones
#define INTERVALO_WIFI    30000  // ms entre reconexiones WiFi

// ── OBJETOS ──────────────────────────────────────────────────────────
LiquidCrystal_I2C lcd(0x27, 16, 2);
Adafruit_BME280   bme;
MPU6050           mpu(Wire);
WiFiClient        wifiClient;

// ── VARIABLES GLOBALES ────────────────────────────────────────────────
const char* regiones[]  = { "Chitre", "David", "Arraijan", "Panama" };
const char* regionLabel[] = { "CHITRE", "DAVID", "ARRAIJAN", "PANAMA" };
int    regionActual     = 0;
float  dB_actual        = 0.0;
float  vibracion_actual = 0.0;
float  temperatura      = 0.0;
float  humedad          = 0.0;
float  presion          = 0.0;
unsigned long ultimaMuestra   = 0;
unsigned long tiempoExceso    = 0;
unsigned long ultimaReconex   = 0;
bool   alertaEnviada    = false;
bool   sistemaActivo    = true;
bool   wifiConectado    = false;
int32_t i2sBuffer[I2S_BUFFER_SIZE];

// ════════════════════════════════════════════════════════════════════
//  SETUP
// ════════════════════════════════════════════════════════════════════
void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println(F("\n[BOOT] Observatorio Acustico v2.0"));

  // ── Pines de salida ─────────────────────────────────────────────
  pinMode(PIN_LED_VERDE,    OUTPUT);
  pinMode(PIN_LED_AMARILLO, OUTPUT);
  pinMode(PIN_LED_ROJO,     OUTPUT);
  pinMode(PIN_BUZZER,       OUTPUT);

  // ── Pines de entrada con pull-up ────────────────────────────────
  pinMode(PIN_BTN_R1, INPUT_PULLUP);
  pinMode(PIN_BTN_R2, INPUT_PULLUP);
  pinMode(PIN_BTN_R3, INPUT_PULLUP);
  pinMode(PIN_BTN_R4, INPUT_PULLUP);
  pinMode(PIN_SWITCH,  INPUT_PULLUP);

  // ── LCD ─────────────────────────────────────────────────────────
  Wire.begin();
  lcd.init();
  lcd.backlight();
  lcdMensaje("Obs. Acustico", "Iniciando...");

  // ── BME280 ──────────────────────────────────────────────────────
  if (!bme.begin(0x76)) {
    Serial.println(F("[ERROR] BME280 no encontrado (0x76)"));
    lcdMensaje("BME280 ERROR", "Verificar cable");
    delay(2000);
  } else {
    Serial.println(F("[OK] BME280 listo"));
  }

  // ── MPU-6050 ────────────────────────────────────────────────────
  byte mpuStatus = mpu.begin();
  if (mpuStatus != 0) {
    Serial.print(F("[ERROR] MPU6050 codigo: ")); Serial.println(mpuStatus);
    lcdMensaje("MPU6050 ERROR", "Verificar cable");
    delay(2000);
  } else {
    Serial.println(F("[OK] MPU6050 calibrando..."));
    lcdMensaje("MPU6050", "Calibrando...");
    mpu.calcOffsets(true, true);
    Serial.println(F("[OK] MPU6050 listo"));
  }

  // ── INMP441 I2S ─────────────────────────────────────────────────
  I2S.setAllPins(I2S_SCK_PIN, I2S_WS_PIN, I2S_SD_PIN, -1, -1);
  if (!I2S.begin(I2S_PHILIPS_MODE, I2S_SAMPLE_RATE, 32)) {
    Serial.println(F("[ERROR] INMP441 I2S no iniciado"));
    lcdMensaje("INMP441 ERROR", "Verificar pines");
    delay(2000);
  } else {
    Serial.println(F("[OK] INMP441 I2S listo"));
  }

  // ── WiFi ─────────────────────────────────────────────────────────
  lcdMensaje("Conectando WiFi", WIFI_SSID);
  conectarWiFi();

  // ── Inicio OK ────────────────────────────────────────────────────
  beepOK();
  lcdMensaje("Sistema Listo", regionLabel[regionActual]);
  delay(1500);
}

// ════════════════════════════════════════════════════════════════════
//  LOOP PRINCIPAL
// ════════════════════════════════════════════════════════════════════
void loop() {
  // ── Control ON/OFF físico ───────────────────────────────────────
  if (digitalRead(PIN_SWITCH) == LOW) {
    if (sistemaActivo) {
      sistemaActivo = false;
      apagarLEDs(); noTone(PIN_BUZZER);
      lcdMensaje("Sistema OFF", "Interruptor OFF");
    }
    delay(100);
    return;
  }
  if (!sistemaActivo) {
    sistemaActivo = true;
    lcdMensaje("Sistema ON", regionLabel[regionActual]);
    delay(500);
  }

  // ── Selección de región por botones ─────────────────────────────
  verificarBotones();

  // ── Reconexión WiFi periódica ────────────────────────────────────
  if (!wifiConectado && millis() - ultimaReconex > INTERVALO_WIFI) {
    ultimaReconex = millis();
    conectarWiFi();
  }

  // ── Ciclo de medición ────────────────────────────────────────────
  if (millis() - ultimaMuestra >= INTERVALO_MUESTRA) {
    ultimaMuestra = millis();

    // 1. Leer todos los sensores
    dB_actual        = leerDecibeles_I2S();
    vibracion_actual = leerVibracion();
    leerBME280();

    // 2. Actualizar visualización local
    actualizarLCD();
    actualizarLEDs();

    // 3. Enviar datos a la API (MariaDB)
    if (wifiConectado) enviarDatosAPI();

    // 4. Gestionar alertas (>15 min sobre umbral → email)
    gestionarAlertas();

    // 5. Log serial
    imprimirSerial();
  }
}

// ════════════════════════════════════════════════════════════════════
//  LECTURA INMP441 — I2S Digital → dBFS calibrado
// ════════════════════════════════════════════════════════════════════
float leerDecibeles_I2S() {
  // Leer muestras I2S del INMP441
  int muestrasLeidas = 0;
  double sumaCuadrados = 0.0;

  // El INMP441 en modo Philips I2S retorna 32 bits, datos en bits 18–23
  for (int i = 0; i < I2S_BUFFER_SIZE; i++) {
    int32_t muestra = 0;
    int bytes = I2S.read(&muestra, sizeof(muestra));
    if (bytes == sizeof(muestra)) {
      // Extraer valor de 24 bits (bits 18-1 del word de 32)
      int32_t valor = (muestra >> 14);
      sumaCuadrados += (double)valor * (double)valor;
      muestrasLeidas++;
    }
  }

  if (muestrasLeidas == 0) return 0.0;

  double rms = sqrt(sumaCuadrados / muestrasLeidas);

  // Convertir RMS a dBFS y luego a dBSPL
  // El INMP441 tiene sensibilidad de -26 dBFS a 94 dBSPL
  // Ecuación: dBSPL = 20*log10(rms / refFullScale) + 94 + 26
  // refFullScale para 24-bit = 2^23 = 8388608
  const double REF_FULL_SCALE = 8388608.0;
  const double SENS_OFFSET    = 120.0;  // 94 + 26 dB

  if (rms < 1.0) return 30.0;  // evitar log(0)

  double dBSPL = 20.0 * log10(rms / REF_FULL_SCALE) + SENS_OFFSET;
  dBSPL = constrain(dBSPL, 30.0, 120.0);

  return (float)dBSPL;
}

// ════════════════════════════════════════════════════════════════════
//  LECTURA MPU-6050 — Vibración (magnitud aceleración m/s²)
// ════════════════════════════════════════════════════════════════════
float leerVibracion() {
  mpu.update();
  float ax = mpu.getAccX();
  float ay = mpu.getAccY();
  float az = mpu.getAccZ() - 1.0;  // remover gravedad
  // Convertir g a m/s² (1g = 9.81 m/s²)
  float magnitud = sqrt(ax*ax + ay*ay + az*az) * 9.81;
  return magnitud;
}

// ════════════════════════════════════════════════════════════════════
//  LECTURA BME280 — Temperatura, Humedad, Presión
// ════════════════════════════════════════════════════════════════════
void leerBME280() {
  float t = bme.readTemperature();
  float h = bme.readHumidity();
  float p = bme.readPressure() / 100.0F; // hPa
  if (!isnan(t)) temperatura = t;
  if (!isnan(h)) humedad     = h;
  if (!isnan(p)) presion     = p;
}

// ════════════════════════════════════════════════════════════════════
//  CLASIFICAR NIVEL DE RIESGO
// ════════════════════════════════════════════════════════════════════
struct NivelInfo {
  const char* label;
  const char* color;  // para logging
};

NivelInfo clasificar(float dB) {
  if (dB <= UMBRAL_VERDE)    return { "Zona Segura",       "VERDE"    };
  if (dB <= UMBRAL_AMARILLO) return { "Tolerable",          "AMARILLO" };
  if (dB <= UMBRAL_ROJO)     return { "Riesgo Auditivo",    "ROJO"     };
  return                            { "Contaminacion Alta", "ROJO"     };
}

// ════════════════════════════════════════════════════════════════════
//  LCD
// ════════════════════════════════════════════════════════════════════
void lcdMensaje(const char* linea1, const char* linea2) {
  lcd.clear();
  lcd.setCursor(0, 0); lcd.print(linea1);
  lcd.setCursor(0, 1); lcd.print(linea2);
}

void actualizarLCD() {
  NivelInfo niv = clasificar(dB_actual);
  lcd.clear();

  // Línea 0: Región | dB valor
  lcd.setCursor(0, 0);
  String l0 = String(regionLabel[regionActual]).substring(0, 7);
  l0 += " ";
  l0 += String(dB_actual, 1);
  l0 += "dB";
  lcd.print(l0.substring(0, 16));

  // Línea 1: Diagnóstico
  lcd.setCursor(0, 1);
  String l1 = String(niv.label);
  lcd.print(l1.substring(0, 16));
}

// ════════════════════════════════════════════════════════════════════
//  LEDs DE ESTADO
// ════════════════════════════════════════════════════════════════════
void actualizarLEDs() {
  apagarLEDs();
  if      (dB_actual <= UMBRAL_VERDE)    digitalWrite(PIN_LED_VERDE, HIGH);
  else if (dB_actual <= UMBRAL_AMARILLO) digitalWrite(PIN_LED_AMARILLO, HIGH);
  else                                   digitalWrite(PIN_LED_ROJO, HIGH);
}

void apagarLEDs() {
  digitalWrite(PIN_LED_VERDE, LOW);
  digitalWrite(PIN_LED_AMARILLO, LOW);
  digitalWrite(PIN_LED_ROJO, LOW);
}

// ════════════════════════════════════════════════════════════════════
//  BUZZER
// ════════════════════════════════════════════════════════════════════
void beepOK() {
  tone(PIN_BUZZER, 1000, 150); delay(200);
  tone(PIN_BUZZER, 1500, 150); delay(200);
}

void beepAlerta() {
  for (int i = 0; i < 5; i++) {
    tone(PIN_BUZZER, 2500, 200);
    delay(400);
  }
}

// ════════════════════════════════════════════════════════════════════
//  BOTONES DE REGIÓN
// ════════════════════════════════════════════════════════════════════
void verificarBotones() {
  if (digitalRead(PIN_BTN_R1) == LOW) { setRegion(0); delay(300); }
  if (digitalRead(PIN_BTN_R2) == LOW) { setRegion(1); delay(300); }
  if (digitalRead(PIN_BTN_R3) == LOW) { setRegion(2); delay(300); }
  if (digitalRead(PIN_BTN_R4) == LOW) { setRegion(3); delay(300); }
}

void setRegion(int idx) {
  regionActual = idx;
  tiempoExceso  = 0;
  alertaEnviada = false;
  Serial.print(F("[REGION] ")); Serial.println(regiones[idx]);
  lcdMensaje("Region:", regionLabel[idx]);
  delay(1000);
}

// ════════════════════════════════════════════════════════════════════
//  GESTIÓN DE ALERTAS — 15 min sobre umbral → trigger email via API
// ════════════════════════════════════════════════════════════════════
void gestionarAlertas() {
  if (dB_actual > UMBRAL_ALERTA) {
    if (tiempoExceso == 0) {
      tiempoExceso  = millis();
      alertaEnviada = false;
      beepAlerta();
    } else if (!alertaEnviada && (millis() - tiempoExceso >= TIEMPO_ALERTA_MS)) {
      // Han pasado 15 minutos → enviar alerta por correo via API
      if (wifiConectado) enviarAlertaAPI();
      alertaEnviada = true;
    }
  } else {
    tiempoExceso  = 0;
    alertaEnviada = false;
  }
}

// ════════════════════════════════════════════════════════════════════
//  WiFi
// ════════════════════════════════════════════════════════════════════
void conectarWiFi() {
  Serial.print(F("[WiFi] Conectando a ")); Serial.println(WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  int intentos = 0;
  while (WiFi.status() != WL_CONNECTED && intentos < 20) {
    delay(500); intentos++;
    Serial.print('.');
  }

  if (WiFi.status() == WL_CONNECTED) {
    wifiConectado = true;
    Serial.print(F("\n[WiFi] Conectado. IP: "));
    Serial.println(WiFi.localIP());
    beepOK();
  } else {
    wifiConectado = false;
    Serial.println(F("\n[WiFi] Fallo de conexion - modo offline"));
  }
}

// ════════════════════════════════════════════════════════════════════
//  ENVIAR MEDICIÓN A LA API (POST /api/medicion)
// ════════════════════════════════════════════════════════════════════
void enviarDatosAPI() {
  NivelInfo niv = clasificar(dB_actual);

  // Construir JSON con ArduinoJson
  StaticJsonDocument<256> doc;
  doc["region"]      = regiones[regionActual];
  doc["dB"]          = serialized(String(dB_actual, 2));
  doc["vibracion"]   = serialized(String(vibracion_actual, 4));
  doc["temperatura"] = serialized(String(temperatura, 2));
  doc["humedad"]     = serialized(String(humedad, 2));
  doc["presion"]     = serialized(String(presion, 2));
  doc["nivel"]       = niv.label;

  String body;
  serializeJson(doc, body);

  Serial.print(F("[API] POST ")); Serial.println(body);

  if (!wifiClient.connect(API_HOST, API_PORT)) {
    Serial.println(F("[API] Error de conexion"));
    wifiConectado = false;
    return;
  }

  // HTTP Request
  wifiClient.print(F("POST "));
  wifiClient.print(API_ENDPOINT);
  wifiClient.println(F(" HTTP/1.1"));
  wifiClient.print(F("Host: ")); wifiClient.println(API_HOST);
  wifiClient.println(F("Content-Type: application/json"));
  wifiClient.println(F("Connection: close"));
  wifiClient.print(F("x-api-key: ")); wifiClient.println(API_KEY);
  wifiClient.print(F("Content-Length: ")); wifiClient.println(body.length());
  wifiClient.println();
  wifiClient.print(body);

  // Leer respuesta (timeout 3s)
  unsigned long t = millis();
  while (!wifiClient.available() && millis() - t < 3000);

  String respuesta = "";
  while (wifiClient.available()) {
    respuesta += (char)wifiClient.read();
  }
  wifiClient.stop();

  if (respuesta.indexOf("201") > 0 || respuesta.indexOf("200") > 0) {
    Serial.println(F("[API] Datos enviados correctamente"));
  } else {
    Serial.print(F("[API] Respuesta: ")); Serial.println(respuesta.substring(0, 80));
  }
}

// ════════════════════════════════════════════════════════════════════
//  ENVIAR ALERTA A LA API (POST /api/alerta)
//  El backend Node.js se encarga de enviar el email via Gmail SMTP
// ════════════════════════════════════════════════════════════════════
void enviarAlertaAPI() {
  StaticJsonDocument<256> doc;
  doc["region"]   = regiones[regionActual];
  doc["dB"]       = serialized(String(dB_actual, 1));
  doc["nivel"]    = "Contaminacion Alta";
  doc["minutos"]  = 15;
  doc["vibracion"]= serialized(String(vibracion_actual, 3));

  String body;
  serializeJson(doc, body);

  if (!wifiClient.connect(API_HOST, API_PORT)) return;

  wifiClient.print(F("POST /api/alerta HTTP/1.1\r\n"));
  wifiClient.print(F("Host: ")); wifiClient.println(API_HOST);
  wifiClient.println(F("Content-Type: application/json"));
  wifiClient.println(F("Connection: close"));
  wifiClient.print(F("x-api-key: ")); wifiClient.println(API_KEY);
  wifiClient.print(F("Content-Length: ")); wifiClient.println(body.length());
  wifiClient.println();
  wifiClient.print(body);

  delay(2000);
  wifiClient.stop();

  Serial.println(F("[ALERTA] Enviada al servidor para email"));

  // Parpadeo de alerta en LCD
  for (int i = 0; i < 4; i++) {
    lcd.noBacklight(); delay(300);
    lcd.backlight();   delay(300);
  }
}

// ════════════════════════════════════════════════════════════════════
//  LOG SERIAL
// ════════════════════════════════════════════════════════════════════
void imprimirSerial() {
  NivelInfo niv = clasificar(dB_actual);
  Serial.println(F("──────────────────────────────"));
  Serial.print(F(" Region:     ")); Serial.println(regiones[regionActual]);
  Serial.print(F(" Nivel dB:   ")); Serial.print(dB_actual, 1); Serial.println(F(" dB"));
  Serial.print(F(" Vibracion:  ")); Serial.print(vibracion_actual, 3); Serial.println(F(" m/s²"));
  Serial.print(F(" Temp:       ")); Serial.print(temperatura, 1); Serial.println(F(" °C"));
  Serial.print(F(" Humedad:    ")); Serial.print(humedad, 0); Serial.println(F(" %"));
  Serial.print(F(" Presion:    ")); Serial.print(presion, 1); Serial.println(F(" hPa"));
  Serial.print(F(" Estado:     ")); Serial.println(niv.label);
  Serial.print(F(" WiFi:       ")); Serial.println(wifiConectado ? "Conectado" : "Offline");
  Serial.println(F("──────────────────────────────"));
}
