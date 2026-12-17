export function getCatalogueRows({ liveVehicles, condition, status, sampleVehicles }) {
  if (Array.isArray(liveVehicles) && liveVehicles.length > 0) return liveVehicles;
  if (status === 'demo' || status === 'offline') {
    return condition === 'new' ? sampleVehicles : [];
  }
  return [];
}
