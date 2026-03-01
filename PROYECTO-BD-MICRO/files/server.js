/*
 ╔══════════════════════════════════════════════════════════════════╗
 ║  BACKEND API — Observatorio de Contaminación Acústica            ║
 ║  Node.js + Express + MariaDB + Nodemailer (Gmail)                ║
 ╠══════════════════════════════════════════════════════════════════╣
 ║  INSTALAR DEPENDENCIAS:                                           ║
 ║    npm install express cors body-parser mariadb nodemailer        ║
 ║                 dotenv express-rate-limit                         ║
 ║                                                                   ║
 ║  CONFIGURAR .env (ver archivo .env.example adjunto)               ║
 ║                                                                   ║
 ║  EJECUTAR:                                                        ║
 ║    node server.js                                                 ║
 ║    ó con auto-reload:  npx nodemon server.js                      ║
 ║                                                                   ║
 ║  ENDPOINTS DISPONIBLES:                                           ║
 ║    POST /api/medicion         → Guardar lectura del Arduino       ║
 ║    POST /api/alerta           → Registrar alerta + enviar email   ║
 ║    GET  /api/mediciones       → Últimas N mediciones              ║
 ║    GET  /api/tiempo-real      → Última medición (polling)         ║
 ║    GET  /api/resumen          → Vista v_resumen_region            ║
 ║    GET  /api/serie-horaria    → Vista v_serie_horaria             ║
 ║    GET  /api/distribucion     → Vista v_distribucion_nivel        ║
 ║    GET  /api/alertas          → Historial de alertas              ║
 ║    GET  /api/reporte-semanal  → Trigger manual reporte            ║
 ║    GET  /api/powerbi/*        → Endpoints para Power BI           ║
 ╚══════════════════════════════════════════════════════════════════╝
*/

require('dotenv').config();
const express    = require('express');
const cors       = require('cors');
const bodyParser = require('body-parser');
const mariadb    = require('mariadb');
const nodemailer = require('nodemailer');
const rateLimit  = require('express-rate-limit');

const app  = express();
const PORT = process.env.PORT || 3000;

// ════════════════════════════════════════════════════════════════════
//  POOL DE CONEXIONES MARIADB
// ════════════════════════════════════════════════════════════════════
const pool = mariadb.createPool({
  host:             process.env.DB_HOST     || 'localhost',
  port:             parseInt(process.env.DB_PORT) || 3306,
  user:             process.env.DB_USER     || 'obs_app',
  password:         process.env.DB_PASS     || '',
  database:         process.env.DB_NAME     || 'observatorio_acustico',
  connectionLimit:  10,
  acquireTimeout:   10000,
  idleTimeout:      60000,
  timezone:         'America/Panama',
});

// Verificar conexión al iniciar
async function verificarDB() {
  let conn;
  try {
    conn = await pool.getConnection();
    console.log('✅ MariaDB conectado');
    const rows = await conn.query('SELECT COUNT(*) as total FROM mediciones');
    console.log(`   📊 Mediciones en BD: ${rows[0].total}`);
  } catch (err) {
    console.error('❌ Error MariaDB:', err.message);
    process.exit(1);
  } finally {
    if (conn) conn.release();
  }
}

// ════════════════════════════════════════════════════════════════════
//  CONFIGURACIÓN GMAIL (Nodemailer)
// ════════════════════════════════════════════════════════════════════
//  REQUISITO: Activar "Contraseñas de aplicación" en tu cuenta Gmail:
//  myaccount.google.com → Seguridad → Verificación en dos pasos → ON
//  → Contraseñas de aplicación → Generar (Correo / Otra)
//  Pegar la contraseña de 16 dígitos en .env como GMAIL_APP_PASS

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASS,   // Contraseña de app, NO la normal
  },
});

transporter.verify((err) => {
  if (err) console.error('⚠️  Gmail SMTP:', err.message);
  else     console.log('✅ Gmail SMTP listo');
});

// ════════════════════════════════════════════════════════════════════
//  MIDDLEWARE
// ════════════════════════════════════════════════════════════════════
app.use(cors());
app.use(bodyParser.json({ limit: '10kb' }));

// Rate limiting para el Arduino (máx 120 req/minuto)
const arLimiter = rateLimit({ windowMs: 60_000, max: 120 });

// Middleware de API key (protege endpoints del Arduino)
function authKey(req, res, next) {
  const key = req.headers['x-api-key'];
  if (key !== process.env.API_KEY) {
    return res.status(401).json({ error: 'API key inválida' });
  }
  next();
}

// ════════════════════════════════════════════════════════════════════
//  HELPERS
// ════════════════════════════════════════════════════════════════════
async function getRegionId(conn, nombreRegion) {
  const rows = await conn.query(
    'SELECT id FROM regiones WHERE nombre = ?', [nombreRegion]
  );
  return rows.length > 0 ? rows[0].id : 1;
}

// ════════════════════════════════════════════════════════════════════
//  RUTAS — ARDUINO
// ════════════════════════════════════════════════════════════════════

// POST /api/medicion  → Recibir datos del Arduino UNO Q
app.post('/api/medicion', arLimiter, authKey, async (req, res) => {
  const { region, dB, vibracion, temperatura, humedad, presion, nivel } = req.body;

  if (!region || dB === undefined) {
    return res.status(400).json({ error: 'Campos requeridos: region, dB' });
  }

  let conn;
  try {
    conn = await pool.getConnection();
    const regionId = await getRegionId(conn, region);

    const result = await conn.query(
      `INSERT INTO mediciones
         (region_id, region, dB, nivel, vibracion, temperatura, humedad, presion)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        regionId,
        region,
        parseFloat(dB),
        nivel || 'Zona Segura',
        parseFloat(vibracion) || 0,
        parseFloat(temperatura) || 0,
        parseFloat(humedad) || 0,
        parseFloat(presion) || 0,
      ]
    );

    console.log(`[${new Date().toLocaleTimeString('es-PA')}] ✅ ${region} → ${dB} dB (${nivel})`);
    res.status(201).json({ id: Number(result.insertId), ok: true });

  } catch (err) {
    console.error('[POST /api/medicion]', err.message);
    res.status(500).json({ error: err.message });
  } finally {
    if (conn) conn.release();
  }
});

// POST /api/alerta  → Registrar alerta + enviar email
app.post('/api/alerta', arLimiter, authKey, async (req, res) => {
  const { region, dB, nivel, minutos, vibracion } = req.body;

  if (!region || !dB) {
    return res.status(400).json({ error: 'Campos requeridos: region, dB' });
  }

  let conn;
  try {
    conn = await pool.getConnection();

    // Guardar alerta en BD
    const result = await conn.query(
      `INSERT INTO alertas (region, dB, vibracion, nivel, minutos_exceso, email_destino)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        region,
        parseFloat(dB),
        parseFloat(vibracion) || 0,
        nivel || 'Contaminacion Alta',
        parseInt(minutos) || 15,
        process.env.ALERT_EMAILS || process.env.GMAIL_USER,
      ]
    );

    const alertaId = Number(result.insertId);

    // Enviar email
    const emailOK = await enviarEmailAlerta({ region, dB, nivel, minutos, vibracion, alertaId });

    // Marcar email enviado
    if (emailOK) {
      await conn.query('UPDATE alertas SET email_enviado = 1 WHERE id = ?', [alertaId]);
    }

    console.log(`[ALERTA] 🚨 ${region}: ${dB} dB — Email: ${emailOK ? '✅' : '❌'}`);
    res.status(201).json({ id: alertaId, email_enviado: emailOK });

  } catch (err) {
    console.error('[POST /api/alerta]', err.message);
    res.status(500).json({ error: err.message });
  } finally {
    if (conn) conn.release();
  }
});

// ════════════════════════════════════════════════════════════════════
//  RUTAS — CONSULTA (para Dashboard / Power BI)
// ════════════════════════════════════════════════════════════════════

// GET /api/tiempo-real  → Última medición (polling cada 5s)
app.get('/api/tiempo-real', async (req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(
      `SELECT * FROM mediciones
       ORDER BY timestamp DESC LIMIT 1`
    );
    res.json(rows[0] || {});
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    if (conn) conn.release();
  }
});

// GET /api/mediciones?region=&limit=50  → Historial
app.get('/api/mediciones', async (req, res) => {
  const { region, limit = 50 } = req.query;
  let conn;
  try {
    conn = await pool.getConnection();
    let sql    = 'SELECT * FROM mediciones';
    let params = [];
    if (region) { sql += ' WHERE region = ?'; params.push(region); }
    sql += ' ORDER BY timestamp DESC LIMIT ?';
    params.push(Math.min(parseInt(limit), 1000));

    const rows = await conn.query(sql, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    if (conn) conn.release();
  }
});

// GET /api/resumen  → Resumen por región (Power BI mapa de calor)
app.get('/api/resumen', async (req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query('SELECT * FROM v_resumen_region');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    if (conn) conn.release();
  }
});

// GET /api/serie-horaria  → Serie temporal (Power BI gráfica de líneas)
app.get('/api/serie-horaria', async (req, res) => {
  const { region, dias = 7 } = req.query;
  let conn;
  try {
    conn = await pool.getConnection();
    let sql = `
      SELECT region,
             DATE_FORMAT(timestamp, '%Y-%m-%d %H:00:00') AS hora,
             ROUND(AVG(dB), 2)        AS promedio_dB,
             ROUND(MAX(dB), 2)        AS pico_dB,
             ROUND(AVG(vibracion), 4) AS promedio_vibracion,
             COUNT(*)                 AS muestras
      FROM mediciones
      WHERE timestamp >= NOW() - INTERVAL ? DAY
    `;
    let params = [parseInt(dias)];
    if (region) { sql += ' AND region = ?'; params.push(region); }
    sql += ' GROUP BY region, DATE_FORMAT(timestamp, \'%Y-%m-%d %H:00:00\') ORDER BY hora';

    const rows = await conn.query(sql, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    if (conn) conn.release();
  }
});

// GET /api/distribucion  → Distribución de niveles (Power BI dona)
app.get('/api/distribucion', async (req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query('SELECT * FROM v_distribucion_nivel');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    if (conn) conn.release();
  }
});

// GET /api/alertas  → Historial de alertas
app.get('/api/alertas', async (req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(
      'SELECT * FROM alertas ORDER BY timestamp DESC LIMIT 50'
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    if (conn) conn.release();
  }
});

// GET /api/reporte-semanal  → Generar reporte semanal (trigger manual)
app.get('/api/reporte-semanal', async (req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.query('CALL sp_generar_reporte_semanal()');
    const rows = await conn.query(
      'SELECT * FROM reportes_semanales ORDER BY generado_en DESC LIMIT 10'
    );
    res.json({ ok: true, reportes: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    if (conn) conn.release();
  }
});

// ════════════════════════════════════════════════════════════════════
//  RUTAS POWER BI — Endpoints especiales para Web.Contents()
//  URL base: http://tu-servidor:3000/api/powerbi/
// ════════════════════════════════════════════════════════════════════

// GET /api/powerbi/dashboard  → JSON completo para Power BI
app.get('/api/powerbi/dashboard', async (req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();

    const [resumen, serie, distribucion, alertas] = await Promise.all([
      conn.query('SELECT * FROM v_resumen_region'),
      conn.query(`
        SELECT region, DATE_FORMAT(timestamp,'%Y-%m-%d %H:00:00') AS hora,
               ROUND(AVG(dB),2) AS promedio_dB, ROUND(MAX(dB),2) AS pico_dB,
               COUNT(*) AS muestras
        FROM mediciones
        WHERE timestamp >= NOW() - INTERVAL 7 DAY
        GROUP BY region, DATE_FORMAT(timestamp,'%Y-%m-%d %H:00:00')
        ORDER BY hora`),
      conn.query('SELECT * FROM v_distribucion_nivel'),
      conn.query('SELECT * FROM alertas ORDER BY timestamp DESC LIMIT 20'),
    ]);

    res.json({ resumen, serie, distribucion, alertas });
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    if (conn) conn.release();
  }
});

// GET /api/powerbi/mediciones-raw  → Tabla plana para Power BI tabla
app.get('/api/powerbi/mediciones-raw', async (req, res) => {
  const dias = parseInt(req.query.dias) || 30;
  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(
      `SELECT
         DATE_FORMAT(timestamp, '%Y-%m-%d %H:%i:%s') AS Timestamp,
         region AS Region,
         dB     AS Decibeles,
         nivel  AS Nivel,
         vibracion AS Vibracion_ms2,
         temperatura AS Temperatura_C,
         humedad AS Humedad_pct,
         presion AS Presion_hPa
       FROM mediciones
       WHERE timestamp >= NOW() - INTERVAL ? DAY
       ORDER BY timestamp DESC`,
      [dias]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    if (conn) conn.release();
  }
});

// ════════════════════════════════════════════════════════════════════
//  FUNCIÓN: ENVIAR EMAIL CON GMAIL
// ════════════════════════════════════════════════════════════════════
async function enviarEmailAlerta({ region, dB, nivel, minutos, vibracion, alertaId }) {
  const destinatarios = process.env.ALERT_EMAILS || process.env.GMAIL_USER;
  const ahora = new Date().toLocaleString('es-PA', { timeZone: 'America/Panama' });

  const colorNivel = dB >= 90 ? '#ff3c3c' : dB >= 75 ? '#ffd600' : '#00c853';

  const htmlEmail = `
  <!DOCTYPE html>
  <html lang="es">
  <head><meta charset="UTF-8"></head>
  <body style="font-family:Arial,sans-serif;background:#f4f4f4;margin:0;padding:0">
    <div style="max-width:600px;margin:30px auto;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.12)">

      <!-- Header -->
      <div style="background:#0d1520;padding:24px 32px;display:flex;align-items:center">
        <div style="background:${colorNivel};width:16px;height:16px;border-radius:50%;margin-right:12px"></div>
        <div>
          <p style="color:#fff;margin:0;font-size:18px;font-weight:bold">⚠️ ALERTA ACÚSTICA — Observatorio Panamá</p>
          <p style="color:#8ca0b0;margin:4px 0 0;font-size:12px">Alerta #${alertaId} · ${ahora}</p>
        </div>
      </div>

      <!-- Cuerpo -->
      <div style="padding:32px">
        <p style="color:#333;font-size:15px;margin-top:0">
          Se ha detectado <strong>contaminación acústica sostenida</strong> en la siguiente zona de monitoreo:
        </p>

        <!-- Tarjeta principal -->
        <div style="background:#f8f9fa;border-left:4px solid ${colorNivel};border-radius:4px;padding:20px;margin:20px 0">
          <table style="width:100%;border-collapse:collapse">
            <tr>
              <td style="padding:8px 0;color:#666;font-size:13px;width:140px">📍 Región</td>
              <td style="padding:8px 0;font-weight:bold;font-size:15px;color:#222">${region}</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#666;font-size:13px">🔊 Nivel Sonoro</td>
              <td style="padding:8px 0;font-weight:bold;font-size:22px;color:${colorNivel}">${parseFloat(dB).toFixed(1)} dB</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#666;font-size:13px">📊 Clasificación</td>
              <td style="padding:8px 0">
                <span style="background:${colorNivel};color:#000;padding:3px 12px;border-radius:12px;font-size:12px;font-weight:bold">
                  ${nivel || 'Contaminación Alta'}
                </span>
              </td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#666;font-size:13px">⚡ Vibración</td>
              <td style="padding:8px 0;color:#333">${parseFloat(vibracion || 0).toFixed(3)} m/s²</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#666;font-size:13px">⏱️ Duración exceso</td>
              <td style="padding:8px 0;color:#333">Más de <strong>${minutos || 15} minutos</strong></td>
            </tr>
          </table>
        </div>

        <!-- Normativa -->
        <div style="background:#fff3cd;border:1px solid #ffc107;border-radius:4px;padding:14px;margin:16px 0">
          <p style="margin:0;font-size:13px;color:#664d03">
            <strong>📋 Normativa aplicable:</strong> Según la OMS, la exposición continua a niveles superiores a 
            85 dB genera daño auditivo progresivo. El nivel detectado 
            (<strong>${parseFloat(dB).toFixed(1)} dB</strong>) supera este umbral por 
            <strong>${(parseFloat(dB) - 85).toFixed(1)} dB</strong>.
          </p>
        </div>

        <!-- Acción recomendada -->
        <p style="color:#333;font-size:14px">
          <strong>Acciones recomendadas:</strong>
        </p>
        <ul style="color:#555;font-size:13px;line-height:1.8">
          <li>Verificar la fuente del ruido en la zona <strong>${region}</strong></li>
          <li>Revisar el dashboard en tiempo real para confirmar el patrón</li>
          <li>Coordinar con autoridades locales si el nivel persiste</li>
          <li>Documentar el incidente para el reporte semanal</li>
        </ul>
      </div>

      <!-- Footer -->
      <div style="background:#f0f4f7;padding:16px 32px;border-top:1px solid #e0e7ef">
        <p style="margin:0;font-size:11px;color:#8ca0b0;text-align:center">
          Observatorio de Contaminación Acústica y Vibración · Smart City Panamá<br>
          Este mensaje fue generado automáticamente. ID de alerta: #${alertaId}
        </p>
      </div>
    </div>
  </body>
  </html>`;

  try {
    await transporter.sendMail({
      from:    `"Obs. Acústico Panamá" <${process.env.GMAIL_USER}>`,
      to:      destinatarios,
      subject: `🚨 ALERTA #${alertaId}: Contaminación Acústica ${parseFloat(dB).toFixed(0)} dB — ${region}`,
      html:    htmlEmail,
    });
    console.log(`[EMAIL] ✅ Enviado a: ${destinatarios}`);
    return true;
  } catch (err) {
    console.error('[EMAIL] ❌', err.message);
    return false;
  }
}

// ════════════════════════════════════════════════════════════════════
//  REPORTE SEMANAL AUTOMÁTICO (cada domingo 23:59)
// ════════════════════════════════════════════════════════════════════
function programarReporteSemanal() {
  const ahora = new Date();
  const diasHastaDomingo = (7 - ahora.getDay()) % 7 || 7;
  const proximoDomingo = new Date(ahora);
  proximoDomingo.setDate(ahora.getDate() + diasHastaDomingo);
  proximoDomingo.setHours(23, 59, 0, 0);

  const msHasta = proximoDomingo - ahora;

  setTimeout(async () => {
    await enviarReporteSemanal();
    setInterval(enviarReporteSemanal, 7 * 24 * 60 * 60 * 1000);
  }, msHasta);

  console.log(`[REPORTE] 📅 Próximo reporte semanal: ${proximoDomingo.toLocaleString('es-PA')}`);
}

async function enviarReporteSemanal() {
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.query('CALL sp_generar_reporte_semanal()');
    const reportes = await conn.query(
      `SELECT * FROM reportes_semanales
       WHERE semana_inicio = DATE_SUB(CURDATE(), INTERVAL 7 DAY)`
    );

    let tablaHTML = reportes.map(r => `
      <tr>
        <td style="padding:8px;border-bottom:1px solid #eee">${r.region}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;text-align:center">${r.promedio_dB} dB</td>
        <td style="padding:8px;border-bottom:1px solid #eee;text-align:center">${r.maximo_dB} dB</td>
        <td style="padding:8px;border-bottom:1px solid #eee;text-align:center">${r.total_muestras}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;text-align:center">${r.horas_riesgo} h</td>
      </tr>`).join('');

    await transporter.sendMail({
      from:    `"Obs. Acústico Panamá" <${process.env.GMAIL_USER}>`,
      to:      process.env.ALERT_EMAILS || process.env.GMAIL_USER,
      subject: `📊 Reporte Semanal — Observatorio Acústico (${new Date().toLocaleDateString('es-PA')})`,
      html: `
        <div style="font-family:Arial;max-width:700px;margin:auto">
          <h2 style="color:#0d1520">📊 Reporte Semanal — Observatorio Acústico</h2>
          <p>Período: ${reportes[0]?.semana_inicio} al ${reportes[0]?.semana_fin}</p>
          <table style="width:100%;border-collapse:collapse;font-size:13px">
            <thead>
              <tr style="background:#0d1520;color:#fff">
                <th style="padding:10px;text-align:left">Región</th>
                <th style="padding:10px">Promedio dB</th>
                <th style="padding:10px">Máximo dB</th>
                <th style="padding:10px">Muestras</th>
                <th style="padding:10px">Horas en riesgo</th>
              </tr>
            </thead>
            <tbody>${tablaHTML}</tbody>
          </table>
          <p style="font-size:11px;color:#999;margin-top:24px">Generado automáticamente · Smart City Panamá</p>
        </div>`,
    });
    console.log('[REPORTE SEMANAL] ✅ Email enviado');
  } catch (err) {
    console.error('[REPORTE SEMANAL] ❌', err.message);
  } finally {
    if (conn) conn.release();
  }
}

// ════════════════════════════════════════════════════════════════════
//  INICIAR SERVIDOR
// ════════════════════════════════════════════════════════════════════
(async () => {
  await verificarDB();
  programarReporteSemanal();

  app.listen(PORT, () => {
    console.log(`\n🚀 API Observatorio Acústico corriendo en http://localhost:${PORT}`);
    console.log(`   Endpoints disponibles:`);
    console.log(`   POST /api/medicion       (Arduino → BD)`);
    console.log(`   POST /api/alerta         (Arduino → Email + BD)`);
    console.log(`   GET  /api/tiempo-real    (Dashboard polling)`);
    console.log(`   GET  /api/resumen        (Power BI mapa calor)`);
    console.log(`   GET  /api/powerbi/dashboard`);
    console.log(`   GET  /api/powerbi/mediciones-raw?dias=30\n`);
  });
})();
