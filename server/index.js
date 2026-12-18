import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import pg from 'pg';
import { validateEnquiry } from './enquiry-validation.js';
import { requirePhoneAuth, requireAdminAuth } from './phone-auth.js';
import { validateImportBatch, validateImportRows, validateImportReview, validateNormalizedImportRecord } from './admin-import-validation.js';
import { publishApprovedRows } from './import-publisher.js';
import { validatePriceDecision } from './price-review-validation.js';
import { validateVehicleQuery } from './vehicle-query-validation.js';
import { validateShowroomDecision } from './showroom-review-validation.js';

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
  methods: ['GET','POST','DELETE'],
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
  const validation = validateImportBatch(req.body);
  if (validation.error) return res.status(400).json({ error: validation.error });
  const { sourceName, sourceUrl, sourceLicense, notes } = validation.value;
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
  const validation = validateImportRows(req.body?.rows);
  if (validation.error) return res.status(400).json({ error: validation.error });
  const rows = validation.value;
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    const batch = await client.query('SELECT id,status FROM vehicle_import_batches WHERE id=$1 FOR UPDATE',[batchId]);
    if (!batch.rowCount) {
      if (client) await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Import batch not found.' });
    }
    if (batch.rows[0].status !== 'pending' && batch.rows[0].status !== 'reviewing') {
      if (client) await client.query('ROLLBACK');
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
    if (client) await client.query('ROLLBACK');
    res.status(500).json({ error: 'Unable to save import rows' });
  } finally {
    client?.release();
  }
});

app.get('/api/admin/import-batches/:batchId/rows', adminLimiter, requireAdminAuth, async (req, res) => {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(req.params.batchId)) return res.status(400).json({ error: 'Invalid import batch ID' });
  const status = typeof req.query.status === 'string' ? req.query.status : null;
  if (status && !['pending','validated','approved','rejected','published'].includes(status)) return res.status(400).json({ error: 'Invalid review status' });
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
  const validation = validateImportReview(req.body);
  if (validation.error) return res.status(400).json({ error: validation.error });
  const { status, normalizedRecord, validationErrors } = validation.value;
  const { reviewNote } = req.body || {};
  try {
    if (status === 'validated') {
      const existing = await pool.query('SELECT entity_type FROM vehicle_import_rows WHERE id=$1',[req.params.rowId]);
      if (!existing.rowCount) return res.status(404).json({ error: 'Import row not found.' });
      const recordValidation = validateNormalizedImportRecord(existing.rows[0].entity_type, normalizedRecord);
      if (recordValidation.error) return res.status(400).json({ error: recordValidation.error });
    }
    const result=await pool.query(
      `UPDATE vehicle_import_rows SET status=$1,normalized_record=COALESCE($2::jsonb,normalized_record),
       validation_errors=COALESCE($3::jsonb,validation_errors),reviewed_by=$4,reviewed_at=now(),review_note=$5
       WHERE id=$6 AND (
         ($1='validated' AND status='pending' AND $2 IS NOT NULL AND COALESCE($3::jsonb,validation_errors)='[]'::jsonb)
         OR ($1='rejected' AND status IN ('pending','validated'))
         OR ($1='approved' AND status='validated' AND normalized_record IS NOT NULL AND validation_errors='[]'::jsonb)
       ) RETURNING id,status,reviewed_by,reviewed_at`,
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


app.post('/api/admin/import-batches/:batchId/publish', adminLimiter, requireAdminAuth, async (req, res) => {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(req.params.batchId)) return res.status(400).json({ error: 'Invalid import batch ID' });
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.reviewer_uid',$1,true)", [req.auth.uid]);
    const result = await publishApprovedRows(client, req.params.batchId, req.auth.uid);
    if (result.error) {
      if (client) await client.query('ROLLBACK');
      return res.status(409).json({ error: result.error });
    }
    await client.query('COMMIT');
    res.json({ publishedCount: result.published.length, published: result.published, message: 'Approved records were published atomically. Price records remain pending verification and are not shown to customers.' });
  } catch (error) {
    if (client) await client.query('ROLLBACK');
    res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to publish approved import rows' });
  } finally {
    client?.release();
  }
});

app.get('/api/vehicles', async (req, res) => {
  const validation = validateVehicleQuery(req.query);
  if (validation.error) return res.status(400).json({ error: validation.error });
  const { category, search, state, city, condition, page, perPage } = validation.value;
  try {
    // Catalogue discovery is independent of price availability. A model stays searchable
    // even when this city has no verified price or the model has no variant records yet.
    const modelValues = [];
    const modelWhere = ['m.is_active = true'];
    if (category) {
      modelValues.push(String(category).toLowerCase());
      modelWhere.push(`m.category = ${modelValues.length}`);
    }
    if (search) {
      modelValues.push(`%${String(search).slice(0,80)}%`);
      modelWhere.push(`(b.name ILIKE ${modelValues.length} OR m.name ILIKE ${modelValues.length} OR EXISTS (SELECT 1 FROM vehicle_variants sv WHERE sv.model_id=m.id AND sv.is_active=true AND sv.variant_name ILIKE ${modelValues.length}))`);
    }

    const countResult = await pool.query(`
      SELECT COUNT(*)::int AS total
      FROM vehicle_models m
      JOIN vehicle_brands b ON b.id=m.brand_id
      LEFT JOIN vehicle_variants cv ON cv.model_id=m.id AND cv.is_active=true
      WHERE ${modelWhere.join(' AND ')}
    `, modelValues);
    const total = countResult.rows[0]?.total || 0;

    const priceValues = [condition];
    let locationFilter = '';
    if (state) {
      priceValues.push(String(state).slice(0,80));
      locationFilter += ` AND LOWER(l.state_name)=LOWER(${priceValues.length})`;
    }
    if (city) {
      priceValues.push(String(city).slice(0,80));
      locationFilter += ` AND LOWER(l.city_name)=LOWER(${priceValues.length})`;
    }
    const values = [...modelValues, ...priceValues, perPage, (page - 1) * perPage];
    const conditionParam = modelValues.length + 1;
    const limitParam = values.length - 1;
    const offsetParam = values.length;
    const result = await pool.query(`
      SELECT b.name AS brand, m.id AS model_id, m.name AS model, m.category, m.fuel_types,
        m.image_url, m.image_source_name, m.image_source_url,
        COALESCE((SELECT json_agg(json_build_object('image_url',vi.image_url,'angle_label',vi.angle_label,'sort_order',vi.sort_order) ORDER BY vi.sort_order)
          FROM vehicle_images vi WHERE vi.model_id=m.id AND vi.is_active=true),'[]'::json) AS gallery,
        COALESCE((SELECT json_agg(json_build_object('name',vc.colour_name,'hex_code',vc.hex_code,'image_url',vc.image_url) ORDER BY vc.sort_order,vc.colour_name)
          FROM vehicle_variant_colours vc WHERE vc.variant_id=v.id AND vc.is_active=true),'[]'::json) AS colours,
        v.id AS variant_id, v.variant_name, v.model_year, v.transmission, v.engine_cc, v.battery_kwh, v.seating_capacity,
        pl.state_name, pl.city_name, p.condition, p.odometer_km, p.ex_showroom_price,
        p.road_tax, p.registration_fee, p.insurance, p.other_charges,
        p.id AS price_record_id, p.location_id, p.indicative_on_road_price, p.source_name, p.source_url, p.valid_from, p.valid_until
      FROM vehicle_models m
      JOIN vehicle_brands b ON b.id=m.brand_id
      LEFT JOIN vehicle_variants v ON v.model_id=m.id AND v.is_active=true
      LEFT JOIN LATERAL (
        SELECT cp.*, l.state_name, l.city_name
        FROM current_verified_vehicle_prices cp
        JOIN locations l ON l.id=cp.location_id
        WHERE cp.variant_id=v.id AND cp.condition=${conditionParam}${locationFilter}
        ORDER BY cp.checked_at DESC, cp.valid_from DESC
        LIMIT 1
      ) p ON true
      LEFT JOIN locations pl ON pl.id=p.location_id
      WHERE ${modelWhere.join(' AND ')}
      ORDER BY b.name,m.name,v.variant_name
      LIMIT ${limitParam} OFFSET ${offsetParam}
    `, values);
    res.json({ count: result.rowCount, total, page, perPage, pages: Math.max(1,Math.ceil(total / perPage)), vehicles: result.rows });
  } catch {
    res.status(500).json({ error: 'Unable to retrieve vehicle catalogue' });
  }
});

app.get('/api/locations', async (req, res) => {
  const search = String(req.query.search || '').trim();
  if (search.length > 80) return res.status(400).json({ error: 'Location search is too long.' });
  try {
    const values = [];
    const where = search ? "WHERE city_name ILIKE $1 OR district_name ILIKE $1 OR pincode ILIKE $1 OR state_name ILIKE $1" : '';
    const orderBy = search
      ? "CASE WHEN city_name ILIKE $1 THEN 0 WHEN pincode ILIKE $1 THEN 1 WHEN district_name ILIKE $1 THEN 2 ELSE 3 END, state_name,district_name,city_name,pincode"
      : "state_name,district_name,city_name,pincode";
    if (search) values.push('%' + search + '%');
    const result = await pool.query(`
      SELECT DISTINCT state_code,state_name,district_name,city_name,pincode,lgd_code
      FROM locations ${where}
      ORDER BY ${orderBy}
      LIMIT 500
    `, values);
    res.json({ count: result.rowCount, locations: result.rows });
  } catch {
    res.status(500).json({ error: 'Unable to retrieve location directory.' });
  }
});

app.get('/api/showrooms', async (req, res) => {
  const { lat, lng, radius, city, state, variantId, search } = req.query;
  const searchText = typeof search === 'string' ? search.trim() : '';
  if (searchText.length > 80) return res.status(400).json({ error: 'Showroom search is too long.' });
  const hasLat = lat !== undefined;
  const hasLng = lng !== undefined;
  if (hasLat !== hasLng) return res.status(400).json({ error: 'Provide both latitude and longitude.' });
  const numericLat = hasLat ? Number(lat) : null;
  const numericLng = hasLng ? Number(lng) : null;
  const radiusKm = radius === undefined ? 25 : Number(radius);
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (variantId !== undefined && (typeof variantId !== 'string' || !uuidPattern.test(variantId))) return res.status(400).json({ error: 'Invalid vehicle variant.' });
  if ((hasLat && (!Number.isFinite(numericLat) || numericLat < -90 || numericLat > 90)) ||
      (hasLng && (!Number.isFinite(numericLng) || numericLng < -180 || numericLng > 180)) ||
      !Number.isFinite(radiusKm) || radiusKm < 1 || radiusKm > 100) {
    return res.status(400).json({ error: 'Invalid location or search radius.' });
  }
  if (!hasLat && !searchText && (typeof city !== 'string' || typeof state !== 'string' || !city.trim() || !state.trim() || city.length > 80 || state.length > 80)) {
    return res.status(400).json({ error: 'Select a valid city and state, enter a PIN code, or share your location.' });
  }
  try {
    const values = [];
    const variantFilter = variantId ? ` AND o.variant_id = ${hasLat ? 4 : searchText ? 2 : 3}` : '';
    let locationFilter = '';
    let distanceSelect = 'NULL::numeric AS distance_km';
    if (hasLat) {
      values.push(numericLat, numericLng, radiusKm);
      distanceSelect = 'ROUND((6371 * 2 * ASIN(SQRT(POWER(SIN(RADIANS(s.latitude - $1) / 2),2) + COS(RADIANS($1)) * COS(RADIANS(s.latitude)) * POWER(SIN(RADIANS(s.longitude - $2) / 2),2))))::numeric,1) AS distance_km';
      locationFilter = 's.latitude IS NOT NULL AND s.longitude IS NOT NULL AND (6371 * 2 * ASIN(SQRT(POWER(SIN(RADIANS(s.latitude - $1) / 2),2) + COS(RADIANS($1)) * COS(RADIANS(s.latitude)) * POWER(SIN(RADIANS(s.longitude - $2) / 2),2)))) <= $3';
    } else if (searchText) {
      values.push('%' + searchText + '%');
      locationFilter = '(s.city ILIKE $1 OR s.district_name ILIKE $1 OR s.state ILIKE $1 OR s.address ILIKE $1 OR s.pincode ILIKE $1)';
    } else {
      const locationText = city.trim();
      if (/^\d{6}$/.test(locationText)) {
        values.push(locationText);
        locationFilter = 's.pincode=$1';
      } else {
        values.push(locationText, state.trim());
        locationFilter = 'LOWER(s.city)=LOWER($1) AND LOWER(s.state)=LOWER($2)';
      }
    }
    if (variantId) values.push(variantId);
    const result = await pool.query(`
      SELECT s.id,s.name,s.address,s.city,s.district_name,s.state,s.pincode,s.phone,s.latitude,s.longitude,
        ${distanceSelect},
        COALESCE((SELECT json_agg(json_build_object(
          'id',o.id,'brand',b.name,'model',m.name,'variant_name',v.variant_name,
          'price_amount',o.price_amount,'price_type',o.price_type,'source_name',o.source_name,
          'source_url',o.source_url,'checked_at',o.checked_at
        ) ORDER BY o.price_amount) FROM showroom_variant_offers o
          JOIN vehicle_variants v ON v.id=o.variant_id
          JOIN vehicle_models m ON m.id=v.model_id
          JOIN vehicle_brands b ON b.id=m.brand_id
          WHERE o.showroom_id=s.id AND o.verified_status='verified'
            ${variantFilter}
            AND o.valid_from<=CURRENT_DATE AND (o.valid_until IS NULL OR o.valid_until>=CURRENT_DATE)
        ),'[]'::json) AS offers,
        COALESCE((SELECT array_agg(DISTINCT b.name ORDER BY b.name) FROM showroom_brands sb JOIN vehicle_brands b ON b.id=sb.brand_id WHERE sb.showroom_id=s.id),'{}') AS brand_names
      FROM showrooms s
      WHERE s.is_active=true AND s.verified_status='verified' AND ${locationFilter}
      ORDER BY distance_km NULLS LAST,s.name
      LIMIT 100
    `, values);
    res.json({ count: result.rowCount, radius_km: radiusKm, showrooms: result.rows });
  } catch {
    res.status(500).json({ error: 'Unable to retrieve verified showrooms.' });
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


app.get('/api/admin/showroom-offers/pending', adminLimiter, requireAdminAuth, async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT o.id,o.showroom_id,s.name AS showroom_name,s.city,s.state,
              b.name AS brand,m.name AS model,v.variant_name,o.price_amount,o.price_type,
              o.source_name,o.source_url,o.valid_from,o.valid_until,o.checked_at,o.verified_status
       FROM showroom_variant_offers o
       JOIN showrooms s ON s.id=o.showroom_id
       JOIN vehicle_variants v ON v.id=o.variant_id
       JOIN vehicle_models m ON m.id=v.model_id
       JOIN vehicle_brands b ON b.id=m.brand_id
       WHERE o.verified_status='pending'
       ORDER BY o.checked_at ASC LIMIT 200`
    );
    res.json({ offers: result.rows });
  } catch {
    res.status(500).json({ error: 'Unable to retrieve pending showroom offers' });
  }
});

app.post('/api/admin/showroom-offers/:offerId/decision', adminLimiter, requireAdminAuth, async (req, res) => {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(req.params.offerId)) return res.status(400).json({ error: 'Invalid showroom offer ID' });
  const validation = validateShowroomDecision(req.body);
  if (validation.error) return res.status(400).json({ error: validation.error });
  const { decision, reviewReason } = validation.value;
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    const current = await client.query(
      'SELECT id,verified_status FROM showroom_variant_offers WHERE id=$1 FOR UPDATE',
      [req.params.offerId]
    );
    if (!current.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Showroom offer not found.' });
    }
    const offer = current.rows[0];
    if (offer.verified_status !== 'pending') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Only pending showroom offers can be reviewed.' });
    }
    const nextStatus = decision === 'verify' ? 'verified' : 'rejected';
    const updated = await client.query(
      'UPDATE showroom_variant_offers SET verified_status=$2,checked_at=now() WHERE id=$1 RETURNING id,verified_status,checked_at',
      [offer.id,nextStatus]
    );
    await client.query(
      'INSERT INTO showroom_offer_review_events (offer_id,reviewer_uid,decision,review_reason,previous_status) VALUES ($1,$2,$3,$4,$5)',
      [offer.id,req.auth.uid,nextStatus,reviewReason,offer.verified_status]
    );
    await client.query('COMMIT');
    res.json({ offer: updated.rows[0], message: 'Showroom offer review and audit history saved.' });
  } catch {
    if (client) await client.query('ROLLBACK');
    res.status(500).json({ error: 'Unable to save showroom offer review decision' });
  } finally {
    client?.release();
  }
});

app.get('/api/admin/showrooms/pending', adminLimiter, requireAdminAuth, async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT id,name,address,city,state,pincode,phone,latitude,longitude,source_name,source_url,verified_status,checked_at,created_at
       FROM showrooms WHERE verified_status='pending' AND is_active=true
       ORDER BY created_at ASC LIMIT 200`
    );
    res.json({ showrooms: result.rows });
  } catch {
    res.status(500).json({ error: 'Unable to retrieve pending showroom records' });
  }
});

app.post('/api/admin/showrooms/:showroomId/decision', adminLimiter, requireAdminAuth, async (req, res) => {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(req.params.showroomId)) return res.status(400).json({ error: 'Invalid showroom ID' });
  const validation = validateShowroomDecision(req.body);
  if (validation.error) return res.status(400).json({ error: validation.error });
  const { decision, reviewReason } = validation.value;
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    const current = await client.query(
      'SELECT id,verified_status FROM showrooms WHERE id=$1 AND is_active=true FOR UPDATE',
      [req.params.showroomId]
    );
    if (!current.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Showroom record not found.' });
    }
    const showroom = current.rows[0];
    if (showroom.verified_status !== 'pending') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Only pending showroom records can be reviewed.' });
    }
    const nextStatus = decision === 'verify' ? 'verified' : 'rejected';
    const updated = await client.query(
      'UPDATE showrooms SET verified_status=$2,checked_at=now() WHERE id=$1 RETURNING id,name,verified_status,checked_at',
      [showroom.id, nextStatus]
    );
    await client.query(
      'INSERT INTO showroom_review_events (showroom_id,reviewer_uid,decision,review_reason,previous_status) VALUES ($1,$2,$3,$4,$5)',
      [showroom.id, req.auth.uid, nextStatus, reviewReason, showroom.verified_status]
    );
    await client.query('COMMIT');
    res.json({ showroom: updated.rows[0], message: 'Showroom review decision and audit history saved.' });
  } catch {
    if (client) await client.query('ROLLBACK');
    res.status(500).json({ error: 'Unable to save showroom review decision' });
  } finally {
    client?.release();
  }
});

app.get('/api/admin/prices/pending', adminLimiter, requireAdminAuth, async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT p.id,b.name AS brand,m.name AS model,v.variant_name,l.state_name,l.city_name,l.rto_code,
              p.condition,p.ex_showroom_price,p.road_tax,p.registration_fee,p.insurance,p.other_charges,
              p.odometer_km,p.source_name,p.source_url,p.valid_from,p.valid_until,p.verified_status
       FROM vehicle_prices p
       JOIN vehicle_variants v ON v.id=p.variant_id
       JOIN vehicle_models m ON m.id=v.model_id
       JOIN vehicle_brands b ON b.id=m.brand_id
       JOIN locations l ON l.id=p.location_id
       WHERE p.verified_status='pending'
       ORDER BY p.checked_at DESC NULLS LAST
       LIMIT 200`
    );
    res.json({ prices: result.rows });
  } catch {
    res.status(500).json({ error: 'Unable to retrieve pending price records' });
  }
});

app.post('/api/admin/prices/:priceId/verify', adminLimiter, requireAdminAuth, async (req, res) => {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(req.params.priceId)) return res.status(400).json({ error: 'Invalid price record ID' });
  const reason = typeof req.body?.reviewReason === 'string' ? req.body.reviewReason.trim() : '';
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.reviewer_uid',$1,true)", [req.auth.uid]);
    await client.query("SELECT set_config('app.review_reason',$1,true)", [reason]);
    const current = await client.query('SELECT id,source_name,source_url,valid_from,valid_until,verified_status FROM vehicle_prices WHERE id=$1 FOR UPDATE', [req.params.priceId]);
    if (!current.rowCount) {
      if (client) await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Price record not found.' });
    }
    const price = current.rows[0];
    if (price.verified_status !== 'pending') {
      if (client) await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Only pending price records can be verified.' });
    }
    const decision = validatePriceDecision(price, 'verify', reason);
    if (decision.error) {
      if (client) await client.query('ROLLBACK');
      return res.status(400).json({ error: decision.error });
    }
    const updated = await client.query(
      "UPDATE vehicle_prices SET verified_status='verified',checked_at=now() WHERE id=$1 RETURNING id,verified_status,checked_at",
      [req.params.priceId]
    );
    await client.query('COMMIT');
    res.json({ price: updated.rows[0], message: 'Price source review saved. It will appear only when its validity dates are current.' });
  } catch {
    if (client) await client.query('ROLLBACK');
    res.status(500).json({ error: 'Unable to verify price record' });
  } finally {
    client?.release();
  }
});

app.post('/api/admin/prices/:priceId/reject', adminLimiter, requireAdminAuth, async (req, res) => {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(req.params.priceId)) return res.status(400).json({ error: 'Invalid price record ID' });
  const reason = req.body?.reviewReason;
  const decision = validatePriceDecision(null, 'reject', reason);
  if (decision.error) return res.status(400).json({ error: decision.error });
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.reviewer_uid',$1,true)", [req.auth.uid]);
    await client.query("SELECT set_config('app.review_reason',$1,true)", [reason]);
    const updated = await client.query(
      "UPDATE vehicle_prices SET verified_status='rejected',checked_at=now() WHERE id=$1 AND verified_status='pending' RETURNING id,verified_status,checked_at",
      [req.params.priceId]
    );
    if (!updated.rowCount) {
      if (client) await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Price record was not pending or could not be found.' });
    }
    await client.query('COMMIT');
    res.json({ price: updated.rows[0], message: 'Price record rejected and the decision was added to audit history.' });
  } catch {
    if (client) await client.query('ROLLBACK');
    res.status(500).json({ error: 'Unable to reject price record' });
  } finally {
    client?.release();
  }
});

app.delete('/api/account/enquiries', enquiryLimiter, requirePhoneAuth, async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM loan_enquiries WHERE phone_e164=$1',
      [req.auth.phoneNumber]
    );
    res.json({ deletedCount: result.rowCount, message: 'Your saved loan enquiry records for this verified mobile number have been deleted.' });
  } catch {
    res.status(500).json({ error: 'Unable to delete enquiry records right now. Please try again later.' });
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
