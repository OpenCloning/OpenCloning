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

/**
 * Three steps that import a plasmid from Euroscarf into `source` (from startingSource): choose the
 * Repository source type, choose Euroscarf in the repository menu, and submit the ID (the tour types it).
 * Each popover ({ title, description }) is tour-specific; the layout and the advance/back logic are shared.
 * @param {Object} options
 * @param {{ id: () => string|null, typeSelect: () => Element|null }} options.source - from startingSource()
 * @param {string} options.euroscarfId - the Euroscarf ID to type (e.g. "P30437")
 * @param {Object} options.typeSelectPopover - popover for the "choose Repository" step
 * @param {Object} options.repositoryPopover - popover for the "choose Euroscarf" step
 * @param {Object} options.formPopover - popover for the "type the ID and submit" step
 */
export function euroscarfImportSteps({ source, euroscarfId, typeSelectPopover, repositoryPopover, formPopover }) {
  const repositorySelect = () => findVisible(`#source-${source.id()} [data-tour="repository-select"]`);
  const euroscarfChosen = () => {
    const select = repositorySelect();
    return Boolean(select) && selectValue(select) === 'EuroscarfSource';
  };
  return [
    {
      element: source.typeSelect,
      // Not below the select, where its options open
      popover: { showButtons: ['close'], side: 'right', align: 'start', ...typeSelectPopover },
      data: { advanceWhen: () => Boolean(repositorySelect()) },
    },
    {
      element: repositorySelect,
      popover: { showButtons: ['close'], side: 'right', align: 'start', ...repositoryPopover },
      data: { advanceWhen: euroscarfChosen },
    },
    {
      element: () => findVisible(`#source-${source.id()} form`),
      popover: { showButtons: ['close'], ...formPopover },
      data: {
        autoType: (form) => [[form.querySelector(`#repository-id-${source.id()}`), euroscarfId]],
        advanceWhen: () => Boolean(document.getElementById(`sequence-${source.id()}`)),
        // The user chose another repository
        backWhen: () => !euroscarfChosen(),
      },
    },
  ];
}

// For the `beforeNext` of the first step: shows the Cloning tab, with an "Import a sequence" box (it adds
// one if there is none)
export function openCloningTab() {
  document.querySelector('#tab-0').click();
  if (!findEmptyStartingSource()) {
    document.querySelector('[data-tour="add-source"]').click();
  }
}

/**
 * Two steps that rename a sequence: the user clicks the pencil, the tour types the name in the dialog, and
 * the user clicks Rename. If the user closes the dialog without renaming, the tour goes back to the pencil.
 * @param {Object} options
 * @param {() => string|null} options.sequenceId - the id of the sequence (see #sequence-N)
 * @param {string} options.name - the new name, typed by the tour
 * @param {Object} options.buttonPopover - popover of the pencil step ({ title, description })
 * @param {Object} options.dialogPopover - popover of the dialog step ({ title, description })
 */
export function renameSequenceSteps({ sequenceId, name, buttonPopover, dialogPopover }) {
  // Dialogs are forms (see FormDialog)
  const renameDialog = () => findVisible('#sequence_rename')?.closest('form') ?? null;
  const renamed = () => Boolean(findVisible(sequenceBox(sequenceId()))?.textContent.includes(name));
  return [
    {
      element: () => findVisible(`${sequenceBox(sequenceId())} [data-tour="rename-sequence"]`),
      advanceOn: 'click',
      popover: { showButtons: ['close'], ...buttonPopover },
    },
    {
      element: renameDialog,
      popover: { showButtons: ['close'], side: 'right', align: 'start', ...dialogPopover },
      data: {
        autoType: (form) => [[form.querySelector('#sequence_rename'), name]],
        // The dialog closes once the backend has renamed the sequence
        advanceWhen: renamed,
        // The user closed the dialog without renaming
        backWhen: () => !renameDialog() && !renamed(),
      },
    },
  ];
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
