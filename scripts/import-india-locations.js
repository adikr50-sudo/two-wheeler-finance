import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const { Pool } = pg;
const file = process.argv[2];
if (!file) {
  console.error('Usage: npm run db:import-locations -- path/to/LGD_locations.csv');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required. Keep it in the hosting environment, never in source control.');
  process.exit(1);
}

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted && ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) { row.push(field.trim()); field = ''; }
    else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field.trim()); field = '';
      if (row.some(value => value !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field || row.length) { row.push(field.trim()); if (row.some(value => value !== '')) rows.push(row); }
  if (rows.length < 2) throw new Error('CSV has no data rows.');
  const headers = rows.shift().map(value => value.toLowerCase().replace(/[^a-z0-9]/g, ''));
  return rows.map(values => Object.fromEntries(headers.map((key, index) => [key, values[index] || ''])));
}
function pick(row, names) {
  for (const name of names) {
    const value = row[name];
    if (value) return value.trim();
  }
  return '';
}

const rows = parseCsv(await readFile(file, 'utf8'));
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
  max: 1
});
let inserted = 0, skipped = 0;
const prepared = [];
const seen = new Set();
for (const row of rows) {
  const stateCode = pick(row, ['statecode','state_code']);
  const stateName = pick(row, ['statenameenglish','statename','state_name']);
  const district = pick(row, ['districtnameenglish','districtname','district_name']);
  const city = pick(row, ['cityname','city_name','townname','subdistrictnameenglish','subdistrictname','sub_district_name','villagenameenglish','villagename','village_name','districtnameenglish','districtname','district_name']);
  const pincode = pick(row, ['pincode','pin_code','postalcode']);
  const lgdCode = pick(row, ['lgdcode','locationcode','subdistrictcode','villagecode','districtcode']);
  if (!stateCode || !stateName || !city) { skipped++; continue; }
  const key = [stateCode,stateName,district,city,pincode].map(value => value.trim().toLowerCase()).join('\\u0000');
  if (seen.has(key)) { skipped++; continue; }
  seen.add(key);
  prepared.push([stateCode,stateName,district,city,pincode,lgdCode]);
}
try {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const batchSize = 2000;
    for (let offset = 0; offset < prepared.length; offset += batchSize) {
      const batch = prepared.slice(offset, offset + batchSize);
      const columns = Array.from({ length: 6 }, (_, column) => batch.map(record => record[column]));
      const result = await client.query(`
        INSERT INTO locations(state_code,state_name,district_name,city_name,pincode,lgd_code,source_name,source_url)
        SELECT incoming.state_code,incoming.state_name,NULLIF(incoming.district_name,''),incoming.city_name,
          NULLIF(incoming.pincode,''),NULLIF(incoming.lgd_code,''),
          'Ministry of Panchayati Raj - Local Government Directory',$7
        FROM unnest($1::text[],$2::text[],$3::text[],$4::text[],$5::text[],$6::text[])
          AS incoming(state_code,state_name,district_name,city_name,pincode,lgd_code)
        WHERE NOT EXISTS (
          SELECT 1 FROM locations existing
          WHERE existing.state_code=incoming.state_code
            AND LOWER(existing.city_name)=LOWER(incoming.city_name)
            AND COALESCE(LOWER(existing.district_name),'')=COALESCE(LOWER(NULLIF(incoming.district_name,'')),'')
            AND COALESCE(existing.pincode,'')=COALESCE(NULLIF(incoming.pincode,''),'')
        )
      `, [...columns, process.env.LGD_SOURCE_URL || 'https://lgdirectory.gov.in/']);
      inserted += result.rowCount;
      skipped += batch.length - result.rowCount;
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  console.log(JSON.stringify({ inputRows: rows.length, inserted, skipped, source: process.env.LGD_SOURCE_URL || 'https://lgdirectory.gov.in/' }, null, 2));
  console.log('Imported administrative location records only; showroom records still require separate verified imports.');
} finally {
  await pool.end();
}
