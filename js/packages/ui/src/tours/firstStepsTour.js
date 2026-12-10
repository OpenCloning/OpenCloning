import { findVisible, runTour } from './runTour';

// Tour of the Cloning and Primers tabs: import a plasmid from Euroscarf, look at it in the sequence editor,
// add two primers, amplify a gene from the plasmid by PCR, and save the PCR product with its history.
// The tour points at each tab that the user goes through (#tab-N, see CustomTab), so that the switch is
// not a surprise. It types the plasmid ID and the primers (see autoType in runTour); the user does
// everything else.

// pKT128, and primers that amplify its yEGFP CDS
const EUROSCARF_ID = 'P30174';
const FORWARD_PRIMER_SEQUENCE = 'ATGTCTAAAGGTGAAGAATTATTCA';
const REVERSE_PRIMER_SEQUENCE = 'TTATTTGTACAATTCATCCATACCA';
const PCR_PRODUCT_NAME = 'eGFP-PCR';

const primerRowsSelector = '[data-tour="primer-table"] tbody tr';
const primerFormSelector = '[data-tour="primer-form"]';
const fileFormatSelector = '[data-tour="sequence-file-format"]';

// The value of an MUI select, from the hidden input that it renders
const selectValue = (formControl) => formControl.querySelector('input').value;

// The source select of a source that starts a lane (it does not take a sequence as input) and has no type
// yet: the "Import a sequence" box. Returns its source node (li#source-N).
function findEmptyStartingSource() {
  return Array.from(document.querySelectorAll('[data-tour="source-type-select"]'))
    .filter((select) => !select.closest('.sequence-node') && selectValue(select) === '')
    .map((select) => select.closest('.source-node'))[0] ?? null;
}

// `name`, or `name_2`, `name_3`... if a primer has that name already (primer names must be unique)
function uniquePrimerName(name) {
  const names = Array.from(document.querySelectorAll(`${primerRowsSelector} td.name`), (cell) => cell.textContent);
  let unique = name;
  for (let i = 2; names.includes(unique); i += 1) {
    unique = `${name}_${i}`;
  }
  return unique;
}

// Selector of the box of a sequence in the cloning history (its icons are inside, not the source below it)
const sequenceBox = (id) => `#sequence-${id} > :first-child`;

// The button of a tab of the app, and whether it is the selected tab
const tabButton = (index) => findVisible(`#tab-${index}`);
const tabSelected = (index) => tabButton(index)?.getAttribute('aria-selected') === 'true';

// The tab of a view of the main sequence editor (e.g. 'SequenceMap'), if it is the active one
const activeEditorView = (view) => findVisible(`.main-editor-tab-pannel .veTabActive.veTab${view}`);

// Two steps: the user clicks "Add Primer", the tour types the primer in the form, and the user saves it.
// If the user closes the form without saving, the tour goes back to "Add Primer".
function addPrimerSteps({ buttonPopover, formPopover, name, sequence }) {
  return [
    {
      element: () => findVisible('[data-tour="add-primer"]'),
      advanceOn: 'click',
      popover: { ...buttonPopover, showButtons: ['close'] },
    },
    {
      element: () => findVisible(primerFormSelector),
      // The form is submitted, and saves the primer if its values are valid (see PrimerForm). Not
      // advanceWhen with the number of rows in the table: when there are primers already, the table shows
      // the new one only after the backend returns its details.
      advanceOn: { event: 'submit', when: () => !findVisible(`${primerFormSelector} .form-invalid`) },
      popover: { ...formPopover, showButtons: ['close'] },
      data: {
        autoType: (form) => [[form.querySelector('input#name'), name], [form.querySelector('input#sequence'), sequence]],
        // The user closed the form without saving
        backWhen: () => !findVisible(primerFormSelector),
      },
    },
  ];
}

export function startFirstStepsTour() {
  // The id of the source that imports the plasmid (also the id of the plasmid, see #sequence-N)
  let sourceId = null;
  // The id of the PCR source (also the id of the PCR product)
  let pcrSourceId = null;
  const forwardPrimerName = uniquePrimerName('fwd');
  const reversePrimerName = uniquePrimerName('rvs');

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
  const repositorySelect = () => findVisible(`#source-${sourceId} [data-tour="repository-select"]`);
  const euroscarfChosen = () => {
    const select = repositorySelect();
    return Boolean(select) && selectValue(select) === 'EuroscarfSource';
  };

  // The source that the user adds under the plasmid: it takes the plasmid as input, so the plasmid is
  // inside it in the tree
  const pcrSourceTypeSelect = () => {
    if (pcrSourceId === null) {
      const sourceNode = document.getElementById(`sequence-${sourceId}`)?.parentElement.closest('.source-node');
      if (!sourceNode) {
        return null;
      }
      pcrSourceId = sourceNode.id.replace('source-', '');
    }
    return findVisible(`#source-${pcrSourceId} [data-tour="source-type-select"]`);
  };
  const pcrForm = () => findVisible(`#source-${pcrSourceId} .pcr_or_hybridization`);
  // Dialogs are forms (see FormDialog)
  const renameDialog = () => findVisible('#sequence_rename')?.closest('form') ?? null;
  const pcrProductRenamed = () => Boolean(findVisible(sequenceBox(pcrSourceId))?.textContent.includes(PCR_PRODUCT_NAME));
  const downloadDialog = () => findVisible(fileFormatSelector)?.closest('form') ?? null;

  const editorTabs = () => findVisible('.main-editor-tab-pannel .ve-draggable-tabs');

  return runTour([
    {
      popover: {
        title: 'Getting started',
        description: `This tour shows you the main tabs of OpenCloning.
          You will import a plasmid from a repository, look at it in the sequence editor, add two primers, amplify a gene from the plasmid by PCR, and save the result to a file.`,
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
      element: () => tabButton(0),
      popover: {
        title: 'The Cloning tab',
        description: 'The app is organised in tabs. In the <b>Cloning</b> tab, you can load sequences from files and from online repositories, and plan cloning using different methods (PCR, Gibson, Golden Gate, etc.).',
      },
    },
    {
      element: sourceTypeSelect,
      popover: {
        title: 'Import a sequence',
        description: 'Every cloning strategy starts with one or more sequences, that you can import from a file, a repository, a genome... Open this menu and choose <b>Repository</b>.',
        showButtons: ['close'],
        // Not below the select, where its options open
        side: 'right',
        align: 'start',
      },
      data: { advanceWhen: () => Boolean(repositorySelect()) },
    },
    {
      element: repositorySelect,
      popover: {
        title: 'Choose a repository',
        description: 'OpenCloning imports sequences from plasmid repositories and from GenBank. Choose <b>Euroscarf</b>.',
        showButtons: ['close'],
        side: 'right',
        align: 'start',
      },
      data: { advanceWhen: euroscarfChosen },
    },
    {
      element: () => findVisible(`#source-${sourceId} form`),
      popover: {
        title: 'Import pKT128',
        description: `We typed <b>${EUROSCARF_ID}</b> for you: the Euroscarf ID of pKT128, a plasmid that contains yEGFP, a GFP optimised for yeast. Click <b>Submit</b>.`,
        showButtons: ['close'],
      },
      data: {
        autoType: (form) => [[form.querySelector(`#repository-id-${sourceId}`), EUROSCARF_ID]],
        advanceWhen: () => Boolean(document.getElementById(`sequence-${sourceId}`)),
        // The user chose another repository
        backWhen: () => !euroscarfChosen(),
      },
    },
    {
      element: () => findVisible(`#source-${sourceId} .select-source`),
      popover: {
        title: 'Its source',
        description: 'In OpenCloning, every sequence comes from a source: a file, a repository, or a step like a PCR or a restriction digest, that makes it from other sequences. This box is the source of pKT128: it was imported from Euroscarf.',
      },
    },
    {
      element: () => findVisible(sequenceBox(sourceId)),
      popover: {
        title: 'Your plasmid',
        description: 'This is pKT128, below its source. The icons at the top let you rename it, annotate it, download it...',
      },
    },
    {
      element: () => findVisible(`${sequenceBox(sourceId)} [data-tour="view-sequence"]`),
      advanceOn: 'click',
      popover: {
        title: 'See the sequence',
        description: 'Click the eye to open pKT128 in the sequence editor.',
        showButtons: ['close'],
      },
    },
    {
      element: () => tabButton(3),
      popover: {
        title: 'The Sequence tab',
        description: 'The eye took you to the <b>Sequence</b> tab, where you can look at a sequence in detail, in the sequence editor.',
      },
    },
    {
      element: editorTabs,
      popover: {
        title: 'The sequence editor',
        description: 'The editor has several views: click <b>Sequence Map</b> to see the bases, with the features and their translations.',
        showButtons: ['close'],
      },
      data: { advanceWhen: () => Boolean(activeEditorView('SequenceMap')) },
    },
    {
      element: editorTabs,
      popover: {
        title: 'Circular map',
        description: 'pKT128 is a plasmid: click <b>Circular Map</b> to see it as a circle.',
        showButtons: ['close'],
      },
      data: { advanceWhen: () => Boolean(activeEditorView('CircularMap')) },
    },
    {
      // The yEGFP feature in the map (its data-title is e.g. "CDS - yEGFP - Start: 5 End: 721")
      element: () => findVisible('.main-editor-tab-pannel .veCircularViewFeature[data-title*="yEGFP"]'),
      popover: {
        title: 'yEGFP',
        description: `The map shows the features of the plasmid, like this one: <b>yEGFP</b>, the gene that we will amplify by PCR. First, we need two primers that bind its ends.`,
      },
    },
    {
      element: () => tabButton(1),
      popover: {
        title: 'The Primers tab',
        description: 'Primers have their own tab. Click <b>Primers</b>.',
        showButtons: ['close'],
      },
      data: { advanceWhen: () => tabSelected(1) },
    },
    ...addPrimerSteps({
      buttonPopover: {
        title: 'Add a primer',
        description: 'Click <b>Add Primer</b>.',
      },
      formPopover: {
        title: 'The forward primer',
        description: `We typed the forward primer for you: it binds the start of yEGFP, from its start codon (ATG). Click the green tick to save it.`,
      },
      name: forwardPrimerName,
      sequence: FORWARD_PRIMER_SEQUENCE,
    }),
    ...addPrimerSteps({
      buttonPopover: {
        title: 'Add a primer',
        description: 'Click <b>Add Primer</b> again, for the reverse primer.',
      },
      formPopover: {
        title: 'The reverse primer',
        description: `The reverse primer binds the end of yEGFP on the other strand, so its sequence starts with the reverse complement of the stop codon (TAA). Click the green tick to save it.`,
      },
      name: reversePrimerName,
      sequence: REVERSE_PRIMER_SEQUENCE,
    }),
    {
      element: () => findVisible('[data-tour="primer-table"]'),
      popover: {
        title: 'Your primers',
        description: `OpenCloning calculates the length, melting temperature (Tm) and GC content of your primers. Let's use them in a PCR.`,
      },
    },
    {
      element: () => tabButton(0),
      popover: {
        title: 'Back to Cloning',
        description: 'Click <b>Cloning</b> to go back to your cloning strategy.',
        showButtons: ['close'],
      },
      data: { advanceWhen: () => tabSelected(0) },
    },
    {
      element: () => findVisible(`${sequenceBox(sourceId)} [data-tour="use-sequence"]`),
      advanceOn: 'click',
      popover: {
        title: 'Use the plasmid',
        description: 'Each step of a cloning strategy makes new sequences from existing ones. Click the green <b>+</b> below pKT128 to add a step that uses it.',
        showButtons: ['close'],
      },
    },
    {
      element: pcrSourceTypeSelect,
      popover: {
        title: 'Choose the step',
        description: 'Choose <b>PCR</b>.',
        showButtons: ['close'],
        side: 'right',
        align: 'start',
      },
      data: { advanceWhen: () => Boolean(pcrForm()) },
    },
    {
      element: pcrForm,
      popover: {
        title: 'PCR',
        description: `Choose <b>${forwardPrimerName}</b> as the forward primer and <b>${reversePrimerName}</b> as the reverse primer, then click <b>Perform PCR</b>.`,
        showButtons: ['close'],
        // Not below the selects, where their options open
        side: 'right',
        align: 'start',
      },
      data: { advanceWhen: () => Boolean(document.getElementById(`sequence-${pcrSourceId}`)) },
    },
    {
      element: () => findVisible(`#source-${pcrSourceId} .select-source`),
      popover: {
        title: 'The source of the PCR product',
        description: 'The PCR is now the source of a new sequence: it records its input, pKT128 (above), and the primers that you used.',
      },
    },
    {
      element: () => findVisible(sequenceBox(pcrSourceId)),
      popover: {
        title: 'Your PCR product',
        description: 'This is yEGFP, amplified from pKT128. Following the sources up the tree, OpenCloning keeps the history of how each sequence was made: here, the plasmid, the primers and the PCR.',
      },
    },
    {
      element: () => findVisible(`${sequenceBox(pcrSourceId)} [data-tour="rename-sequence"]`),
      advanceOn: 'click',
      popover: {
        title: 'Rename it',
        description: 'Give the PCR product a name that says what it is: click the pencil.',
        showButtons: ['close'],
      },
    },
    {
      element: renameDialog,
      popover: {
        title: 'The new name',
        description: `We typed <b>${PCR_PRODUCT_NAME}</b> for you. Click <b>Rename</b>.`,
        showButtons: ['close'],
        side: 'right',
        align: 'start',
      },
      data: {
        autoType: (form) => [[form.querySelector('#sequence_rename'), PCR_PRODUCT_NAME]],
        // The dialog closes once the backend has renamed the sequence
        advanceWhen: pcrProductRenamed,
        // The user closed the dialog without renaming
        backWhen: () => !renameDialog() && !pcrProductRenamed(),
      },
    },
    {
      element: () => findVisible(`${sequenceBox(pcrSourceId)} [data-tour="download-sequence"]`),
      advanceOn: 'click',
      popover: {
        title: 'Save your work',
        description: 'Click the download icon to save the PCR product to a file.',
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
        description: `The file has everything you did: the plasmid, the primers and the PCR.
          To try it, reload the page, which starts an empty cloning strategy, and drag and drop the file onto the <b>Cloning</b> tab: you will see your cloning strategy again, ready to continue.
          You can also open it from <b>File</b> &gt; <b>Load cloning history from file</b>.`,
        doneBtnText: 'Finish',
      },
    },
  ]);
}
