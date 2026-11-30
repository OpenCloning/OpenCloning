import { findVisible, runTour } from './runTour';

// Tour: type a sequence, add a primer, and see where the primer settings are.
// Tabs are switched by clicking on them (#tab-N, see CustomTab); the user does everything else.

const primerRowsSelector = '[data-tour="primer-table"] tbody tr';

// The source select of a source that starts a lane (it does not take a sequence as input) and has no type
// yet: the "Import a sequence" box. Returns its source node (li#source-N).
function findEmptyStartingSource() {
  return Array.from(document.querySelectorAll('[data-tour="source-type-select"]'))
    .filter((select) => !select.closest('.sequence-node') && select.querySelector('input').value === '')
    .map((select) => select.closest('.source-node'))[0] ?? null;
}

export function startFirstStepsTour() {
  // The id of the source where the user types the sequence
  let sourceId = null;
  // Number of primers before the user adds one
  let primerCount = 0;

  const sourceTypeSelect = () => {
    if (sourceId === null) {
      const sourceNode = findEmptyStartingSource();
      if (!sourceNode || !findVisible(`#${sourceNode.id}`)) {
        return null;
      }
      sourceId = sourceNode.id.replace('source-', '');
    }
    return findVisible(`#source-${sourceId} [data-tour="source-type-select"]`);
  };
  const primerAdded = () => document.querySelectorAll(primerRowsSelector).length > primerCount;

  return runTour([
    {
      popover: {
        title: 'Getting started',
        description: 'This short tour shows you how to type in a sequence, how to add a primer, and where to find the primer settings.',
        nextBtnText: 'Start',
      },
      data: {
        beforeNext: () => {
          document.querySelector('#tab-0').click();
          // Add an "Import a sequence" box if there is none
          if (!findEmptyStartingSource()) {
            document.querySelector('[data-tour="add-source"]').click();
          }
        },
      },
    },
    {
      element: sourceTypeSelect,
      popover: {
        title: 'Import a sequence',
        description: 'Every cloning strategy starts with one or more sequences. Open this menu and choose <b>Enter manually</b>.',
        showButtons: ['close'],
        // Not below the select, where its options open
        side: 'right',
        align: 'start',
      },
      data: { advanceWhen: () => Boolean(findVisible(`#source-${sourceId} #sequence`)) },
    },
    {
      element: () => findVisible(`#source-${sourceId} form`),
      popover: {
        title: 'Type in your sequence',
        description: 'Type or paste a DNA sequence, for example <b>ATGCAAGGTTCACCGTAA</b>. Tick <b>Circular DNA</b> for a plasmid, then click <b>Submit</b>.',
        showButtons: ['close'],
      },
      data: { advanceWhen: () => Boolean(document.getElementById(`sequence-${sourceId}`)) },
    },
    {
      element: () => findVisible(`#sequence-${sourceId} > :first-child`),
      popover: {
        title: 'Your sequence',
        description: `Your sequence is now in the cloning history. Next, let's add a primer that you could use to amplify it by PCR.`,
      },
      data: {
        beforeNext: () => {
          primerCount = document.querySelectorAll(primerRowsSelector).length;
          document.querySelector('#tab-1').click();
        },
      },
    },
    {
      element: () => findVisible('[data-tour="add-primer"]'),
      advanceOn: 'click',
      popover: {
        title: 'Primers',
        description: 'Primers have their own tab. Click <b>Add Primer</b>.',
        showButtons: ['close'],
      },
    },
    {
      element: () => findVisible('[data-tour="primer-form"]'),
      popover: {
        title: 'Add a primer',
        description: `Give the primer a name, type its sequence (5' to 3'), for example <b>ATGCAAGGTTCACC</b>, and click the green tick to save it.`,
        showButtons: ['close'],
      },
      data: {
        advanceWhen: primerAdded,
        // The user closed the form without saving
        backWhen: () => !findVisible('[data-tour="primer-form"]') && !primerAdded(),
      },
    },
    {
      element: () => findVisible(`${primerRowsSelector}:last-child`),
      popover: {
        title: 'Your primer',
        description: 'OpenCloning calculates the length, melting temperature (Tm) and GC content of your primers.',
      },
      data: { beforeNext: () => document.querySelector('#tab-5').click() },
    },
    {
      element: () => findVisible('[data-tour="primer-settings"]'),
      popover: {
        title: 'Primer settings',
        description: 'The melting temperatures depend on these settings: the primer concentration and the salt concentrations. They are used in the primer table, in the PCR details and when designing primers.',
      },
    },
    {
      element: () => findVisible('[data-tour="edit-primer-settings"]'),
      // Only pointing at it: the tour does not change the settings
      disableActiveInteraction: true,
      popover: {
        title: 'Changing the settings',
        description: `To use the conditions of your PCR, click <b>Edit</b>, change the values and click <b>Save</b>. We'll leave them as they are for now.`,
        doneBtnText: 'Finish',
      },
    },
  ]);
}
