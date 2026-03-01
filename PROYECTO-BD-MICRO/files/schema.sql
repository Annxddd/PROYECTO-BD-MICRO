-- ══════════════════════════════════════════════════════════════════
--  ESQUEMA MARIADB — Observatorio de Contaminación Acústica
--  Proyecto 2 · Smart City & Seguridad Industrial · Panamá
-- ══════════════════════════════════════════════════════════════════
--  INSTALAR MariaDB:
--    Windows: https://mariadb.org/download/
--    Linux:   sudo apt install mariadb-server
--
--  EJECUTAR este script:
--    mysql -u root -p < schema.sql
--    ó abrirlo en HeidiSQL / DBeaver / MySQL Workbench
-- ══════════════════════════════════════════════════════════════════

-- Crear base de datos
CREATE DATABASE IF NOT EXISTS observatorio_acustico
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE observatorio_acustico;

-- ──────────────────────────────────────────────────────────────────
--  TABLA: regiones — catálogo de zonas de muestreo
-- ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS regiones (
  id          TINYINT UNSIGNED  NOT NULL AUTO_INCREMENT,
  nombre      VARCHAR(50)       NOT NULL UNIQUE,
  provincia   VARCHAR(50)       NOT NULL,
  tipo        ENUM('urbano','rural','industrial','comercial','transporte') NOT NULL DEFAULT 'urbano',
  latitud     DECIMAL(9,6)      NULL,
  longitud    DECIMAL(9,6)      NULL,
  creado_en   DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB;

-- Insertar regiones del proyecto
INSERT IGNORE INTO regiones (nombre, provincia, tipo, latitud, longitud) VALUES
  ('Chitre',   'Herrera',     'urbano',      7.9667, -80.4333),
  ('David',    'Chiriqui',    'urbano',      8.4333, -82.4333),
  ('Arraijan', 'Panama Oeste','comercial',   8.9500, -79.7333),
  ('Panama',   'Panama',      'urbano',      8.9936, -79.5197);

-- ──────────────────────────────────────────────────────────────────
--  TABLA: mediciones — registro principal de sensores
-- ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mediciones (
  id            BIGINT UNSIGNED   NOT NULL AUTO_INCREMENT,
  timestamp     DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  region_id     TINYINT UNSIGNED  NOT NULL,
  region        VARCHAR(50)       NOT NULL,           -- desnormalizado para velocidad
  dB            DECIMAL(6,2)      NOT NULL,
  nivel         ENUM(
                  'Zona Segura',
                  'Tolerable',
                  'Riesgo Auditivo',
                  'Contaminacion Alta'
                ) NOT NULL DEFAULT 'Zona Segura',
  vibracion     DECIMAL(8,4)      NOT NULL DEFAULT 0.0000,  -- m/s²
  temperatura   DECIMAL(5,2)      NOT NULL DEFAULT 0.00,    -- °C
  humedad       DECIMAL(5,2)      NOT NULL DEFAULT 0.00,    -- %
  presion       DECIMAL(7,2)      NOT NULL DEFAULT 0.00,    -- hPa
  PRIMARY KEY (id),
  INDEX idx_timestamp  (timestamp),
  INDEX idx_region     (region),
  INDEX idx_nivel      (nivel),
  INDEX idx_region_ts  (region, timestamp),
  FOREIGN KEY (region_id) REFERENCES regiones(id) ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ──────────────────────────────────────────────────────────────────
--  TABLA: alertas — historial de alertas generadas
-- ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS alertas (
  id            INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  timestamp     DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  region        VARCHAR(50)       NOT NULL,
  dB            DECIMAL(6,2)      NOT NULL,
  vibracion     DECIMAL(8,4)      NOT NULL DEFAULT 0.0000,
  nivel         VARCHAR(50)       NOT NULL,
  minutos_exceso SMALLINT         NOT NULL DEFAULT 15,
  email_enviado TINYINT(1)        NOT NULL DEFAULT 0,
  email_destino VARCHAR(200)      NOT NULL DEFAULT '',
  mensaje       TEXT              NULL,
  PRIMARY KEY (id),
  INDEX idx_region_ts (region, timestamp)
) ENGINE=InnoDB;

-- ──────────────────────────────────────────────────────────────────
--  TABLA: reportes_semanales — cache de reportes automáticos
-- ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS reportes_semanales (
  id            INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  semana_inicio DATE              NOT NULL,
  semana_fin    DATE              NOT NULL,
  region        VARCHAR(50)       NOT NULL,
  promedio_dB   DECIMAL(6,2)      NOT NULL,
  maximo_dB     DECIMAL(6,2)      NOT NULL,
  minimo_dB     DECIMAL(6,2)      NOT NULL,
  pico_vibracion DECIMAL(8,4)     NOT NULL DEFAULT 0,
  total_muestras INT UNSIGNED     NOT NULL,
  horas_riesgo  DECIMAL(6,2)      NOT NULL DEFAULT 0,  -- horas sobre umbral
  generado_en   DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_semana_region (semana_inicio, region)
) ENGINE=InnoDB;

-- ──────────────────────────────────────────────────────────────────
--  VISTAS para Power BI (consultas optimizadas)
-- ──────────────────────────────────────────────────────────────────

-- Vista: últimas 24 horas con color de semáforo
CREATE OR REPLACE VIEW v_ultimas_24h AS
SELECT
  m.id,
  m.timestamp,
  m.region,
  r.provincia,
  r.tipo,
  m.dB,
  m.nivel,
  m.vibracion,
  m.temperatura,
  m.humedad,
  m.presion,
  CASE m.nivel
    WHEN 'Zona Segura'       THEN 'Verde'
    WHEN 'Tolerable'         THEN 'Amarillo'
    WHEN 'Riesgo Auditivo'   THEN 'Rojo'
    WHEN 'Contaminacion Alta'THEN 'Rojo'
    ELSE 'Gris'
  END AS color_semaforo,
  HOUR(m.timestamp) AS hora_del_dia,
  DAYNAME(m.timestamp) AS dia_semana,
  DATE(m.timestamp) AS fecha
FROM mediciones m
JOIN regiones r ON r.nombre = m.region
WHERE m.timestamp >= NOW() - INTERVAL 24 HOUR
ORDER BY m.timestamp DESC;

-- Vista: resumen por región (para mapa de calor Power BI)
CREATE OR REPLACE VIEW v_resumen_region AS
SELECT
  m.region,
  r.provincia,
  r.latitud,
  r.longitud,
  ROUND(AVG(m.dB), 2)         AS promedio_dB,
  ROUND(MAX(m.dB), 2)         AS maximo_dB,
  ROUND(MIN(m.dB), 2)         AS minimo_dB,
  ROUND(AVG(m.vibracion), 4)  AS promedio_vibracion,
  ROUND(MAX(m.vibracion), 4)  AS max_vibracion,
  ROUND(AVG(m.temperatura), 2)AS promedio_temp,
  ROUND(AVG(m.humedad), 2)    AS promedio_humedad,
  COUNT(*)                    AS total_muestras,
  SUM(CASE WHEN m.dB > 90 THEN 1 ELSE 0 END) AS muestras_criticas,
  MAX(m.timestamp)            AS ultima_muestra
FROM mediciones m
JOIN regiones r ON r.nombre = m.region
WHERE m.timestamp >= NOW() - INTERVAL 7 DAY
GROUP BY m.region, r.provincia, r.latitud, r.longitud;

-- Vista: serie temporal por hora (para gráfica Power BI)
CREATE OR REPLACE VIEW v_serie_horaria AS
SELECT
  region,
  DATE_FORMAT(timestamp, '%Y-%m-%d %H:00:00') AS hora,
  ROUND(AVG(dB), 2)        AS promedio_dB,
  ROUND(MAX(dB), 2)        AS pico_dB,
  ROUND(AVG(vibracion), 4) AS promedio_vibracion,
  COUNT(*)                 AS muestras
FROM mediciones
WHERE timestamp >= NOW() - INTERVAL 30 DAY
GROUP BY region, DATE_FORMAT(timestamp, '%Y-%m-%d %H:00:00')
ORDER BY hora DESC;

-- Vista: distribución por nivel (para gráfico de dona Power BI)
CREATE OR REPLACE VIEW v_distribucion_nivel AS
SELECT
  region,
  nivel,
  COUNT(*) AS cantidad,
  ROUND(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER (PARTITION BY region), 2) AS porcentaje
FROM mediciones
WHERE timestamp >= NOW() - INTERVAL 7 DAY
GROUP BY region, nivel;

-- ──────────────────────────────────────────────────────────────────
--  USUARIO DE APLICACIÓN (seguridad)
-- ──────────────────────────────────────────────────────────────────
-- Crear usuario específico para la API (NO usar root en producción)
CREATE USER IF NOT EXISTS 'obs_app'@'localhost'
  IDENTIFIED BY 'CambiarEstaContraseña2024!';

GRANT SELECT, INSERT ON observatorio_acustico.mediciones      TO 'obs_app'@'localhost';
GRANT SELECT, INSERT ON observatorio_acustico.alertas         TO 'obs_app'@'localhost';
GRANT SELECT         ON observatorio_acustico.regiones        TO 'obs_app'@'localhost';
GRANT SELECT, INSERT ON observatorio_acustico.reportes_semanales TO 'obs_app'@'localhost';
GRANT SELECT         ON observatorio_acustico.v_ultimas_24h   TO 'obs_app'@'localhost';
GRANT SELECT         ON observatorio_acustico.v_resumen_region TO 'obs_app'@'localhost';
GRANT SELECT         ON observatorio_acustico.v_serie_horaria  TO 'obs_app'@'localhost';
GRANT SELECT         ON observatorio_acustico.v_distribucion_nivel TO 'obs_app'@'localhost';

FLUSH PRIVILEGES;

-- ──────────────────────────────────────────────────────────────────
--  PROCEDIMIENTO: generar reporte semanal automático
-- ──────────────────────────────────────────────────────────────────
DELIMITER $$

CREATE PROCEDURE IF NOT EXISTS sp_generar_reporte_semanal()
BEGIN
  DECLARE fecha_inicio DATE DEFAULT DATE_SUB(CURDATE(), INTERVAL 7 DAY);
  DECLARE fecha_fin    DATE DEFAULT CURDATE();

  INSERT INTO reportes_semanales
    (semana_inicio, semana_fin, region, promedio_dB, maximo_dB, minimo_dB,
     pico_vibracion, total_muestras, horas_riesgo)
  SELECT
    fecha_inicio,
    fecha_fin,
    region,
    ROUND(AVG(dB), 2),
    ROUND(MAX(dB), 2),
    ROUND(MIN(dB), 2),
    ROUND(MAX(vibracion), 4),
    COUNT(*),
    ROUND(SUM(CASE WHEN dB > 85 THEN 1 ELSE 0 END) * 5 / 60.0, 2)
  FROM mediciones
  WHERE DATE(timestamp) BETWEEN fecha_inicio AND fecha_fin
  GROUP BY region
  ON DUPLICATE KEY UPDATE
    promedio_dB    = VALUES(promedio_dB),
    maximo_dB      = VALUES(maximo_dB),
    total_muestras = VALUES(total_muestras),
    generado_en    = NOW();

  SELECT 'Reporte semanal generado correctamente' AS resultado;
END$$

DELIMITER ;

-- ──────────────────────────────────────────────────────────────────
--  EVENTO AUTOMÁTICO: ejecutar reporte cada domingo a medianoche
-- ──────────────────────────────────────────────────────────────────
SET GLOBAL event_scheduler = ON;

CREATE EVENT IF NOT EXISTS ev_reporte_semanal
  ON SCHEDULE EVERY 1 WEEK
  STARTS (TIMESTAMP(CURDATE(), '00:00:00') + INTERVAL (7 - DAYOFWEEK(CURDATE())) DAY)
  DO CALL sp_generar_reporte_semanal();

SELECT 'Schema creado exitosamente.' AS status;
