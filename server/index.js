import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import pg from 'pg';
import { validateEnquiry } from './enquiry-validation.js';
import { requirePhoneAuth } from './phone-auth.js';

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
