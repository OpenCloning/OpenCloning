import { driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import { addTourEvents, trackTourEvent } from './tourEvents';

// Guided tours, built on driver.js (https://driverjs.com).
//
// Tours only look at the DOM, click on it and type in it, like a user would: they don't read or change
// the Redux store, so components need no extra state for them. Elements that tours point to have a `data-tour`
// attribute, so that restyling a component does not break its tours.
//
// Steps are driver.js steps (https://driverjs.com/docs/configuration#drive-step-configuration), with
// some extra options in `data`:
// - advanceWhen(): go to the next step as soon as it returns true, for steps where the user does
//   something that has no single event to listen to (e.g. submit a form and wait for the response).
// - backWhen(): go back to the previous step as soon as it returns true (e.g. the user closed the form).
// - beforeNext(): runs when the user clicks "Next", before moving on (e.g. switch to another tab).
// - autoType(element): returns [input, text] pairs, given the highlighted element. When the step starts,
//   the tour types each text into its input, one after the other, so that the user does not have to type
//   long sequences.
//
// runTour also sets `data.event` in each step: the analytics event sent when the step first starts
// (see tourEvents.js).

// Milliseconds between two typed characters
const TYPING_DELAY = 30;

// Only one tour runs at a time
let activeTour = null;

/** Whether the user can see `element` (false for null) */
export function isVisible(element) {
  // Inactive tab panels are hidden, not unmounted (see TabPanel), so their elements exist but are not visible
  return Boolean(element) && element.getClientRects().length > 0 && window.getComputedStyle(element).visibility !== 'hidden';
}

/** The elements matching `selector` that the user can see, in document order */
export function findAllVisible(selector) {
  return Array.from(document.querySelectorAll(selector)).filter(isVisible);
}

/** The first element matching `selector` that the user can see, or null */
export function findVisible(selector) {
  return Array.from(document.querySelectorAll(selector)).find(isVisible) ?? null;
}

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** `text` with the characters that have a meaning in HTML escaped */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

/**
 * Template tag for the `title` and `description` of popovers, which driver.js renders with innerHTML:
 * the markup written in the template is kept, the interpolated values are escaped, so that a value read
 * from the page (e.g. a sequence name, which comes from a file) can't inject HTML. Use it for every
 * popover text that has a `${...}`, even if the value is a constant today.
 */
export function html(strings, ...values) {
  return strings.reduce((result, string, i) => result + escapeHtml(values[i - 1]) + string);
}

// Calls `onChange` on the next frame, and then (at most once per frame) whenever the DOM changes, or when
// `schedule` is called, until `stop` is called
function watchDom(onChange) {
  let frame;
  let stopped = false;
  const schedule = () => {
    if (stopped) {
      return;
    }
    frame ??= window.requestAnimationFrame(() => {
      frame = undefined;
      onChange();
    });
  };
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, { childList: true, subtree: true, attributes: true });
  // The condition may hold already (e.g. the user did what the step asks before it started)
  schedule();
  return {
    schedule,
    stop: () => {
      stopped = true;
      observer.disconnect();
      if (frame !== undefined) {
        window.cancelAnimationFrame(frame);
      }
    },
  };
}

// The event types of a driver.js `advanceOn` option ('click', ['click', ...] or { event, when })
function advanceOnEvents(advanceOn) {
  if (!advanceOn) {
    return [];
  }
  return [typeof advanceOn === 'object' && !Array.isArray(advanceOn) ? advanceOn.event : advanceOn].flat();
}

// Runs `callback` after the timeouts that are already scheduled, and after those that they schedule
function afterPendingTimeouts(callback) {
  window.setTimeout(() => { window.setTimeout(callback); });
}

// Replaces the value of `input` with `text`, typed one character at a time, until `signal` aborts.
// React ignores values set with `input.value = ...`: setting it with the setter of the prototype and
// dispatching an input event runs the onChange of the component, as when the user types.
async function typeInto(input, text, signal) {
  const { set: setValue } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value') ?? {};
  if (!setValue) {
    // autoType was given something that is not an input (e.g. the form changed, and the selector of the
    // step now matches a wrapper): the step can still be done by hand, so warn instead of breaking the tour
    console.error('Tour: cannot type into', input);
    return;
  }
  input.focus();
  for (let length = 0; length <= text.length; length += 1) {
    if (signal.aborted || !input.isConnected) {
      return;
    }
    setValue.call(input, text.slice(0, length));
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text[length - 1] ?? null }));
    await new Promise((resolve) => { window.setTimeout(resolve, TYPING_DELAY); });
  }
}

/**
 * Starts a guided tour, and stops the one that is running, if any.
 *
 * @param {string} name - the id of the tour (see tours/index.js), which names its analytics events
 * @param {Object[]} steps - driver.js steps, with the extra options described at the top of this file
 * @param {Object} [config] - driver.js options, which override the defaults below
 * @returns {Object} the driver.js instance
 */
export function runTour(name, steps, config = {}) {
  activeTour?.destroy();
  // Each step is counted once, even if the user goes back to it (see backWhen)
  const sentEvents = new Set();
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
    steps: addTourEvents(name, steps),
    // When the step starts, not in onHighlighted: driver.js calls that at the end of the highlight's
    // animation (400 ms), and not at all if the step ends before. Meanwhile the user may already act, e.g.
    // submit a dialog, which closed it before the step listened to the submit: backWhen went back.
    onHighlightStarted: (element, step) => {
      stopWatching();
      const { advanceWhen, backWhen, autoType, event } = step.data ?? {};
      if (event && !sentEvents.has(event)) {
        sentEvents.add(event);
        trackTourEvent(event, { tour: name, step: tour.getActiveIndex() + 1 });
      }
      // driver.js advances on an advanceOn event in a timeout, after checking its `when`. Meanwhile, the event
      // may have changed the page, e.g. the dialog closes on submit, and backWhen ("the dialog is gone")
      // would go back first: don't check backWhen until driver.js has advanced, or decided not to.
      let advancing = false;
      const listening = new AbortController();
      const domWatcher = (advanceWhen || backWhen) ? watchDom(() => {
        if (advanceWhen?.()) {
          stopWatching();
          tour.moveNext();
        } else if (!advancing && backWhen?.()) {
          stopWatching();
          tour.movePrevious();
        }
      }) : null;
      if (element && backWhen) {
        advanceOnEvents(step.advanceOn).forEach((type) => {
          window.addEventListener(type, (event) => {
            if (element.contains(event.target)) {
              advancing = true;
              afterPendingTimeouts(() => {
                advancing = false;
                domWatcher.schedule();
              });
            }
          }, { capture: true, signal: listening.signal });
        });
      }
      const typing = new AbortController();
      if (autoType && element) {
        // Nothing awaits this: without the catch, a throw here would be an unhandled rejection, and the
        // user would be left on a step whose text says that the tour typed something
        (async () => {
          for (const [input, text] of autoType(element)) {
            if (input) {
              await typeInto(input, text, typing.signal);
            }
          }
        })().catch((e) => { console.error('Tour: could not type the text of this step', e); });
      }
      watcher = {
        step,
        // Set in onHighlighted
        resizeObserver: null,
        stop: () => {
          watcher.resizeObserver?.disconnect();
          domWatcher?.stop();
          listening.abort();
          typing.abort();
        },
      };
    },
    // At the end of the animation: refreshing the highlight during the animation restarts it
    onHighlighted: (element, step) => {
      if (!element || watcher?.step !== step) {
        return;
      }
      // Follow the highlighted element when it changes size (e.g. a validation message appears), and keep
      // it on screen (e.g. a form that grows below the bottom of the page when the user fills it)
      watcher.resizeObserver = new ResizeObserver(() => {
        element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        tour.refresh();
      });
      watcher.resizeObserver.observe(element);
    },
    onDeselected: (element, step) => stopWatching(step),
    // Called by the "Next" button and by advanceOn
    onNextClick: (element, step) => {
      // The step is over, even if driver.js waits for the element of the next one: e.g. after saving the
      // primer form, the form disappears, which must not trigger its backWhen
      stopWatching(step);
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
