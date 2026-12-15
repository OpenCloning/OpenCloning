---
name: guided-tours
description: How the guided tours (driver.js, js/packages/ui/src/tours) work, how to write their steps, and how to test them with Cypress, with the pitfalls found so far. Use when adding or changing a tour or a tour step, adding data-tour attributes, or writing or debugging a tour spec (cypress/e2e/group-4/tour_*.cy.js).
---

# Guided tours

Tours are built on driver.js: `runTour.js` wraps it, and `commonSteps.js` has the helpers and steps that
several tours use (the "Import a sequence" box, saving a sequence to json): put shared steps there, don't
copy them. Each tour module exports a function that returns its steps (`firstStepsTourSteps` in
`firstStepsTour.js`), and `tours/index.js` lists the tours (`id`, `title`, `subtitle`, `loadSteps`):
add a new tour there. `startTour(tour)` loads the tour and driver.js on demand and calls
`runTour(tour.id, steps)`.

**Tours start from an empty cloning strategy.** `ToursSideTab` clears it (`cloningActions.reset`, after the
tour is loaded) and asks first if there are sequences or primers (`.tours-clear-dialog`). So steps can
assume a single "Import a sequence" box (source 1), free primer names, and no other sources whose buttons
(Perform PCR, Recombine...) a global `visibleButton` lookup could find. Don't add code for leftovers.

Users start tours from `ToursSideTab` (`components/navigation/`): a tab on the left edge of the page
(`.tours-side-tab`), rendered by `MainAppBar`, that opens a `SelectFromListDialog` of the tours. On a first
visit a hint (`.tours-hint`) points at it, until the user opens the tours or clicks "Don't show again"
(`opencloning-tours-hint-dismissed` in localStorage). `cypress/support/e2e.js` dismisses it before every
page load, unless the test sets `{ expose: { showToursHint: true } }`.

**Build variable.** The tours are in the app only when `VITE_ENABLE_GUIDED_TOURS` is `'true'` at build time
(on in the dev server, and so in the e2e tests, through `apps/opencloning/.env.development`; off in `yarn build`
unless set). `MainAppBar` loads `ToursSideTab` with `React.lazy` behind that check, and it is the only import of
`ToursSideTab` and `tours/`: without the variable the bundler drops the `import()`, and with it the tours and
driver.js. Don't import them from anywhere else, or they end up in every build. To check, run `yarn build` and grep
`apps/opencloning/build/assets` for `tours-side-tab` or `driver-popover`: nothing should match (then restore
`apps/opencloning/public/config.json`, which a production build overwrites with `config.prod.json`).

**Analytics.** `runTour` gives every step an Umami event (`addTourEvents` in `tourEvents.js`):
`tour-<id>-step-<n>`, and `tour-<id>-last-step`, sent with `window.umami?.track` when the step is first
shown (once per run). Not `data-umami-event` attributes: they only count clicks, and most steps move on
without a click on Next. Changing a tour's `id` starts new event series; adding or removing a step shifts
the numbers of the steps after it. In Cypress, stub it with `cy.visit('/', { onBeforeLoad: stubUmami })`.

Tours only look at the DOM, click on it and type in it,
like a user: they never read or change the Redux store. Elements they point to have a `data-tour`
attribute.

**Keep this skill up to date.** When you discover something new about tours or about testing them
(a pitfall, a fix, a debugging trick), add it here in the same change, so that the next session does
not have to find it out again. Remove what stops being true.

## Step options (see the top of `runTour.js`)

driver.js steps, plus in `data`:
- `advanceWhen()`: next step when it returns true. Checked when the step starts (the user may have
  done it already) and then on every DOM change.
- `backWhen()`: previous step when it returns true (e.g. the user closed the form).
- `beforeNext()`: runs when moving on (e.g. switch tab).
- `autoType(element)`: `[input, text]` pairs typed into the inputs when the step starts. Use it for
  anything the user would have to copy (IDs, primer sequences, names).

driver.js `advanceOn` works too: `'click'` for buttons and icons, `{ event: 'submit', when }` for forms.

## Writing steps: pitfalls

- **A step is over when it moves on, even if driver.js waits for the next element.** `onNextClick`
  (also called by `advanceOn`) stops the step's watcher. Without that, a form step whose next element
  appears only after the form closes ran its `backWhen` ("form gone") and went back.
- **driver.js advances on an `advanceOn` event in a `setTimeout`, but `backWhen` runs on the next frame.**
  In Chrome the frame often comes first: a dialog that closes on submit made the step go back ("dialog
  gone") instead of on. `runTour` pauses `backWhen` from the event until the pending timeouts have run.
  Cypress's Electron runs the timeout first, so it didn't show the bug: see "Timing" below. The main tour
  test checks it, before "Save file".
- **A step's behaviour starts in `onHighlightStarted`, not `onHighlighted`.** driver.js calls
  `onHighlighted` at the end of the highlight's animation (400 ms), and not at all if the step ends before.
  A user (or Cypress) who submitted the download dialog during the animation closed it before the step
  listened to the submit, and its `backWhen` went back. Only the ResizeObserver (which calls
  `tour.refresh()`) waits for `onHighlighted`: refreshing during the animation restarts it, and the overlay
  kept covering the element Cypress clicked. The analytics event is sent at the start too, so steps left
  quickly are counted.
- A stopped DOM watcher must ignore `schedule()`: a re-check that was already queued when the step ended
  sent the tour back from the next step (and left driver.js with a disabled Next button).
- **Don't detect a saved primer by counting table rows.** With primers in the table already,
  `PrimerList` shows the old rows until `primer_details` returns. Use `advanceOn: { event: 'submit',
  when: valid }` and `backWhen: form gone`.
- **Dialogs rendered as `{open && <Dialog/>}` unmount on submit before `when` runs.** Read their
  state from the element that driver.js passes to `when` (the detached form keeps its inputs), not
  with `findVisible`.
- Dialogs are `FormDialog`: the paper is the `<form>`, so highlight `input.closest('form')` and advance
  on `submit`. FormDialog stops propagation of the submit, but driver.js still advances (it listens in
  the capture phase).
- `autoType` uses the native value setter and an `InputEvent`, which is what makes React see the change.
  Find the inputs inside the highlighted element passed to `autoType`, not with a new `findVisible`.
- **Highlight small things.** The popover can't fit next to the circular map: highlight a feature
  (`.main-editor-tab-pannel .veCircularViewFeature[data-title*="yEGFP"]`).
- Elements that grow after they are highlighted (the PCR form) end up below the fold: `runTour` scrolls
  the highlighted element into view (`nearest`) whenever it changes size.
- **The cloning tree is upside down:** a sequence's source box is *above* it, and steps that use a
  sequence go *below* it. Selectors: sequence box `#sequence-N > :first-child` (its icons are inside),
  source box `#source-N .select-source`, the new source that takes sequence N as input: `childSource`
  (`#sequence-N`'s `parentElement.closest('.source-node')`). A sequence has the id of its source.
- **Point at the tab when the tour changes tab** (`#tab-N`), and let the user click it (`advanceWhen`
  on `aria-selected`), so the switch doesn't look like magic. Inactive tab panels are hidden, not
  unmounted: always use `findVisible`.
- Sequence editor views: `.main-editor-tab-pannel .veTabActive.veTabCircularMap` (`SequenceMap`,
  `LinearMap`). The editor does not switch to the circular map for plasmids by itself.
- **Popover `title` and `description` are rendered with `innerHTML`.** Write a text with a `${...}` as
  an `html` tagged template (`runTour.js`), which escapes the interpolated values: a sequence or primer
  name comes from a file the user loaded, so an unescaped one is an XSS hole. Plain backticks are only
  for texts with no interpolation.
- **Shared helpers live in `commonSteps.js`** (tabs, editor views, `visibleButton`, `startingSource`,
  `childSource`) and `runTour.js` (`isVisible`, `findVisible`, `findAllVisible`, `html`), and for the
  specs in `cypress/e2e/common_functions.js` (`startTour`, `checkTourStep`, `clickTourNext`,
  `clickIconWithTooltip`). Don't copy them into a tour or a spec.
- MUI selects: read the value from the hidden `input` in the FormControl (`selectValue`). Their menus
  are outside the highlighted element: `allowedElements` lets the user click them.

- **Selecting a region in the sequence editor: use the Circular Map and click a feature.** Features there
  are `.veCircularViewFeature[data-title*="..."]` (the title looks like `Feature (CDS) - ase1 - Start: ...`,
  so match `(CDS) - ase1`, not `CDS - ase1`), and all of them are in the DOM, also for linear sequences. The
  Sequence Map virtualises rows (a feature outside the visible rows is not in the DOM) and its features
  have no `data-title`. Clicking a feature enables the primer designer's "Choose region" (`.primer-design
  #tab-panel-N`); the `element` of a step can be a function that finds it.
- **Popovers must not sit below autocompletes and selects**, where their options open (they cover the
  options): use `side: 'right', align: 'start'`.
- **Primer design creates template sequences.** Until the user runs the step, its product is already in the
  tree as a `TemplateSequence` (no icons), so "a source box with this text exists" is true too early. Detect that
  a sequence is real by its icons (e.g. `[data-tour="rename-sequence"]` in its box).
- Linear sequences (a locus) go in the editor's **Linear Map** (features are `g.veRowViewFeature` with a `<title>`
  child, no `data-title`); the Circular Map is for plasmids. Switching view keeps the selection.
- `homologousRecombinationTour.js` needs the pLannotate service (`PLANNOTATE_URL` for the backend, e.g.
  the `manulera/plannotate-api-v2` image; Docker needs `dockerd` started in the cloud container) and NCBI.
- pFA6a-natMX6 (Euroscarf P30437) has no single cassette feature; pLannotate annotates it as one `natMX6`
  gene (113..1235).

## Testing with Cypress

Run `just cypress-e2e --spec cypress/e2e/group-4/tour_first_steps.cy.js`. It needs the cloning
backend, and network access for the Euroscarf import. Check that the running vite serves your edits
(`curl -s localhost:3000/@fs/workspace/js/packages/ui/src/tours/<file> | grep <new code>`).

`tour_homologous_recombination.cy.js` also needs pLannotate (not mocked: its answer may change):
`docker run -d -p 8010:8000 manulera/plannotate-api-v2`, and start the backend with
`PLANNOTATE_URL=http://127.0.0.1:8010`. In CI, the e2e job starts it only for group 4 (`plannotate: true`
in the matrix of `.github/workflows/ci.yml`): put specs that need it in group 4.

`checkStep(title)` also checks that the popover doesn't cover the highlighted element. Keep it: it
catches real layout problems.

Pitfalls in specs:
- **Default viewport (1000x660) is too small** for a popover next to a dialog: run long tours at laptop
  size (`{ viewportWidth: 1366, viewportHeight: 768 }`).
- **`scrollBehavior: 'nearest'` on tour tests.** By default Cypress scrolls the target to the top and
  checks right away what is on top of it: the driver.js overlay hasn't moved yet (it updates on the next
  frame), Cypress tries to scroll past it (it is fixed and full-screen) and fails with "the center of
  this element is hidden from view" (= nothing found at that point after scrolling).
- Don't use `clickMultiSelectOption` in a tour: its `body.click(0, 0)` scrolls the panel. Click the
  option in `[role="listbox"]` (single selects close by themselves).
- MUI tooltips stay open after a Cypress click (the pointer never leaves) and cover dialogs:
  `.trigger('mouseout', { force: true })`. Not `mouseleave`: React's `onMouseLeave` listens to `mouseout`.
  Start it from a new `cy.get(...)`: lint (`cypress/unsafe-to-chain-command`) rejects `.click().trigger()`
  (see `clickIconWithTooltip` in the spec).
- An alias of a query (`invoke('val').as('x')`) is re-run when read, maybe after the element is gone.
  Assert known values instead.
- Steps with `showButtons: ['close']` have a hidden Next button: assert `not.be.visible`.
- **Timing: Electron is not Chrome.** Something that works in Cypress can fail in the user's browser
  because timeouts and frames come in another order. To reproduce "frame before timeout", stub the
  page's `setTimeout` to add 100 ms before the action (see the save step of `tour_first_steps.cy.js`). Check
  that the test fails without the fix. Cypress's Electron is not Chrome: ask the user to try it in their
  browser too.

Debugging tricks that worked:
- To see which steps the tour went through, push to `window.__tourLog` in `onHighlighted`,
  `onNextClick` and before `movePrevious` in `runTour.js`, and in a throwaway spec
  `throw new Error(JSON.stringify(win.__tourLog))` after the action. Revert both afterwards.
- To see what covers an element, run `document.elementFromPoint` at its centre from `cy.window()`.
- Look at the failure screenshots in `js/cypress/screenshots/<spec>/`.
