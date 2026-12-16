---
description: Guide to annotating DNA sequences in OpenCloning. Learn how to manually add features, use pLannotate for automatic annotation, and manage sequence annotations.
---

# Annotating sequences

## Manual annotation

You can manually annotate a sequence in the `Sequence` tab.

* Open that sequence in the sequence viewer by clicking on the eye icon on the top right of the sequence in the `Cloning` tab.
* Select a region of the sequence, right-click and select `New Feature`.
* Fill in the form with the feature's name, description, and type.
* Click on `Save`.
* You can cancel the annotation by clicking on the `Cancel` button, or move back and forth between the annotation by clicking o n the `Redo` and `Undo` buttons.
* Once you save it, you cannot go back, but you can continue editing.
* You can also edit or delete existing features by right-clicking on them.
* If you create a primer, it will also be added to the `Primers` tab, and you can use it for cloning.

<div markdown style="max-width: 600px" class="img-container">
![Animation demonstrating manual sequence annotation workflow in OpenCloning](assets/annotation_edit_features.gif)
</div>

## Automatic annotation with pLannotate

[pLannotate](https://github.com/mmcguffi/pLannotate) is a tool that can automatically annotate sequences with features. It is integrated into OpenCloning, and you can use it to find features in your sequences.

* Go to the `Cloning` tab and click on the `Annotate sequence` icon of a sequence (the magic wand icon on the sequence).
* Select `pLannotate` as the `Annotation tool`, then choose whether to `Replace the current features` (the default) or `Keep the current features`, and click the `Annotate` button.
* The features are added to the sequence itself: no new sequence is created. You can see more info about the annotation with the `See summary` button, in the box that describes how the sequence was made (above the sequence in the `Cloning` tab).

<div markdown style="max-width: 600px" class="img-container">
![Animation showing automatic annotation using pLannotate in OpenCloning](assets/annotation_pLannotate.gif)
</div>
