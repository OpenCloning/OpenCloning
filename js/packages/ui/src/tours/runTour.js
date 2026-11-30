import { driver } from 'driver.js';
import 'driver.js/dist/driver.css';

// Guided tours, built on driver.js (https://driverjs.com).
//
// Tours only look at the DOM and click on it, like a user would: they don't read or change the Redux
// store, so components need no extra state for them. Elements that tours point to have a `data-tour`
// attribute, so that restyling a component does not break its tours.
//
// Steps are driver.js steps (https://driverjs.com/docs/configuration#drive-step-configuration), with
// some extra options in `data`:
// - advanceWhen(): go to the next step as soon as it returns true, for steps where the user does
//   something that has no single event to listen to (e.g. submit a form and wait for the response).
// - backWhen(): go back to the previous step as soon as it returns true (e.g. the user closed the form).
// - beforeNext(): runs when the user clicks "Next", before moving on (e.g. switch to another tab).

// Only one tour runs at a time
let activeTour = null;

function isVisible(element) {
  // Inactive tab panels are hidden, not unmounted (see TabPanel), so their elements exist but are not visible
  return element.getClientRects().length > 0 && window.getComputedStyle(element).visibility !== 'hidden';
}

/** The first element matching `selector` that the user can see, or null */
export function findVisible(selector, root = document) {
  return Array.from(root.querySelectorAll(selector)).find(isVisible) ?? null;
}

// Calls `onChange` (at most once per frame) whenever the DOM changes, until the returned function is called
function watchDom(onChange) {
  let frame;
  const observer = new MutationObserver(() => {
    frame ??= window.requestAnimationFrame(() => {
      frame = undefined;
      onChange();
    });
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true });
  return () => {
    observer.disconnect();
    if (frame !== undefined) {
      window.cancelAnimationFrame(frame);
    }
  };
}

/**
 * Starts a guided tour, and stops the one that is running, if any.
 *
 * @param {Object[]} steps - driver.js steps, with the extra options described at the top of this file
 * @param {Object} [config] - driver.js options, which override the defaults below
 * @returns {Object} the driver.js instance
 */
export function runTour(steps, config = {}) {
  activeTour?.destroy();
  // The DOM watcher of the step on screen
  let watcher = null;
  const stopWatching = (step) => {
    if (watcher && (step === undefined || watcher.step === step)) {
      watcher.stop();
      watcher = null;
    }
  };

  const tour = driver({
    showProgress: true,
    // Going back to a step where the user did something (e.g. submitted a form) can't undo it, so no "Previous"
    showButtons: ['next', 'close'],
    // Clicking outside the highlighted element by mistake should not end the tour
    overlayClickBehavior: 'none',
    // Wait for elements that appear after a request, or after switching tabs
    waitForElement: 30000,
    // MUI renders the options of selects and autocompletes, and menus, at the end of <body>:
    // the user must be able to click them
    allowedElements: '.MuiPopover-root, .MuiPopper-root',
    ...config,
    steps,
    onHighlighted: (element, step) => {
      stopWatching();
      const { advanceWhen, backWhen } = step.data ?? {};
      // Follow the highlighted element when it changes size (e.g. a validation message appears)
      const resizeObserver = new ResizeObserver(() => tour.refresh());
      if (element) {
        resizeObserver.observe(element);
      }
      const stopWatchingDom = (advanceWhen || backWhen) ? watchDom(() => {
        if (advanceWhen?.()) {
          stopWatching();
          tour.moveNext();
        } else if (backWhen?.()) {
          stopWatching();
          tour.movePrevious();
        }
      }) : () => {};
      watcher = {
        step,
        stop: () => {
          resizeObserver.disconnect();
          stopWatchingDom();
        },
      };
    },
    onDeselected: (element, step) => stopWatching(step),
    onNextClick: (element, step) => {
      step.data?.beforeNext?.();
      tour.moveNext();
    },
    onDestroyed: () => {
      stopWatching();
      if (activeTour === tour) {
        activeTour = null;
      }
    },
  });
  activeTour = tour;
  tour.drive();
  return tour;
}
