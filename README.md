# Bharat Vehicle Finance

Mobile-first India vehicle discovery and EMI estimate PWA prototype.

## Included
- Responsive vehicle catalogue with search and vehicle-type filters.
- State/city selector (starter options; not an exhaustive location database).
- EMI calculator with adjustable price, down payment, annual interest and tenure.
- Local demo enquiry form and browser-local enquiry list.
- GitHub Actions workflow builds the production web bundle.

## Run
`npm install`
`npm run dev`

## Important limitations
Vehicle entries and prices are illustrative sample data, not a verified nationwide live catalogue. On-road prices require current RTO, insurance, variant and dealer data. Enquiries are stored only in the browser and are not sent to a server. No lender integration, credit decision, payment processing or customer authentication is implemented. Add a secure backend, consent and privacy controls before production use.

## Build
GitHub Actions runs on push to main and uploads the `dist/` folder as an artifact.