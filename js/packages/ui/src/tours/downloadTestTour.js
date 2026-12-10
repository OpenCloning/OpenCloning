import { findVisible, runTour } from './runTour';
import { openCloningTab, saveAsJsonSteps, selectValue, startingSource } from './commonSteps';

// A short tour to test the steps that save a sequence to a json file (saveAsJsonSteps): the tour types a
// sequence, and the user saves it. Not for users: it is in the About menu while we work on the tours.

const SEQUENCE = 'ATGTCTAAAGGTGAAGAATTATTCA';

export function startDownloadTestTour() {
  const source = startingSource();
  const typedSequenceForm = () => {
    const select = source.typeSelect();
    return select && selectValue(select) === 'ManuallyTypedSource' ? findVisible(`#source-${source.id()} form`) : null;
  };

  return runTour([
    {
      popover: {
        title: 'Download test',
        description: 'A short tour to test saving a sequence to a json file.',
        nextBtnText: 'Start',
      },
      data: { beforeNext: openCloningTab },
    },
    {
      element: source.typeSelect,
      popover: {
        title: 'Type a sequence',
        description: 'Choose <b>Enter manually</b>.',
        showButtons: ['close'],
        side: 'right',
        align: 'start',
      },
      data: { advanceWhen: () => Boolean(typedSequenceForm()) },
    },
    {
      element: typedSequenceForm,
      popover: {
        title: 'The sequence',
        description: 'We typed a sequence for you. Click <b>Submit</b>.',
        showButtons: ['close'],
      },
      data: {
        autoType: (form) => [[form.querySelector('#sequence'), SEQUENCE]],
        advanceWhen: () => Boolean(document.getElementById(`sequence-${source.id()}`)),
        // The user chose another source type
        backWhen: () => !typedSequenceForm(),
      },
    },
    ...saveAsJsonSteps({
      sequenceId: source.id,
      saveDescription: 'Click the download icon to save the sequence to a file.',
      contents: 'the sequence and its source',
    }),
  ]);
}
