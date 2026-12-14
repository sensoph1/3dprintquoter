/**
 * Return normalized print plates for a job, preserving legacy jobs without `plates`.
 */
export const getJobPlates = (job, defaultFilamentId = 1) => {
  if (Array.isArray(job?.plates) && job.plates.length > 0) {
    return job.plates;
  }
  const fallbackMaterials = Array.isArray(job?.materials) && job.materials.length > 0
    ? job.materials
    : [{ filamentId: defaultFilamentId, grams: 0 }];
  return [
    {
      name: 'Plate 1',
      hours: parseFloat(job?.hours) || 0,
      materials: fallbackMaterials
    }
  ];
};

/**
 * Compute total print hours across plates when per-plate hours exist, otherwise fall back to `job.hours`.
 */
export const getTotalJobHours = (job) => {
  if (Array.isArray(job?.plates) && job.plates.some(p => p.hours !== undefined)) {
    return job.plates.reduce((sum, plate) => sum + (parseFloat(plate.hours) || 0), 0);
  }
  return parseFloat(job?.hours) || 0;
};
