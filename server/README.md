# Backend API

## Setup
1. Create a PostgreSQL database.
2. Run `database/schema.sql` against it.
3. Copy `.env.example` to `.env` and set DATABASE_URL, PGSSL and CORS_ORIGIN.
4. Install dependencies with `npm install`.
5. Start the API with `npm start`.

Never commit a real .env file or database credentials.

## Endpoints
- GET /api/health — API and database health.
- GET /api/vehicles?category=bike&state=Jharkhand&city=Ranchi&condition=new&search=Hero — returns only verified, in-date prices.
- POST /api/enquiries — accepts customerName, phone, optional UUID references, optional requestedLoanAmount, consentVersion and consent:true. Explicit consent is mandatory.

The API uses parameterized SQL, request size limits, security headers, CORS allow-listing and rate limiting. Configure HTTPS at the hosting layer. Before public launch, add authentication/authorization for staff workflows, retention/deletion controls, audit logs, monitoring and a privacy policy reviewed for applicable Indian law. Do not collect customer details until those controls and consent copy are in place.
