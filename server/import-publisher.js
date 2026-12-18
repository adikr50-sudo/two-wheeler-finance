// Publishes only rows that have passed the separate validated -> approved review flow.
// The caller owns the surrounding database transaction.
export async function publishApprovedRows(client, batchId, reviewerUid) {
  const batch = await client.query(
    "SELECT id,status,source_name,source_url,source_license FROM vehicle_import_batches WHERE id=$1 FOR UPDATE",
    [batchId]
  );
  if (!batch.rowCount) return { error: "Import batch not found." };
  if (!["reviewing","pending"].includes(batch.rows[0].status)) {
    return { error: "This import batch has already been closed." };
  }
  const rows = await client.query(
    "SELECT id,row_number,entity_type,normalized_record,status,validation_errors FROM vehicle_import_rows WHERE batch_id=$1 ORDER BY row_number FOR UPDATE",
    [batchId]
  );
  const approved = rows.rows.filter(row => row.status === "approved");
  if (!approved.length) return { error: "There are no approved rows to publish." };
  if (approved.some(row => !row.normalized_record || row.validation_errors?.length)) {
    return { error: "An approved row is missing normalized data or has validation errors." };
  }

  const published = [];
  for (const row of approved) {
    const r = row.normalized_record;
    let result;
    if (row.entity_type === "brand") {
      result = await client.query(
        "INSERT INTO vehicle_brands(name) VALUES($1) ON CONFLICT(name) DO UPDATE SET name=EXCLUDED.name RETURNING id",
        [r.name.trim()]
      );
    } else if (row.entity_type === "model") {
      const brand = await client.query("SELECT id FROM vehicle_brands WHERE lower(name)=lower($1) LIMIT 1", [r.brand.trim()]);
      if (!brand.rowCount) throw new Error("Row " + row.row_number + ": brand must be imported first (" + r.brand + ").");
      result = await client.query(
        "INSERT INTO vehicle_models(brand_id,name,category) VALUES($1,$2,$3) ON CONFLICT(brand_id,name) DO UPDATE SET category=EXCLUDED.category RETURNING id",
        [brand.rows[0].id,r.model.trim(),r.category]
      );
    } else if (row.entity_type === "variant") {
      const model = await client.query(
        "SELECT m.id FROM vehicle_models m JOIN vehicle_brands b ON b.id=m.brand_id WHERE lower(b.name)=lower($1) AND lower(m.name)=lower($2) LIMIT 1",
        [r.brand.trim(),r.model.trim()]
      );
      if (!model.rowCount) throw new Error("Row " + row.row_number + ": model must be imported first.");
      const year = r.model_year === undefined || r.model_year === null || r.model_year === "" ? null : Number(r.model_year);
      const existing = await client.query(
        "SELECT id FROM vehicle_variants WHERE model_id=$1 AND lower(variant_name)=lower($2) AND model_year IS NOT DISTINCT FROM $3::smallint LIMIT 1",
        [model.rows[0].id,r.variant.trim(),year]
      );
      result = existing.rowCount ? existing : await client.query(
        "INSERT INTO vehicle_variants(model_id,variant_name,model_year,transmission,engine_cc,battery_kwh,seating_capacity) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id",
        [model.rows[0].id,r.variant.trim(),year,r.transmission ?? null,r.engine_cc ?? null,r.battery_kwh ?? null,r.seating_capacity ?? null]
      );
    } else if (row.entity_type === "location") {
      const rto = r.rto_code || null;
      const existing = await client.query(
        "SELECT id FROM locations WHERE state_code=$1 AND lower(city_name)=lower($2) AND rto_code IS NOT DISTINCT FROM $3 LIMIT 1",
        [r.state_code,r.city_name.trim(),rto]
      );
      result = existing.rowCount ? await client.query(
        "UPDATE locations SET district_name=COALESCE(district_name,$2),pincode=COALESCE(pincode,$3),lgd_code=COALESCE(lgd_code,$4),source_name=COALESCE(source_name,$5),source_url=COALESCE(source_url,$6) WHERE id=$1 RETURNING id",
        [existing.rows[0].id,r.district_name || null,r.pincode || null,r.lgd_code || null,r.source_name || batch.rows[0].source_name,r.source_url || batch.rows[0].source_url]
      ) : await client.query(
        "INSERT INTO locations(state_code,state_name,city_name,rto_code,district_name,pincode,lgd_code,source_name,source_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",
        [r.state_code,r.state_name.trim(),r.city_name.trim(),rto,r.district_name || null,r.pincode || null,r.lgd_code || null,r.source_name || batch.rows[0].source_name,r.source_url || batch.rows[0].source_url]
      );
    } else if (row.entity_type === "showroom") {
      const existing = await client.query(
        "SELECT id FROM showrooms WHERE lower(name)=lower($1) AND lower(city)=lower($2) AND lower(state)=lower($3) AND lower(address)=lower($4) LIMIT 1",
        [r.name.trim(),r.city.trim(),r.state.trim(),r.address.trim()]
      );
      result = existing.rowCount ? existing : await client.query(
        "INSERT INTO showrooms(name,address,city,district_name,state,pincode,phone,latitude,longitude,source_name,source_url,verified_status,is_active) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'pending',true) RETURNING id",
        [r.name.trim(),r.address.trim(),r.city.trim(),r.district_name || null,r.state.trim(),r.pincode || null,r.phone || null,r.latitude ?? null,r.longitude ?? null,r.source_name.trim(),r.source_url.trim()]
      );
      if (!existing.rowCount && Array.isArray(r.brand_names)) {
        for (const brandName of r.brand_names) {
          const brand = await client.query("SELECT id FROM vehicle_brands WHERE lower(name)=lower($1) LIMIT 1",[brandName.trim()]);
          if (brand.rowCount) await client.query("INSERT INTO showroom_brands(showroom_id,brand_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[result.rows[0].id,brand.rows[0].id]);
        }
      }
    } else if (row.entity_type === "price") {
      const refs = await client.query(
        "SELECT v.id AS variant_id,l.id AS location_id FROM vehicle_variants v JOIN vehicle_models m ON m.id=v.model_id JOIN vehicle_brands b ON b.id=m.brand_id JOIN locations l ON l.state_code=$4 AND lower(l.city_name)=lower($5) WHERE lower(b.name)=lower($1) AND lower(m.name)=lower($2) AND lower(v.variant_name)=lower($3) AND v.model_year IS NOT DISTINCT FROM $6::smallint AND ($7::text IS NULL OR l.rto_code=$7) LIMIT 2",
        [r.brand.trim(),r.model.trim(),r.variant.trim(),r.state_code,r.city_name.trim(),r.model_year ? Number(r.model_year) : null,r.rto_code || null]
      );
      if (!refs.rowCount) throw new Error("Row " + row.row_number + ": matching variant and location must exist before importing a price.");
      if (refs.rowCount > 1) throw new Error("Row " + row.row_number + ": this city has multiple RTO or model-year matches; provide rto_code and model_year.");
      result = await client.query(
        "INSERT INTO vehicle_prices(variant_id,location_id,condition,ex_showroom_price,road_tax,registration_fee,insurance,other_charges,odometer_km,source_name,source_url,verified_status,valid_from,valid_until) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'pending',$12,$13) RETURNING id",
        [refs.rows[0].variant_id,refs.rows[0].location_id,r.condition,Number(r.ex_showroom_price),Number(r.road_tax ?? 0),Number(r.registration_fee ?? 0),Number(r.insurance ?? 0),Number(r.other_charges ?? 0),r.odometer_km === undefined ? null : Number(r.odometer_km),r.source_name,r.source_url,r.valid_from,r.valid_until || null]
      );
      await client.query(
        "UPDATE vehicle_prices SET checked_at=now() WHERE id=$1",
        [result.rows[0].id]
      );
    } else if (row.entity_type === "image") {
      const model = await client.query(
        "SELECT m.id FROM vehicle_models m JOIN vehicle_brands b ON b.id=m.brand_id WHERE lower(b.name)=lower($1) AND lower(m.name)=lower($2) LIMIT 1",
        [r.brand.trim(),r.model.trim()]
      );
      if (!model.rowCount) throw new Error("Row " + row.row_number + ": model must exist before importing its image.");
      await client.query(
        "INSERT INTO vehicle_images(model_id,image_url,angle_label,sort_order,image_source_name,image_source_url,verified_at,is_active) VALUES($1,$2,$3,$4,$5,$6,now(),true)",
        [model.rows[0].id,r.image_url,r.angle_label || "Gallery",Number.isInteger(Number(r.sort_order)) ? Number(r.sort_order) : 0,r.source_name,r.source_url]
      );
      await client.query(
        "UPDATE vehicle_models SET image_url=COALESCE(image_url,$2),image_source_name=COALESCE(image_source_name,$3),image_source_url=COALESCE(image_source_url,$4),image_checked_at=COALESCE(image_checked_at,now()) WHERE id=$1",
        [model.rows[0].id,r.image_url,r.source_name,r.source_url]
      );
      result = { rows: [{ id: model.rows[0].id }] };
    } else {
      throw new Error("Row " + row.row_number + ": unsupported entity type.");
    }
    published.push({ rowId: row.id, rowNumber: row.row_number, entityType: row.entity_type, recordId: result.rows[0].id });
  }

  await client.query(
    "UPDATE vehicle_import_rows SET status='published',reviewed_by=$2,reviewed_at=now(),review_note=concat_ws(E'\\n',NULLIF(review_note,''),'Published by ' || $2) WHERE batch_id=$1 AND status='approved'",
    [batchId,reviewerUid]
  );
  await client.query(
    "UPDATE vehicle_import_batches SET status=CASE WHEN NOT EXISTS (SELECT 1 FROM vehicle_import_rows WHERE batch_id=$1 AND status IN ('pending','validated','approved')) THEN 'completed' ELSE 'reviewing' END WHERE id=$1",
    [batchId]
  );
  return { published };
}
