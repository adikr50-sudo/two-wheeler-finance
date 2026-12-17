import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import pg from 'pg';
import { validateEnquiry } from './enquiry-validation.js';
import { requirePhoneAuth, requireAdminAuth } from './phone-auth.js';

const { Pool } = pg;
const app = express();
const port = Number(process.env.PORT || 3000);
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map(x => x.trim()) : false,
  methods: ['GET','POST'],
  allowedHeaders: ['Content-Type','Authorization']
}));
app.use(express.json({ limit: '20kb' }));
app.use('/api/', rateLimit({ windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: 'draft-7', legacyHeaders: false }));
const enquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many enquiries from this connection. Please try again later.' }
});

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, database: 'connected' });
  } catch {
    res.status(503).json({ ok: false, database: 'unavailable' });
  }
});


const adminLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false });

app.get('/api/admin/import-batches', adminLimiter, requireAdminAuth, async (_req, res) => {
  try {
    const result = await pool.query(
      'SELECT id,source_name,source_url,source_license,imported_by,imported_at,status,row_count,notes FROM vehicle_import_batches ORDER BY imported_at DESC LIMIT 50'
    );
    res.json({ batches: result.rows });
  } catch {
    res.status(500).json({ error: 'Unable to retrieve import batches' });
  }
});

app.post('/api/admin/import-batches', adminLimiter, requireAdminAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const sourceName = typeof body.sourceName === 'string' ? body.sourceName.trim() : '';
  const sourceUrl = typeof body.sourceUrl === 'string' ? body.sourceUrl.trim() : '';
  const sourceLicense = typeof body.sourceLicense === 'string' ? body.sourceLicense.trim().slice(0,500) : null;
  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0,2000) : null;
  if (sourceName.length < 2 || sourceName.length > 160 || !/^https:\/\//i.test(sourceUrl) || sourceUrl.length > 2048) {
    return res.status(400).json({ error: 'A source name and valid HTTPS source URL are required.' });
  }
  try {
    const result = await pool.query(
      'INSERT INTO vehicle_import_batches (source_name,source_url,source_license,imported_by,notes) VALUES ($1,$2,$3,$4,$5) RETURNING id,source_name,source_url,status,imported_at',
      [sourceName,sourceUrl,sourceLicense,req.auth.uid,notes]
    );
    res.status(201).json({ batch: result.rows[0] });
  } catch {
    res.status(500).json({ error: 'Unable to create import batch' });
  }
});

app.post('/api/admin/import-batches/:batchId/rows', adminLimiter, requireAdminAuth, async (req, res) => {
  const { batchId } = req.params;
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(batchId)) return res.status(400).json({ error: 'Invalid import batch ID' });
  const rows = req.body?.rows;
  const allowedTypes = new Set(['brand','model','variant','location','price','image']);
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 500) {
    return res.status(400).json({ error: 'Submit between 1 and 500 import rows.' });
  }
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || !allowedTypes.has(row.entityType) ||
        !row.rawRecord || typeof row.rawRecord !== 'object' || Array.isArray(row.rawRecord)) {
      return res.status(400).json({ error: 'Each row needs a supported entityType and a rawRecord object.' });
    }
    if (Buffer.byteLength(JSON.stringify(row.rawRecord), 'utf8') > 20000) {
      return res.status(400).json({ error: 'An import row exceeds the 20 KB limit.' });
    }
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const batch = await client.query('SELECT id,status FROM vehicle_import_batches WHERE id=$1 FOR UPDATE',[batchId]);
    if (!batch.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Import batch not found.' });
    }
    if (batch.rows[0].status !== 'pending' && batch.rows[0].status !== 'reviewing') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'This import batch is closed.' });
    }
    const offsetResult = await client.query('SELECT COALESCE(MAX(row_number),0) AS max_row FROM vehicle_import_rows WHERE batch_id=$1',[batchId]);
    const rowOffset = Number(offsetResult.rows[0].max_row);
    for (let i=0;i<rows.length;i++) {
      await client.query(
        'INSERT INTO vehicle_import_rows (batch_id,row_number,entity_type,raw_record) VALUES ($1,$2,$3,$4::jsonb)',
        [batchId,rowOffset+i+1,rows[i].entityType,JSON.stringify(rows[i].rawRecord)]
      );
    }
    await client.query(
      "UPDATE vehicle_import_batches SET status='reviewing',row_count=(SELECT count(*) FROM vehicle_import_rows WHERE batch_id=$1) WHERE id=$1",
      [batchId]
    );
    await client.query('COMMIT');
    res.status(201).json({ inserted: rows.length, status: 'reviewing' });
  } catch {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'Unable to save import rows' });
  } finally {
    client.release();
  }
});

app.get('/api/admin/import-batches/:batchId/rows', adminLimiter, requireAdminAuth, async (req, res) => {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(req.params.batchId)) return res.status(400).json({ error: 'Invalid import batch ID' });
  const status = typeof req.query.status === 'string' ? req.query.status : null;
  if (status && !['pending','validated','approved','rejected'].includes(status)) return res.status(400).json({ error: 'Invalid review status' });
  try {
    const values=[req.params.batchId];
    const filter=status ? ' AND status=$2' : '';
    if(status) values.push(status);
    const result=await pool.query(
      'SELECT id,row_number,entity_type,raw_record,normalized_record,status,validation_errors,reviewed_by,reviewed_at,review_note FROM vehicle_import_rows WHERE batch_id=$1'+filter+' ORDER BY row_number LIMIT 500',
      values
    );
    res.json({ rows: result.rows });
  } catch {
    res.status(500).json({ error: 'Unable to retrieve import rows' });
  }
});


app.post('/api/admin/import-rows/:rowId/review', adminLimiter, requireAdminAuth, async (req, res) => {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(req.params.rowId)) return res.status(400).json({ error: 'Invalid import row ID' });
  const { status, normalizedRecord, validationErrors, reviewNote } = req.body || {};
  if (!['validated','approved','rejected'].includes(status)) return res.status(400).json({ error: 'Invalid review decision' });
  if (normalizedRecord !== undefined && (!normalizedRecord || typeof normalizedRecord !== 'object' || Array.isArray(normalizedRecord))) {
    return res.status(400).json({ error: 'Normalized record must be an object' });
  }
  if (validationErrors !== undefined && (!Array.isArray(validationErrors) || validationErrors.length > 50 || validationErrors.some(x=>typeof x!=='string'))) {
    return res.status(400).json({ error: 'Validation errors must be an array of up to 50 text messages' });
  }
  try {
    const result=await pool.query(
      `UPDATE vehicle_import_rows SET status=$1,normalized_record=COALESCE($2::jsonb,normalized_record),
       validation_errors=COALESCE($3::jsonb,validation_errors),reviewed_by=$4,reviewed_at=now(),review_note=$5
       WHERE id=$6 AND status IN ('pending','validated') RETURNING id,status,reviewed_by,reviewed_at`,
      [status,normalizedRecord===undefined?null:JSON.stringify(normalizedRecord),
       validationErrors===undefined?null:JSON.stringify(validationErrors),req.auth.uid,
       typeof reviewNote==='string'?reviewNote.trim().slice(0,1000):null,req.params.rowId]
    );
    if(!result.rowCount) return res.status(404).json({ error: 'Pending import row not found or already closed' });
    res.json({ row: result.rows[0], published: false, message: 'Review saved. Approval does not publish vehicle data automatically.' });
  } catch {
    res.status(500).json({ error: 'Unable to save review decision' });
  }
});

app.get('/api/vehicles', async (req, res) => {
  const { category, search, state, city, condition = 'new' } = req.query;
  if (!['new','used'].includes(condition)) return res.status(400).json({ error: 'Invalid condition' });
  try {
    const values = [condition];
    const where = ["p.condition = $1", "p.verified_status = 'verified'", "p.valid_from <= CURRENT_DATE", "(p.valid_until IS NULL OR p.valid_until >= CURRENT_DATE)"];
    if (category) { values.push(String(category).toLowerCase()); where.push(`m.category = $${values.length}`); }
    if (search) { values.push(`%${String(search).slice(0,80)}%`); where.push(`(b.name ILIKE $${values.length} OR m.name ILIKE $${values.length} OR v.variant_name ILIKE $${values.length})`); }
    if (state) { values.push(String(state).slice(0,80)); where.push(`l.state_name = $${values.length}`); }
    if (city) { values.push(String(city).slice(0,80)); where.push(`l.city_name = $${values.length}`); }
    const result = await pool.query(`
      SELECT b.name AS brand, m.name AS model, m.category, m.image_url, m.image_source_name, m.image_source_url, COALESCE((SELECT json_agg(json_build_object('image_url',vi.image_url,'angle_label',vi.angle_label,'sort_order',vi.sort_order) ORDER BY vi.sort_order) FROM vehicle_images vi WHERE vi.model_id=m.id AND vi.is_active=true),'[]'::json) AS gallery, v.id AS variant_id, v.variant_name,
        v.model_year, l.state_name, l.city_name, p.condition, p.ex_showroom_price,
        p.road_tax, p.registration_fee, p.insurance, p.other_charges,
        p.id AS price_record_id, p.location_id, p.indicative_on_road_price, p.source_name, p.source_url, p.valid_from, p.valid_until
      FROM current_verified_vehicle_prices p
      JOIN vehicle_variants v ON v.id=p.variant_id
      JOIN vehicle_models m ON m.id=v.model_id
      JOIN vehicle_brands b ON b.id=m.brand_id
      JOIN locations l ON l.id=p.location_id
      WHERE ${where.join(' AND ')}
      ORDER BY b.name,m.name,v.variant_name LIMIT 100
    `, values);
    res.json({ count: result.rowCount, vehicles: result.rows });
  } catch {
    res.status(500).json({ error: 'Unable to retrieve vehicle listings' });
  }
});

app.post('/api/enquiries', enquiryLimiter, requirePhoneAuth, async (req, res) => {
  const validation = validateEnquiry(req.body, req.auth.phoneNumber);
  if (validation.error) return res.status(400).json({ error: validation.error });
  const { customerName, phoneE164, variantId, priceRecordId, locationId, requestedLoanAmount, consentVersion } = validation.value;
  try {
    const result = await pool.query(
      `INSERT INTO loan_enquiries (customer_name,phone_e164,vehicle_variant_id,price_record_id,location_id,requested_loan_amount,consent_version,consented_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,now()) RETURNING id,status,created_at`,
      [customerName, phoneE164, variantId, priceRecordId, locationId, requestedLoanAmount, consentVersion]
    );
    res.status(201).json({ enquiry: result.rows[0] });
  } catch {
    res.status(500).json({ error: 'Unable to save enquiry. Please try again later.' });
  }
});

app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, _req, res, _next) => {
  if (err instanceof SyntaxError) return res.status(400).json({ error: 'Invalid JSON body' });
  res.status(500).json({ error: 'Unexpected server error' });
});

const server = app.listen(port, () => console.log(`Bharat Finance API listening on port ${port}`));
async function shutdown() {
  server.close(async () => { await pool.end(); process.exit(0); });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
