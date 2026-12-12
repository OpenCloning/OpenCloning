// Analytics events of the guided tours, sent to Umami (https://umami.is) when it is on the page: the app
// loads its script only when VITE_UMAMI_WEBSITE_ID is set (see apps/opencloning/vite.config.js).
//
// Events are sent with the script's `window.umami.track`, not with `data-umami-event` attributes: those
// only count clicks, and many steps move on when the user submits a form or a request returns.

/**
 * The steps of a tour, each with the name of the event that is sent when it is shown, in `data.event`:
 * `tour-<tourName>-step-<n>` (from 1), and `tour-<tourName>-last-step` for the last one. runTour calls it.
 *
 * @param {string} tourName - the id of the tour (see tours/index.js)
 * @param {Object[]} steps - the steps of the tour, which are not changed
 * @returns {Object[]} new steps
 */
export function addTourEvents(tourName, steps) {
  return steps.map((step, index) => {
    const stepName = index === steps.length - 1 ? 'last-step' : `step-${index + 1}`;
    return { ...step, data: { ...step.data, event: `tour-${tourName}-${stepName}` } };
  });
}

/** Sends an event to Umami, if it is on the page. Analytics never break the app. */
export function trackTourEvent(event, data) {
  try {
    window.umami?.track(event, data);
  } catch (e) {
    console.error(e);
  }
}
