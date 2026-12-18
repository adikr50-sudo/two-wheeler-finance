#!/usr/bin/env python3
"""Import the latest published LGD state/district/subdistrict/village Parquet exports.

The release is a checksum-published mirror of Ministry of Panchayati Raj LGD data.
No showroom, PIN, pricing, or dealer information is fabricated by this importer.
"""
import csv
import hashlib
import json
import os
import re
import tempfile
import urllib.request
from pathlib import Path

import duckdb
import psycopg

RELEASE_API = "https://api.github.com/repos/ramSeraph/opendata/releases/tags/lgd-parquet-latest"
RELEASE_PAGE = "https://github.com/ramSeraph/opendata/releases/tag/lgd-parquet-latest"
DATASETS = ("districts", "subdistricts", "villages")
USER_AGENT = "BharatFinance-LGD-import/1.0"


def fetch_json(url):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)


def normalize(value):
    return re.sub(r"[^a-z0-9]", "", value.lower())


def choose_column(columns, aliases, required=True):
    lookup = {normalize(column): column for column in columns}
    for alias in aliases:
        if normalize(alias) in lookup:
            return lookup[normalize(alias)]
    if required:
        raise RuntimeError("Required LGD field missing. Available fields: " + ", ".join(columns))
    return None


def ident(value):
    return '"' + value.replace('"', '""') + '"'


def expression(column):
    return "COALESCE(NULLIF(TRIM(CAST(" + ident(column) + " AS VARCHAR)), ''), '')" if column else "''"


def download_asset(asset, directory):
    url = asset["browser_download_url"]
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    target = Path(directory) / asset["name"]
    digest = hashlib.sha256()
    with urllib.request.urlopen(request, timeout=180) as response, target.open("wb") as output:
        while True:
            chunk = response.read(1024 * 1024)
            if not chunk:
                break
            output.write(chunk)
            digest.update(chunk)
    expected = asset.get("digest") or ""
    if expected.startswith("sha256:") and digest.hexdigest() != expected.split(":", 1)[1]:
        raise RuntimeError("Checksum mismatch for " + asset["name"])
    return target


def dataset_query(connection, dataset, parquet_path):
    parquet_sql_path = "'" + str(parquet_path).replace("'", "''") + "'"
    description = connection.execute(
        "DESCRIBE SELECT * FROM read_parquet(" + parquet_sql_path + ")"
    ).fetchall()
    columns = [row[0] for row in description]
    state_code = choose_column(columns, ["state_code", "statecode"])
    state_name = choose_column(columns, ["state_name_english", "state_name", "statenameenglish", "statename"])
    district_name = choose_column(columns, ["district_name_english", "district_name", "districtnameenglish", "districtname"], required=dataset != "districts")
    if dataset == "districts":
        locality = choose_column(columns, ["district_name_english", "district_name", "districtnameenglish", "districtname"])
        lgd_code = choose_column(columns, ["district_code", "districtcode"])
        district_name = locality
    elif dataset == "subdistricts":
        locality = choose_column(columns, ["subdistrict_name_english", "subdistrict_name", "sub_district_name", "subdistrictnameenglish", "subdistrictname"])
        lgd_code = choose_column(columns, ["subdistrict_code", "subdistrictcode"])
    else:
        locality = choose_column(columns, ["village_name_english", "village_name", "villagenameenglish", "villagename"])
        lgd_code = choose_column(columns, ["village_code", "villagecode"])
    pin = choose_column(columns, ["pincode", "pin_code", "postal_code"], required=False)
    where = " WHERE " + expression(locality) + " <> ''"
    return (
        "SELECT " + expression(state_code) + " AS state_code, " +
        expression(state_name) + " AS state_name, " +
        expression(district_name) + " AS district_name, " +
        expression(locality) + " AS city_name, " +
        expression(pin) + " AS pincode, " +
        expression(lgd_code) + " AS lgd_code " +
        "FROM read_parquet('" + str(parquet_path).replace("'", "''") + "')" + where
    )


def main():
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        raise RuntimeError("DATABASE_URL GitHub Actions secret is not configured.")
    release = fetch_json(RELEASE_API)
    assets = {asset["name"]: asset for asset in release.get("assets", [])}
    chosen = {}
    for dataset in DATASETS:
        candidates = [
            asset for name, asset in assets.items()
            if name.startswith(dataset + ".") and name.endswith(".parquet")
        ]
        if not candidates:
            raise RuntimeError("Latest LGD release is missing " + dataset + " Parquet data.")
        chosen[dataset] = max(candidates, key=lambda item: item.get("updated_at", item.get("created_at", "")))

    with tempfile.TemporaryDirectory(prefix="bharat-finance-lgd-") as temp:
        files = {name: download_asset(asset, temp) for name, asset in chosen.items()}
        duck = duckdb.connect()
        try:
            selects = [dataset_query(duck, name, files[name]) for name in DATASETS]
            csv_path = Path(temp) / "lgd_locations.csv"
            union_sql = " UNION ALL ".join(selects)
            duck.execute(
                "COPY (" + union_sql + ") TO '" + str(csv_path).replace("'", "''") +
                "' (FORMAT CSV, HEADER TRUE, DELIMITER ',')"
            )
        finally:
            duck.close()

        source_name = "LGD administrative directory (Ministry of Panchayati Raj export)"
        source_url = RELEASE_PAGE
        conninfo = database_url
        if os.environ.get("PGSSL", "").lower() == "true" and "sslmode=" not in conninfo:
            conninfo += ("&" if "?" in conninfo else "?") + "sslmode=require"
        with psycopg.connect(conninfo) as connection:
            with connection.cursor() as cursor:
                cursor.execute("""
                    CREATE TEMP TABLE lgd_location_stage (
                      state_code text, state_name text, district_name text,
                      city_name text, pincode text, lgd_code text
                    ) ON COMMIT DROP
                """)
                with csv_path.open("r", encoding="utf-8", newline="") as stream:
                    with cursor.copy(
                        "COPY lgd_location_stage(state_code,state_name,district_name,city_name,pincode,lgd_code) FROM STDIN WITH (FORMAT CSV, HEADER TRUE)"
                    ) as copy:
                        while chunk := stream.read(1024 * 1024):
                            copy.write(chunk)
                cursor.execute("""
                    INSERT INTO locations(
                      state_code,state_name,district_name,city_name,pincode,lgd_code,source_name,source_url
                    )
                    SELECT DISTINCT i.state_code,i.state_name,NULLIF(i.district_name,''),
                      i.city_name,NULLIF(i.pincode,''),NULLIF(i.lgd_code,''),%s,%s
                    FROM lgd_location_stage i
                    WHERE i.state_code<>'' AND i.state_name<>'' AND i.city_name<>''
                      AND NOT EXISTS (
                        SELECT 1 FROM locations existing
                        WHERE existing.state_code=i.state_code
                          AND LOWER(existing.city_name)=LOWER(i.city_name)
                          AND COALESCE(LOWER(existing.district_name),'')=COALESCE(LOWER(NULLIF(i.district_name,'')),'')
                          AND COALESCE(existing.pincode,'')=COALESCE(NULLIF(i.pincode,''),'')
                          AND (NULLIF(i.lgd_code,'') IS NULL OR existing.lgd_code=NULLIF(i.lgd_code,''))
                      )
                """, (source_name, source_url))
                inserted = cursor.rowcount
                cursor.execute("SELECT COUNT(*) FROM lgd_location_stage")
                staged = cursor.fetchone()[0]
            connection.commit()

    summary = {
        "release": release.get("tag_name"),
        "release_updated_at": release.get("updated_at"),
        "datasets": {name: asset["name"] for name, asset in chosen.items()},
        "staged_location_rows": staged,
        "inserted_location_rows": inserted,
        "source": source_url,
        "note": "Administrative geography only. No showroom or postal PIN completeness is implied."
    }
    Path("lgd-import-summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
