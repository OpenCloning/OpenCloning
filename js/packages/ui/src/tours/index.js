// The guided tours that users can start (from ToursSideTab). Each tour's module is loaded when the tour
// starts, so the tours and driver.js are not in the main bundle.
//
// `id` names the tour's analytics events (see tourEvents.js): changing it starts new series in Umami.

export const tours = [
  {
    id: 'first-steps',
    title: 'Getting started',
    subtitle: 'Import a plasmid, add primers, amplify a gene by PCR and save the result',
    loadSteps: async () => (await import('./firstStepsTour')).firstStepsTourSteps,
  },
  {
    id: 'homologous-recombination',
    title: 'Gene deletion by homologous recombination',
    subtitle: 'Design primers with homology arms to replace a yeast gene with a resistance cassette',
    loadSteps: async () => (await import('./homologousRecombinationTour')).homologousRecombinationTourSteps,
  },
];

/**
 * Starts a tour of `tours`, and stops the one that is running, if any.
 * @param {Object} tour - an item of `tours`
 * @param {() => void} [beforeStart] - runs once the tour is loaded, before it starts (e.g. clear the cloning
 *   strategy: if loading fails, nothing is cleared)
 */
export async function startTour(tour, beforeStart = () => {}) {
  const [{ runTour }, getSteps] = await Promise.all([import('./runTour'), tour.loadSteps()]);
  beforeStart();
  return runTour(tour.id, getSteps());
}
