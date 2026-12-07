import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';

const { Pool } = pg;
const port = Number(process.env.PORT || 3000);
if (!process.env.DATABASE_URL) {
  console.error('Falta DATABASE_URL. Consulta .env.example y README.md.');
  process.exit(1);
}
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const page = path.join(path.dirname(fileURLToPath(import.meta.url)), 'index.html');

function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function body(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 10000) throw Object.assign(new Error('Solicitud demasiado grande'), { status: 413 });
  }
  try { return JSON.parse(raw); }
  catch { throw Object.assign(new Error('JSON inválido'), { status: 400 }); }
}

function iso(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) throw Object.assign(new Error('Fecha y hora inválidas'), { status: 400 });
  return date.toISOString();
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(await readFile(page));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/pabellones') {
      const instant = url.searchParams.has('instante')
        ? iso(url.searchParams.get('instante'))
        : new Date().toISOString();
      const result = await pool.query(`SELECT r."RECURSO_ID" AS id, r."CODIGO" AS codigo,
        p."CATEGORIA" AS categoria, p."APTO_COMPLEJA" AS apto_compleja,
        CASE b."TIPO" WHEN 'CIRUGIA' THEN 'OCUPADO'
                      WHEN 'ASEO' THEN 'EN_ASEO'
                      ELSE 'LIBRE' END AS estado
        FROM "RECURSO" r
        JOIN "PABELLON" p ON p."RECURSO_ID" = r."RECURSO_ID"
        LEFT JOIN LATERAL (
          SELECT x."TIPO" FROM "RESERVA" x
          WHERE x."RECURSO_ID" = r."RECURSO_ID"
            AND x."ESTADO" = 'ACTIVA'
            AND x."INICIO" <= $1 AND x."FIN" > $1
          LIMIT 1
        ) b ON TRUE
        WHERE r."ACTIVO" = 1
        ORDER BY r."CODIGO"`, [instant]);
      return json(res, 200, result.rows);
    }
    if (req.method === 'GET' && url.pathname === '/api/agenda') {
      const from = iso(url.searchParams.get('desde'));
      const to = iso(url.searchParams.get('hasta'));
      if (from >= to) return json(res, 400, { error: 'Intervalo inválido' });
      const result = await pool.query(`SELECT c."CIRUGIA_ID" AS id, c."PACIENTE_REF" AS paciente_ref,
        c."URGENTE" AS urgente, c."ESTADO" AS estado,
        c."INICIO_PROGRAMADO" AS inicio, c."FIN_PROGRAMADO" AS fin,
        b."RECURSO_ID" AS pabellon_id, r."CODIGO" AS pabellon
        FROM "CIRUGIA" c JOIN "RESERVA" b ON b."CIRUGIA_ID" = c."CIRUGIA_ID"
        JOIN "RECURSO" r ON r."RECURSO_ID" = b."RECURSO_ID"
        WHERE b."ESTADO" = 'ACTIVA' AND b."TIPO" = 'CIRUGIA' AND r."TIPO" = 'SALA'
          AND b."INICIO" < $2 AND b."FIN" > $1
        ORDER BY c."INICIO_PROGRAMADO", r."CODIGO"`, [from, to]);
      return json(res, 200, result.rows);
    }
    if (req.method === 'POST' && url.pathname === '/api/cirugias') {
      const input = await body(req);
      const roomId = Number(input.pabellon_id);
      const urgent = input.urgente === true;
      const patient = String(input.paciente_ref || '').trim();
      const start = iso(input.inicio);
      const end = iso(input.fin);
      if (!Number.isSafeInteger(roomId) || roomId < 1 || !Number.isFinite(Date.parse(end)) || start >= end || patient.length > 80 || (!urgent && !patient)) {
        return json(res, 400, { error: 'Revisa pabellón, horario y referencia ficticia del paciente' });
      }
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const room = await client.query(`SELECT r."SEDE_ID" AS sede_id FROM "RECURSO" r
          JOIN "PABELLON" p ON p."RECURSO_ID" = r."RECURSO_ID"
          WHERE r."RECURSO_ID" = $1 AND r."ACTIVO" = 1`, [roomId]);
        if (!room.rowCount) {
          await client.query('ROLLBACK');
          return json(res, 404, { error: 'Pabellón no encontrado' });
        }
        const surgery = await client.query(`INSERT INTO "CIRUGIA"
          ("SEDE_ID", "PACIENTE_REF", "URGENTE", "ESTADO", "INICIO_PROGRAMADO", "FIN_PROGRAMADO")
          VALUES ($1,$2,$3,'PROGRAMADA',$4,$5) RETURNING "CIRUGIA_ID" AS id`,
          [room.rows[0].sede_id, patient || null, urgent ? 1 : 0, start, end]);
        await client.query(`INSERT INTO "RESERVA"
          ("SEDE_ID", "RECURSO_ID", "CIRUGIA_ID", "TIPO", "INICIO", "FIN")
          VALUES ($1,$2,$3,'CIRUGIA',$4,$5)`,
          [room.rows[0].sede_id, roomId, surgery.rows[0].id, start, end]);
        await client.query('COMMIT');
        return json(res, 201, { id: surgery.rows[0].id });
      } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23P01') return json(res, 409, { error: 'El pabellón ya está reservado en ese horario' });
        throw error;
      } finally { client.release(); }
    }
    const editMatch = req.method === 'PUT' && url.pathname.match(/^\/api\/cirugias\/(\d+)$/);
    if (editMatch) {
      const surgeryId = Number(editMatch[1]);
      if (!Number.isSafeInteger(surgeryId)) return json(res, 400, { error: 'Identificador inválido' });
      const input = await body(req);
      const roomId = Number(input.pabellon_id);
      const urgent = input.urgente === true;
      const patient = String(input.paciente_ref || '').trim();
      const start = iso(input.inicio);
      const end = iso(input.fin);
      if (!Number.isSafeInteger(roomId) || roomId < 1 || start >= end || patient.length > 80 || (!urgent && !patient)) {
        return json(res, 400, { error: 'Revisa pabellón, horario y referencia ficticia del paciente' });
      }
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const current = await client.query(`SELECT c."SEDE_ID" AS sede_id, c."ESTADO" AS estado,
          b."RESERVA_ID" AS reserva_id
          FROM "CIRUGIA" c JOIN "RESERVA" b ON b."CIRUGIA_ID" = c."CIRUGIA_ID"
          WHERE c."CIRUGIA_ID" = $1 AND b."ESTADO" = 'ACTIVA'
            AND b."TIPO" = 'CIRUGIA'
          FOR UPDATE OF c, b`, [surgeryId]);
        if (!current.rowCount) {
          await client.query('ROLLBACK');
          return json(res, 404, { error: 'Cirugía activa no encontrada' });
        }
        if (!['BORRADOR', 'PROGRAMADA'].includes(current.rows[0].estado)) {
          await client.query('ROLLBACK');
          return json(res, 409, { error: 'Solo se pueden reprogramar cirugías pendientes' });
        }
        const room = await client.query(`SELECT r."SEDE_ID" AS sede_id FROM "RECURSO" r
          JOIN "PABELLON" p ON p."RECURSO_ID" = r."RECURSO_ID"
          WHERE r."RECURSO_ID" = $1 AND r."ACTIVO" = 1`, [roomId]);
        if (!room.rowCount || room.rows[0].sede_id !== current.rows[0].sede_id) {
          await client.query('ROLLBACK');
          return json(res, 400, { error: 'El pabellón debe estar activo y pertenecer a la misma sede' });
        }
        await client.query(`UPDATE "CIRUGIA"
          SET "PACIENTE_REF" = $1, "URGENTE" = $2,
              "INICIO_PROGRAMADO" = $3, "FIN_PROGRAMADO" = $4
          WHERE "CIRUGIA_ID" = $5`,
          [patient || null, urgent ? 1 : 0, start, end, surgeryId]);
        await client.query(`UPDATE "RESERVA"
          SET "RECURSO_ID" = $1, "INICIO" = $2, "FIN" = $3
          WHERE "RESERVA_ID" = $4`,
          [roomId, start, end, current.rows[0].reserva_id]);
        await client.query('COMMIT');
        return json(res, 200, { id: surgeryId });
      } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23P01') return json(res, 409, { error: 'El pabellón ya está reservado en ese horario' });
        throw error;
      } finally { client.release(); }
    }
    json(res, 404, { error: 'Ruta no encontrada' });
  } catch (error) {
    console.error(error);
    json(res, error.status || 500, { error: error.status ? error.message : 'Error del servidor' });
  }
});

server.listen(port, () => console.log(`Clínica BAK: http://localhost:${port}`));
