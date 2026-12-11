import { findVisible, runTour } from './runTour';
import { euroscarfImportSteps, openCloningTab, sequenceBox, startingSource } from './commonSteps';

// Tour of a gene deletion by homologous recombination: import the natMX6 cassette plasmid pFA6a-natMX6
// from Euroscarf, re-annotate it with pLannotate (so the cassette is a single feature), import the target
// locus (the S. pombe ase1 gene) from the genome, then design primers with homology arms to amplify the
// cassette and replace ase1 with it (ase1Δ::natMX6), run the PCR and the recombination.
//
// The user does everything; the tour points at each element and types the long inputs (the Euroscarf ID,
// the species and the gene, see autoType in runTour). Region selection in the sequence editor is done in
// the Circular Map, where every feature is rendered and carries a data-title (the Sequence Map virtualises
// its rows, so a feature outside the visible rows is not in the DOM).

const EUROSCARF_ID = 'P30437'; // pFA6a-natMX6
const SPECIES = 'Schizosaccharomyces pombe';
const GENE = 'ase1';

// An element is shown if it has layout boxes and is not visibility:hidden (findVisible checks the same)
function isShown(element) {
  return Boolean(element) && element.getClientRects().length > 0 && window.getComputedStyle(element).visibility !== 'hidden';
}

// The last shown element matching the selector (findVisible returns the first)
function findLastVisible(selector) {
  return Array.from(document.querySelectorAll(selector)).filter(isShown).pop() ?? null;
}

// A shown button whose text contains `text`
function visibleButton(text) {
  return Array.from(document.querySelectorAll('button')).find((b) => isShown(b) && b.textContent.replace(/\s+/g, ' ').includes(text)) ?? null;
}

// The MUI FormControl of the field whose label contains `labelText`, inside source `sourceId`
function fieldByLabel(sourceId, labelText) {
  const root = document.getElementById(`source-${sourceId}`);
  if (!root) {
    return null;
  }
  const label = Array.from(root.querySelectorAll('label')).find((l) => l.textContent.includes(labelText));
  const control = label?.closest('.MuiFormControl-root');
  return isShown(control) ? control : null;
}

const tabButton = (index) => findVisible(`#tab-${index}`);
const tabSelected = (index) => tabButton(index)?.getAttribute('aria-selected') === 'true';

// The tab of the sequence-editor view (e.g. 'CircularMap'), and whether it is the active one
const editorViewTab = (view) => findVisible(`.main-editor-tab-pannel .veTab${view}`);
const editorViewActive = (view) => Boolean(findVisible(`.main-editor-tab-pannel .veTabActive.veTab${view}`));

// A feature in the circular map, found by part of its data-title (e.g. 'natMX6', '(CDS) - ase1')
const circularFeature = (titlePart) => findVisible(`.main-editor-tab-pannel .veCircularViewFeature[data-title*="${titlePart}"]`);

// The primer designer, its active step and its "Choose region" buttons (one per region tab panel)
const activeStepLabel = () => findVisible('.primer-design .Mui-active.MuiStepLabel-label')?.textContent.trim() ?? '';
const chooseRegionButton = (panel) => {
  const root = document.querySelector(`.primer-design #tab-panel-${panel}`);
  const button = root && Array.from(root.querySelectorAll('button')).find((b) => b.textContent.includes('Choose region'));
  return isShown(button) ? button : null;
};
const chooseRegionEnabled = (panel) => {
  const button = chooseRegionButton(panel);
  return Boolean(button) && !button.disabled;
};
// A shown button with `text` inside a region/settings tab panel of the primer designer
const panelButton = (panel, text) => {
  const root = document.querySelector(`.primer-design #tab-panel-${panel}`);
  const button = root && Array.from(root.querySelectorAll('button')).find((b) => b.textContent.includes(text));
  return isShown(button) ? button : null;
};

export function startHomologousRecombinationTour() {
  // The box that imports the cassette plasmid
  const cassette = startingSource();
  // The box that imports the target locus (a new lane, found when the tour first looks for it, after the
  // cassette has been imported: it is then the only empty starting source)
  const target = startingSource();
  // The PCR source that the user adds under the cassette plasmid
  let pcrSourceId = null;

  const annotateDialog = () => findVisible('.annotate-sequence-dialog');
  const addLaneButton = () => findLastVisible('[data-tour="add-source"]');

  const targetTypeSelect = () => target.typeSelect();
  const typeOfRegionField = () => fieldByLabel(target.id(), 'Type of region');
  const speciesField = () => fieldByLabel(target.id(), 'Species');
  const geneField = () => fieldByLabel(target.id(), 'Gene');
  const targetSubmit = () => findVisible(`#source-${target.id()} button[type="submit"]`);
  const targetImported = () => Boolean(document.getElementById(`sequence-${target.id()}`));

  const pcrSource = () => {
    if (pcrSourceId === null) {
      const node = document.getElementById(`sequence-${cassette.id()}`)?.parentElement.closest('.source-node');
      if (!node) {
        return null;
      }
      pcrSourceId = node.id.replace('source-', '');
    }
    return document.getElementById(`source-${pcrSourceId}`);
  };
  const pcrSourceTypeSelect = () => (pcrSource() ? findVisible(`#source-${pcrSourceId} [data-tour="source-type-select"]`) : null);
  const pcrDesignButton = () => (pcrSource() ? visibleButton('Design primers') : null);
  const purposeSelect = () => (pcrSource() ? findVisible(`#source-${pcrSourceId} #select-primer-design-type`)?.closest('.MuiFormControl-root') : null);
  const targetSequenceSelect = () => (pcrSource() ? fieldByLabel(pcrSourceId, 'Target sequence') : null);
  const designPrimersSubmit = () => (pcrSource() ? findVisible(`#source-${pcrSourceId} button[type="submit"]`) : null);

  return runTour([
    {
      popover: {
        title: 'Homologous recombination',
        description: `This tour deletes a gene by homologous recombination. You will import the <b>natMX6</b> cassette plasmid,
          improve its annotation with pLannotate, import the target gene <b>ase1</b> from the <i>S. pombe</i> genome,
          then design primers with homology arms to replace ase1 with the cassette, and run the PCR and the recombination.`,
        nextBtnText: 'Start',
      },
      data: { beforeNext: openCloningTab },
    },
    ...euroscarfImportSteps({
      source: cassette,
      euroscarfId: EUROSCARF_ID,
      typeSelectPopover: {
        title: 'Import the cassette plasmid',
        description: 'The cassette comes from a plasmid. Open this menu and choose <b>Repository</b>.',
      },
      repositoryPopover: {
        title: 'Choose a repository',
        description: 'The plasmid is in Euroscarf. Choose <b>Euroscarf</b>.',
      },
      formPopover: {
        title: 'Import pFA6a-natMX6',
        description: `We typed <b>${EUROSCARF_ID}</b> for you: the Euroscarf ID of <b>pFA6a-natMX6</b>, which carries the natMX6 cassette (nourseothricin resistance). Click <b>Submit</b>.`,
      },
    }),
    {
      element: () => findVisible(`${sequenceBox(cassette.id())} [data-tour="annotate-sequence"]`),
      advanceOn: 'click',
      popover: {
        title: 'Improve the annotation',
        description: 'The features that come with this plasmid are sparse: the cassette is not annotated as one piece. Let\'s re-annotate it. Click the <b>wand</b> icon.',
        showButtons: ['close'],
      },
    },
    {
      element: () => annotateDialog()?.querySelector('.MuiDialog-paper') ?? annotateDialog(),
      popover: {
        title: 'pLannotate',
        description: 'This finds the features of the sequence with <b>pLannotate</b>, a tool that annotates plasmids. We keep <b>Replace the current features</b> selected. Click <b>Annotate</b> (it takes a few seconds).',
        showButtons: ['close'],
      },
      // The dialog closes when pLannotate returns (it replaces the sequence in place, same bases and name)
      data: { advanceWhen: () => !annotateDialog() },
    },
    {
      element: () => findVisible(sequenceBox(cassette.id())),
      popover: {
        title: 'A single cassette feature',
        description: 'pLannotate re-annotated the plasmid. It found the <b>natMX6</b> cassette as a single feature, which we will select to amplify. First, we need the target to insert it into.',
      },
    },
    {
      element: addLaneButton,
      advanceOn: 'click',
      popover: {
        title: 'Add the target',
        description: 'We will delete the <i>ase1</i> gene, so we need its locus from the genome. Click the green <b>+</b> to start a new sequence.',
        showButtons: ['close'],
      },
      // A new empty starting source appears; `target` locks onto it when its type select is first found
      data: { advanceWhen: () => Boolean(targetTypeSelect()) },
    },
    {
      element: targetTypeSelect,
      popover: {
        title: 'Import from the genome',
        description: 'Open this menu and choose <b>Genome region</b>.',
        showButtons: ['close'],
        side: 'right',
        align: 'start',
      },
      data: { advanceWhen: () => Boolean(typeOfRegionField()) },
    },
    {
      element: typeOfRegionField,
      popover: {
        title: 'Type of region',
        description: 'Open this menu and choose <b>Locus in reference genome</b>.',
        showButtons: ['close'],
        side: 'right',
        align: 'start',
      },
      data: { advanceWhen: () => Boolean(speciesField()) },
    },
    {
      element: speciesField,
      popover: {
        title: 'The species',
        description: `We typed <b>${SPECIES}</b> for you. Pick it in the list.`,
        showButtons: ['close'],
        // Not below the field, where its options open
        side: 'right',
        align: 'start',
      },
      data: {
        autoType: (control) => [[control.querySelector('input'), SPECIES]],
        // Choosing the species resolves its reference assembly, then the gene field appears
        advanceWhen: () => Boolean(geneField()),
      },
    },
    {
      element: geneField,
      popover: {
        title: 'The gene',
        description: `We typed <b>${GENE}</b> for you. Pick <b>${GENE}</b> in the list (SPAPB1A10.09).`,
        showButtons: ['close'],
        // Not below the field, where its options open
        side: 'right',
        align: 'start',
      },
      data: {
        autoType: (control) => [[control.querySelector('input'), GENE]],
        // When the gene is chosen, its coordinates, the flanking-bases fields and the Submit button appear
        advanceWhen: () => Boolean(targetSubmit()),
        // The user cleared the species
        backWhen: () => !speciesField(),
      },
    },
    {
      element: targetSubmit,
      popover: {
        title: 'Import the locus',
        description: 'This fetches the <i>ase1</i> gene with 1000 bp on each side (the default), which we need as homology arms. Click <b>Submit</b>.',
        showButtons: ['close'],
      },
      data: { advanceWhen: targetImported },
    },
    {
      element: () => findVisible(`${sequenceBox(cassette.id())} [data-tour="use-sequence"]`),
      advanceOn: 'click',
      popover: {
        title: 'Amplify the cassette',
        description: 'Now we build the cloning. Under <b>pFA6a-natMX6</b>, click the green <b>+</b> to add a step that uses it.',
        showButtons: ['close'],
      },
      data: { advanceWhen: () => Boolean(pcrSourceTypeSelect()) },
    },
    {
      element: pcrSourceTypeSelect,
      popover: {
        title: 'Choose the step',
        description: 'We will amplify the cassette by PCR with homology-arm primers. Choose <b>PCR</b>.',
        showButtons: ['close'],
        side: 'right',
        align: 'start',
      },
      data: { advanceWhen: () => Boolean(pcrDesignButton()) },
    },
    {
      element: pcrDesignButton,
      advanceOn: 'click',
      popover: {
        title: 'Design the primers',
        description: 'Instead of typing the primers, we let OpenCloning design them. Click <b>Design primers</b>.',
        showButtons: ['close'],
      },
      data: { advanceWhen: () => Boolean(purposeSelect()) },
    },
    {
      element: purposeSelect,
      popover: {
        title: 'Purpose of the primers',
        description: 'Open this menu and choose <b>Homologous Recombination</b>.',
        showButtons: ['close'],
        side: 'right',
        align: 'start',
      },
      data: { advanceWhen: () => Boolean(targetSequenceSelect()) },
    },
    {
      element: targetSequenceSelect,
      popover: {
        title: 'The target',
        description: 'Open this menu and choose the <b>ase1</b> locus you imported (NC_003424).',
        showButtons: ['close'],
        side: 'right',
        align: 'start',
      },
      data: { advanceWhen: () => Boolean(designPrimersSubmit()) },
    },
    {
      element: designPrimersSubmit,
      popover: {
        title: 'Open the primer designer',
        description: 'Click <b>Design primers</b> to open the primer designer in the Sequence tab.',
        showButtons: ['close'],
      },
      data: { advanceWhen: () => tabSelected(3) },
    },
    {
      element: () => editorViewTab('CircularMap'),
      advanceOn: 'click',
      popover: {
        title: 'See the plasmid',
        description: 'The editor shows the cassette plasmid. Click <b>Circular Map</b> to see it as a circle, with all its features.',
        showButtons: ['close'],
      },
      data: { advanceWhen: () => editorViewActive('CircularMap') },
    },
    {
      element: () => circularFeature('natMX6'),
      popover: {
        title: 'Select the cassette',
        description: 'This is the <b>natMX6</b> cassette that pLannotate found. Click it to select it: this is the fragment the primers will amplify.',
        showButtons: ['close'],
      },
      data: { advanceWhen: () => chooseRegionEnabled(0) },
    },
    {
      element: () => chooseRegionButton(0),
      popover: {
        title: 'Confirm the region',
        description: 'Click <b>Choose region</b> to use the cassette as the amplified region.',
        showButtons: ['close'],
      },
      data: { advanceWhen: () => activeStepLabel() === 'Replaced region' },
    },
    {
      element: () => editorViewTab('CircularMap'),
      advanceOn: 'click',
      popover: {
        title: 'Now the target',
        description: 'The editor now shows the <b>ase1</b> locus. Click <b>Circular Map</b> to see it and its features.',
        showButtons: ['close'],
      },
    },
    {
      element: () => circularFeature('(CDS) - ase1'),
      popover: {
        title: 'Select the region to replace',
        description: 'Click the <b>ase1</b> CDS. Homologous recombination will replace this region with the cassette, deleting the gene (ase1Δ::natMX6).',
        showButtons: ['close'],
      },
      data: { advanceWhen: () => chooseRegionEnabled(1) },
    },
    {
      element: () => chooseRegionButton(1),
      popover: {
        title: 'Confirm the region',
        description: 'Click <b>Choose region</b> to use the ase1 CDS as the replaced region.',
        showButtons: ['close'],
      },
      data: { advanceWhen: () => activeStepLabel() === 'Other settings' },
    },
    {
      element: () => panelButton(2, 'Design primers'),
      popover: {
        title: 'Primer settings',
        description: 'Each primer gets an <b>80 bp homology arm</b> (matching the ase1 locus) and a tail that binds the cassette. The defaults are fine here. Click <b>Design primers</b>.',
        showButtons: ['close'],
      },
      data: { advanceWhen: () => activeStepLabel() === 'Results' },
    },
    {
      element: () => visibleButton('Save primers'),
      popover: {
        title: 'Your primers',
        description: 'OpenCloning designed a <b>forward</b> and a <b>reverse</b> primer: each has a long homology arm (lower case) and a shorter part that binds the cassette (upper case). Click <b>Save primers</b>.',
        showButtons: ['close'],
      },
      // Saving the primers takes the user back to the Cloning tab
      data: { advanceWhen: () => tabSelected(0) },
    },
    {
      element: () => visibleButton('Perform PCR'),
      popover: {
        title: 'Run the PCR',
        description: 'Back in the Cloning tab, the primers are ready. Click <b>Perform PCR</b> to amplify the cassette with its homology arms.',
        showButtons: ['close'],
      },
      // The PCR product lets the recombination run: its Recombine button appears
      data: { advanceWhen: () => Boolean(visibleButton('Recombine')) },
    },
    {
      element: () => visibleButton('Recombine'),
      popover: {
        title: 'Recombine',
        description: 'The homology arms match the ase1 locus, so the cassette recombines in place of the gene. Click <b>Recombine</b>.',
        showButtons: ['close'],
      },
      data: {
        advanceWhen: () => Array.from(document.querySelectorAll('.cloning-history li, li')).some((li) => li.textContent.includes('Homologous recombination')),
      },
    },
    {
      popover: {
        title: 'Done: ase1Δ::natMX6',
        description: `You deleted <b>ase1</b> by homologous recombination, replacing it with the natMX6 cassette.
          OpenCloning keeps the whole history: the plasmid, the pLannotate annotation, the genome locus, the primers, the PCR and the recombination.
          You can save it all to a file (the download icon) and reload it later.`,
        doneBtnText: 'Finish',
      },
    },
  ]);
}
