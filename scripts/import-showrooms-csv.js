import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const { Pool } = pg;
const file = process.argv[2];
if (!file) {
  console.error('Usage: npm run db:import-showrooms -- path/to/authorized_showrooms.csv');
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
  for (const name of names) if (row[name]) return row[name].trim();
  return '';
}
function optionalNumber(value, field, min, max) {
  if (!value) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) throw new Error('Invalid ' + field + ': ' + value);
  return number;
}

const input = parseCsv(await readFile(file, 'utf8'));
const records = [];
const seen = new Set();
let skipped = 0;
for (const row of input) {
  const record = {
    name: pick(row, ['name','showroomname','dealername']),
    address: pick(row, ['address','fulladdress','streetaddress']),
    city: pick(row, ['city','cityname','town']),
    district: pick(row, ['districtname','district']),
    state: pick(row, ['state','statename']),
    pincode: pick(row, ['pincode','pin','postalcode']),
    phone: pick(row, ['phone','telephone','mobile','contactnumber']),
    latitude: optionalNumber(pick(row, ['latitude','lat']), 'latitude', -90, 90),
    longitude: optionalNumber(pick(row, ['longitude','lng','lon']), 'longitude', -180, 180),
    sourceName: pick(row, ['sourcename','source']),
    sourceUrl: pick(row, ['sourceurl','sourcepage','url']),
    brands: pick(row, ['brandnames','brands','brand']).split(/[;|]/).map(value => value.trim()).filter(Boolean)
  };
  if (!record.name || !record.address || !record.city || !record.state || !record.sourceName || !/^https:\/\//i.test(record.sourceUrl)) {
    skipped++;
    continue;
  }
  if (record.pincode && !/^\d{6}$/.test(record.pincode)) throw new Error('Invalid PIN for ' + record.name + ': ' + record.pincode);
  if (record.phone && record.phone.length > 30) throw new Error('Phone field is too long for ' + record.name);
  if ((record.latitude === null) !== (record.longitude === null)) throw new Error('Both latitude and longitude are required for ' + record.name);
  const key = [record.name,record.address,record.city,record.state].map(value => value.toLowerCase()).join('\u0000');
  if (seen.has(key)) { skipped++; continue; }
  seen.add(key);
  records.push(record);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
  max: 1
});
let inserted = 0, duplicates = 0, linkedBrands = 0;
try {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (let offset = 0; offset < records.length; offset += 250) {
      const batch = records.slice(offset, offset + 250);
      for (const record of batch) {
        const result = await client.query(`
          INSERT INTO showrooms(
            name,address,city,district_name,state,pincode,phone,latitude,longitude,
            source_name,source_url,verified_status,is_active
          )
          SELECT $1,$2,$3,NULLIF($4,''),$5,NULLIF($6,''),NULLIF($7,''),
            $8,$9,$10,$11,'pending',true
          WHERE NOT EXISTS (
            SELECT 1 FROM showrooms existing
            WHERE LOWER(existing.name)=LOWER($1)
              AND LOWER(existing.city)=LOWER($3)
              AND LOWER(existing.state)=LOWER($5)
              AND LOWER(existing.address)=LOWER($2)
          )
          RETURNING id
        `, [record.name,record.address,record.city,record.district,record.state,record.pincode,record.phone,record.latitude,record.longitude,record.sourceName,record.sourceUrl]);
        if (!result.rowCount) { duplicates++; continue; }
        inserted++;
        for (const brand of record.brands) {
          const link = await client.query(`
            INSERT INTO showroom_brands(showroom_id,brand_id)
            SELECT $1,id FROM vehicle_brands WHERE LOWER(name)=LOWER($2)
            ON CONFLICT DO NOTHING
          `, [result.rows[0].id,brand]);
          linkedBrands += link.rowCount;
        }
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  console.log(JSON.stringify({
    inputRows: input.length,
    validRows: records.length,
    insertedPendingShowrooms: inserted,
    duplicates: duplicates + skipped,
    linkedBrandRecords: linkedBrands,
    note: 'All imported showroom records remain pending and are hidden from public results until an administrator verifies them.'
  }, null, 2));
} catch (error) {
  console.error('Showroom import failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
