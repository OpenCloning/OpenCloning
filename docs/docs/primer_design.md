---
description: Comprehensive guide to primer design in OpenCloning. Learn how to design primers for PCR, Gateway cloning, Golden Gate assembly, and other molecular cloning methods with automatic melting temperature calculations.
---

# Primer design

In some of these videos, the interface might be slightly different, but the functionality is basically the same.

!!! info "Parameters used to calculate melting temperature for primer design"
    You can set the parameters used to calculate melting temperature in the [Settings tab](./settings.md).

## Primer design for homologous recombination

<div class="video-sizer">
    <div class="video-wrapper">
    <iframe src="https://www.youtube-nocookie.com/embed/BpD_fnxpeuI" frameborder="0" allowfullscreen></iframe>
    </div>
</div>

## Primer design for CRISPR-HDR

You can design primers to add homology arms when amplifying the donor sequence, the same way you would do for homologous recombination (see above).


## Primer design for Gibson Assembly

<div class="video-sizer">
    <div class="video-wrapper">
    <iframe src="https://www.youtube-nocookie.com/embed/GhBHjQ8IkTE" frameborder="0" allowfullscreen></iframe>
    </div>
</div>


### Designing primers to circularize a single fragment using Gibson Assembly

When you are in the PCR form, and you select `Design primers`, then `Gibson Assembly`, don't select any other input sequence, and click `Design primers`. `Circular assembly` is already selected.

## Primer design for In Vivo Assembly

The process is similar to Gibson Assembly, simply select `In vivo Assembly` in the primer design form.

## Primer design for In-Fusion Cloning

The process is similar to Gibson Assembly, simply select `In-Fusion` in the primer design form.

## Primer design for Overlap Extension PCR

The primers are the same as for Gibson Assembly: design them with the `Gibson Assembly` primer design form (unselect `Circular assembly` for a linear product). Once the primers are designed and the PCRs that feed into the Gibson assembly are created, go to the Gibson assembly step in the `Cloning` tab and change its type to `Join overlap extension PCR fragments`.

## Primer design for Golden Gate Assembly

Coming soon

## Primer design for Gateway Cloning

<div class="video-sizer">
    <div class="video-wrapper">
    <iframe src="https://www.youtube-nocookie.com/embed/-wjOY4i6mjg" frameborder="0" allowfullscreen></iframe>
    </div>
</div>
