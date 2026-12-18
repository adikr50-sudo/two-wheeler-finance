# Vehicle and price data import guide

The database separates vehicle identity from location-specific prices.

## Import order
1. vehicle_brands
2. vehicle_models
3. vehicle_variants
4. locations
5. vehicle_prices

Every price row must include a named source, source URL where available, checked date, validity dates and verification status. Never mark dealer estimates, crowdsourced values or sample values as verified. On-road totals are ex-showroom price + road tax + registration + insurance + other declared charges. State/city/RTO and variant must match.

Used prices are separate records with condition used; include odometer reading when known. Do not mix used asking prices with new-vehicle ex-showroom prices.

## Populate the starter catalogue

The repository includes a broad starter model list in `database/seed_vehicle_catalog.sql`. To create/update the schema, apply all numbered migrations and insert the starter catalogue in one transaction, configure `DATABASE_URL` and then run:

```bash
npm run db:seed
```

Optional TLS setting for managed PostgreSQL:

```bash
PGSSL=true
```

The command applies `database/schema.sql`, every numbered migration in ascending order, and then `database/seed_vehicle_catalog.sql`. It is safe to re-run: brand/model inserts are conflict-safe. It prints the actual active model and two-wheeler counts from the database. It does not create variants, invent prices, add unlicensed photos, or mark any price as verified. Keep database credentials in the hosting provider's environment/secrets, never in GitHub source files.

## CSV template
brand,model,category,variant,model_year,state_code,state_name,city_name,rto_code,condition,ex_showroom_price,road_tax,registration_fee,insurance,other_charges,odometer_km,source_name,source_url,verified_status,valid_from,valid_until

## Important
No nationwide official live price feed is configured yet. Populate from licensed/authorized sources and verify before changing status to verified. Never present illustrative catalogue values as live quotes.

## Secure Admin Panel publication workflow

Apply migrations in numeric order, including `006_import_publication_state.sql`, before enabling the publication endpoint. The administrator workflow is:

1. Create a source-tracked batch and stage rows in dependency order (brand, model, variant, location, then price/image).
2. Review each row and confirm its normalized record. The server validates the entity-specific fields.
3. Approve only records whose source and usage rights have been checked.
4. Use **Publish approved rows** in the Admin Panel. Publishing is transactional; a failed row rolls back the entire publication attempt.
5. Published rows are marked `published` and cannot be published a second time. A batch remains open while unreviewed rows remain.
6. Imported prices are deliberately inserted with `verified_status='pending'`. A separate price verification process must confirm the source and validity before a price is visible to customers. Image rows become active only after the administrator has reviewed their source and authorization.

Price rows must identify a unique variant and location. If a city has multiple RTOs or the model has multiple model-year variants, include `rto_code` and `model_year` so the import cannot attach a price to an ambiguous record.


## India-wide location directory

The application location schema supports state, district, city/town, PIN code and LGD identifier. The official Ministry of Panchayati Raj Local Government Directory (LGD) is the authoritative source for administrative geography and is updated periodically:
- https://lgdirectory.gov.in/
- https://data.gov.in/catalog/local-government-directory-lgd

Download the relevant official LGD district/sub-district/locality CSV from the LGD/OGD portal. Supply columns for state code, state name and district name. If the selected official file contains city/town, sub-district or village names, those are imported as searchable localities; a district-only file is also supported by adding the district itself as a searchable locality. PIN and LGD codes are imported when present. Then run:

```bash
npm run db:import-locations -- path/to/LGD_locations.csv
```

Optional source URL override:

```bash
LGD_SOURCE_URL=https://lgdirectory.gov.in/ npm run db:import-locations -- path/to/LGD_locations.csv
```

The importer records the source, avoids duplicate locality rows and does not create showroom records. LGD administrative records are not a substitute for a current postal PIN directory or a dealer directory. Only showrooms sourced from manufacturer/authorized dealer listings and reviewed by an administrator should be published.


## Showroom directory imports

Showrooms can be staged in the Admin Panel using the **Use showroom template** button. Each row must include the exact dealer name, street address, city, state, source name and HTTPS source URL. Optional fields include six-digit PIN, phone, GPS coordinates and known brand names. The publisher inserts new dealers as **pending**; they are not visible to customers until an administrator checks the dealer's identity, address and source and verifies the record.

Use manufacturer/authorized-dealer locator pages as the source of truth where available. For example:
- Royal Enfield: https://dealers.royalenfield.com/
- Bajaj Auto: https://www.bajajauto.com/dealer-locator
- Honda 2Wheelers India: https://www.honda2wheelersindia.com/dealer-locator

Do not mark a third-party directory record as manufacturer-authorized without independently checking it. A complete nationwide directory requires importing and maintaining dealer records from each brand's locator; there is no single complete public government showroom registry.


## Automated India-wide LGD import

The repository includes a scheduled/manual GitHub Actions workflow at **Import India LGD location directory**. It retrieves the latest checksum-published Parquet release for districts, sub-districts and villages, stages the records, and inserts new administrative localities in batches. The published release metadata and checksums are recorded by the upstream project:
- https://github.com/ramSeraph/opendata/releases/tag/lgd-parquet-latest
- Original government directory: https://lgdirectory.gov.in/
- Ministry of Panchayati Raj LGD overview: https://panchayat.gov.in/lgd/

Before the workflow can run, add the production PostgreSQL connection as a GitHub Actions repository secret named **DATABASE_URL**. If the database requires SSL, also add **PGSSL** with value `true`. Never commit a database URL or password to the repository. The workflow first applies the existing schema/migrations and vehicle seed, then imports the latest available LGD release; it runs manually or weekly. The release is a mirrored LGD export, not a live government API. It supplies district/sub-district/village administrative geography, not a complete postal PIN directory or showroom database.

## External dealer directories in the app

The showroom screen links to live third-party dealer directories and manufacturer locators as a fallback while Bharat Finance's own verified showroom database is being populated. Listings on external sites are not copied into Bharat Finance automatically and must not be represented as locally verified records. Use the Admin Panel showroom import/review workflow for records that are independently checked against the manufacturer/authorized-dealer source.


### Bulk showroom CSV import

For a licensed/authorized provider export, normalize the CSV columns to `name,address,city,state,source_name,source_url`. Optional columns are `district_name,pincode,phone,latitude,longitude,brand_names` (separate multiple brands with semicolons). Then run:

```bash
npm run db:import-showrooms -- path/to/authorized_showrooms.csv
```

The importer checks required fields, HTTPS source references, PIN format and coordinates, avoids exact duplicate dealer rows, links known vehicle brands, and inserts every new dealer as **pending**. Pending dealers are intentionally excluded from customer showroom search until a human administrator confirms the dealer and source. Do not bulk-import scraped or unlicensed contact data.
