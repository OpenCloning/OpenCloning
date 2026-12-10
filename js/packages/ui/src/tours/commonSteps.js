import { findVisible } from './runTour';

// Helpers and steps shared by several tours

// The value of an MUI select, from the hidden input that it renders
export const selectValue = (formControl) => formControl.querySelector('input').value;

// The source select of a source that starts a lane (it does not take a sequence as input) and has no type
// yet: the "Import a sequence" box. Returns its source node (li#source-N).
function findEmptyStartingSource() {
  return Array.from(document.querySelectorAll('[data-tour="source-type-select"]'))
    .filter((select) => !select.closest('.sequence-node') && selectValue(select) === '')
    .map((select) => select.closest('.source-node'))[0] ?? null;
}

// Selector of the box of a sequence in the cloning history (its icons are inside, not its source above it)
export const sequenceBox = (id) => `#sequence-${id} > :first-child`;

// For the `beforeNext` of the first step: shows the Cloning tab, with an "Import a sequence" box (it adds
// one if there is none)
export function openCloningTab() {
  document.querySelector('#tab-0').click();
  if (!findEmptyStartingSource()) {
    document.querySelector('[data-tour="add-source"]').click();
  }
}

/**
 * The "Import a sequence" box that a tour uses: the first empty one, when the tour first looks for it.
 * @returns {{ id: () => string|null, typeSelect: () => Element|null }} the id of its source (also the id
 *   of the sequence it imports, see #sequence-N), null until found, and its source type select
 */
export function startingSource() {
  let id = null;
  return {
    id: () => id,
    typeSelect: () => {
      if (id === null) {
        const sourceNode = findEmptyStartingSource();
        if (!sourceNode || !findVisible(`#${sourceNode.id}`)) {
          return null;
        }
        id = sourceNode.id.replace('source-', '');
      }
      return findVisible(`#source-${id} [data-tour="source-type-select"]`);
    },
  };
}

/**
 * The user saves a sequence with its history to a json file (the download icon, then the dialog), and the
 * tour says how to load it back.
 * @param {Object} options
 * @param {() => string} options.sequenceId - the id of the sequence (see #sequence-N)
 * @param {string} options.saveDescription - the description of the download icon step
 * @param {string} options.contents - what the file has, e.g. "the plasmid, the primers and the PCR"
 */
export function saveAsJsonSteps({ sequenceId, saveDescription, contents }) {
  // Dialogs are forms (see FormDialog)
  const downloadDialog = () => findVisible('[data-tour="sequence-file-format"]')?.closest('form') ?? null;
  return [
    {
      element: () => findVisible(`${sequenceBox(sequenceId())} [data-tour="download-sequence"]`),
      advanceOn: 'click',
      popover: {
        title: 'Save your work',
        description: saveDescription,
        showButtons: ['close'],
      },
    },
    {
      element: downloadDialog,
      // From the form, not with findVisible: when this runs, the dialog may be unmounted already (it closes
      // on submit), but the form keeps the state of its inputs
      advanceOn: { event: 'submit', when: (form) => Boolean(form.querySelector('input[value=".json"]')?.checked) },
      popover: {
        title: 'File formats',
        description: `<ul>
            <li><b>genbank</b> and <b>fasta</b>: the sequence, to use in other programs.</li>
            <li><b>svg</b>: an image of the cloning history.</li>
            <li><b>json</b>: the sequence and its history, to continue working on it in OpenCloning.</li>
          </ul>
          Choose <b>json</b> and click <b>Save file</b>.`,
        showButtons: ['close'],
        side: 'right',
        align: 'start',
      },
      // The user closed the dialog without saving the json file
      data: { backWhen: () => !downloadDialog() },
    },
    {
      popover: {
        title: 'Load it back',
        description: `The file has everything you did: ${contents}.
          To try it, reload the page, which starts an empty cloning strategy, and drag and drop the file onto the <b>Cloning</b> tab: you will see your cloning strategy again, ready to continue.
          You can also open it from <b>File</b> &gt; <b>Load cloning history from file</b>.`,
        doneBtnText: 'Finish',
      },
    },
  ];
}
