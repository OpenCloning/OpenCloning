# Changelog

## [3.6.0](https://github.com/OpenCloning/OpenCloning/compare/v3.5.0...v3.6.0) (2026-12-22)


### Features

* UI/UX improvements from an audit of the cloning and database apps ([#347](https://github.com/OpenCloning/OpenCloning/issues/347)) ([c9044a7](https://github.com/OpenCloning/OpenCloning/commit/c9044a7e449d63d1722105a33365a3cc48c25d71))

## [3.5.0](https://github.com/OpenCloning/OpenCloning/compare/v3.4.0...v3.5.0) (2026-12-21)


### Features

* add batch cloning endpoint for hsalis GeneticSystemsBuilder output ([#348](https://github.com/OpenCloning/OpenCloning/issues/348)) ([795baaa](https://github.com/OpenCloning/OpenCloning/commit/795baaadc103951aacec9263a0b2a266bd7fbc00))

## [3.4.0](https://github.com/OpenCloning/OpenCloning/compare/v3.3.1...v3.4.0) (2026-12-19)


### Features

* **cli:** add admin commands to split an instance (delete-workspace, prune, unlink-identities) ([#346](https://github.com/OpenCloning/OpenCloning/issues/346)) ([c4be443](https://github.com/OpenCloning/OpenCloning/commit/c4be4434bb22718102504b4344a0ae96d54ecf02))
* show an error when the OpenCloningDB database is not at the latest migration ([#345](https://github.com/OpenCloning/OpenCloning/issues/345)) ([d7704f4](https://github.com/OpenCloning/OpenCloning/commit/d7704f479693959e6c90f90035745c834a420cca))


### Bug Fixes

* import GenBank files with qualifiers named like Object.prototype members (tg-oss bio-parsers 1.0.4) ([#343](https://github.com/OpenCloning/OpenCloning/issues/343)) ([ca17321](https://github.com/OpenCloning/OpenCloning/commit/ca17321091ca901bf4b0c4e89c653416344139c7))

## [3.3.1](https://github.com/OpenCloning/OpenCloning/compare/v3.3.0...v3.3.1) (2026-12-17)


### Performance Improvements

* release the tg-oss upgrade with faster alignment selection, and dedupe yarn.lock ([#336](https://github.com/OpenCloning/OpenCloning/issues/336)) ([6a72411](https://github.com/OpenCloning/OpenCloning/commit/6a7241189bdc6e15e2d10a2d0397bd34a6362921))

## [3.3.0](https://github.com/OpenCloning/OpenCloning/compare/v3.2.0...v3.3.0) (2026-12-17)


### Features

* add a privacy policy for the public instance ([#331](https://github.com/OpenCloning/OpenCloning/issues/331)) ([20d9d5c](https://github.com/OpenCloning/OpenCloning/commit/20d9d5c392f7985d16652dbd356ced809a0883bf))


### Bug Fixes

* alignment tracks shown as selected and slow selection in the alignment view ([#333](https://github.com/OpenCloning/OpenCloning/issues/333)) ([89805c7](https://github.com/OpenCloning/OpenCloning/commit/89805c7ef69ba2cda81050b499d523a4f3bd0d7d))

## [3.2.0](https://github.com/OpenCloning/OpenCloning/compare/v3.1.0...v3.2.0) (2026-12-16)


### Features

* add guided tours ([#321](https://github.com/OpenCloning/OpenCloning/issues/321)) ([a61ba99](https://github.com/OpenCloning/OpenCloning/commit/a61ba99e5a2a16d35be8f8943690619fd962ab9f))

## [3.1.0](https://github.com/OpenCloning/OpenCloning/compare/v3.0.0...v3.1.0) (2026-12-10)


### Features

* map the primers onto a sequence ([#315](https://github.com/OpenCloning/OpenCloning/issues/315)) ([#316](https://github.com/OpenCloning/OpenCloning/issues/316)) ([a68e2c5](https://github.com/OpenCloning/OpenCloning/commit/a68e2c56431223d0157541f1a6adb29a79470210))

## [3.0.0](https://github.com/OpenCloning/OpenCloning/compare/v2.2.2...v3.0.0) (2026-12-09)


### ⚠ BREAKING CHANGES

* /annotate/plannotate takes and returns a TextFileSequence instead of an AnnotationSource and a new sequence.
* New sample model ([#259](https://github.com/OpenCloning/OpenCloning/issues/259))
* drop mars for alignments + use debian-based image + require python 3.12 ([#245](https://github.com/OpenCloning/OpenCloning/issues/245))

### Features

* adopt opencloning-linkml 2.0.0 and annotate sequences in place ([#283](https://github.com/OpenCloning/OpenCloning/issues/283)) ([a19e5a3](https://github.com/OpenCloning/OpenCloning/commit/a19e5a3257a488983909f7877266a644c3ee965f))
* **db:** migrate AnnotationSource out of the database ([#293](https://github.com/OpenCloning/OpenCloning/issues/293)) ([0e5f7bc](https://github.com/OpenCloning/OpenCloning/commit/0e5f7bcfe08e9855689388a35e91247615e1a57c))
* drop mars for alignments + use debian-based image + require python 3.12 ([#245](https://github.com/OpenCloning/OpenCloning/issues/245)) ([80d0fc1](https://github.com/OpenCloning/OpenCloning/commit/80d0fc144c748dce4eed31def58b6d69d4278297))
* New sample model ([#259](https://github.com/OpenCloning/OpenCloning/issues/259)) ([75cf46c](https://github.com/OpenCloning/OpenCloning/commit/75cf46cc4db9007c492f242e14da14ac5e100641))
* **opencloningdb:** bulk rename of sequences and samples, and a bulk actions dialog ([#300](https://github.com/OpenCloning/OpenCloning/issues/300)) ([6f07d77](https://github.com/OpenCloning/OpenCloning/commit/6f07d775fb5f29e011b7a0dbc1cfabdcfa7e09bc))
* Update styling to use MUI better, enable theming ([#246](https://github.com/OpenCloning/OpenCloning/issues/246)) ([859ad90](https://github.com/OpenCloning/OpenCloning/commit/859ad90f68d024ea54b3c5d9c4d36d487a4d6e51))
* warn about input overhangs that will be trimmed in assemblies ([#295](https://github.com/OpenCloning/OpenCloning/issues/295)) ([b9b21ee](https://github.com/OpenCloning/OpenCloning/commit/b9b21eeb25cce43b9d3169fc3777c79401180993))


### Bug Fixes

* centralize loading and exporting + better handling of file loading errors ([#249](https://github.com/OpenCloning/OpenCloning/issues/249)) ([a4ab635](https://github.com/OpenCloning/OpenCloning/commit/a4ab6356260f6517501f2b181b9a47124371eb85))
* clear the autocomplete input after creating a tag ([#302](https://github.com/OpenCloning/OpenCloning/issues/302)) ([f8df14f](https://github.com/OpenCloning/OpenCloning/commit/f8df14f20370eff63ece7d46544f6f9dcccd1c09))
* fix recreate schema (drop all tables, not just existing models) ([#119](https://github.com/OpenCloning/OpenCloning/issues/119)) ([bf01e01](https://github.com/OpenCloning/OpenCloning/commit/bf01e01e1036a8ad1e7e92169883f36b499940f8))
* handle origin-spanning parts in syntaxes ([#244](https://github.com/OpenCloning/OpenCloning/issues/244)) ([106466b](https://github.com/OpenCloning/OpenCloning/commit/106466ba3b3b0d51a94be69095d5b516dcbbf51d))
* improve async handling in the UI with waiting components ([#248](https://github.com/OpenCloning/OpenCloning/issues/248)) ([c1b4939](https://github.com/OpenCloning/OpenCloning/commit/c1b49391c332d48c1949934022138cc2ca93bc53))
* improve svg rendering ([#267](https://github.com/OpenCloning/OpenCloning/issues/267)) ([044ecf7](https://github.com/OpenCloning/OpenCloning/commit/044ecf715f8fac83460ab419a3d91818cfe981f9))
* prevent 500 error when manually input sequences names contained spaces (API only / did not affect frontend) [#90](https://github.com/OpenCloning/OpenCloning/issues/90) ([#230](https://github.com/OpenCloning/OpenCloning/issues/230)) ([dc028f9](https://github.com/OpenCloning/OpenCloning/commit/dc028f9731002415351ee514746f077451c7752d))
* small issue fixes ([#135](https://github.com/OpenCloning/OpenCloning/issues/135) [#126](https://github.com/OpenCloning/OpenCloning/issues/126) [#200](https://github.com/OpenCloning/OpenCloning/issues/200)) ([#232](https://github.com/OpenCloning/OpenCloning/issues/232)) ([ae4adc7](https://github.com/OpenCloning/OpenCloning/commit/ae4adc7e2e4be4ea47c4aee844a936ac8386e2b1))
* speed up sequencing linking ([#303](https://github.com/OpenCloning/OpenCloning/issues/303)) ([543529b](https://github.com/OpenCloning/OpenCloning/commit/543529bff629d50c71624d42957106e39e0fa2e7))
* use builtin FastAPI middleware to limit request size ([#266](https://github.com/OpenCloning/OpenCloning/issues/266)) ([8dea960](https://github.com/OpenCloning/OpenCloning/commit/8dea96003853cff93d7fdc3b7f55cdd1e3ab10bb))
* Use href not window open ([#310](https://github.com/OpenCloning/OpenCloning/issues/310)) ([e55b09b](https://github.com/OpenCloning/OpenCloning/commit/e55b09b2e6097d0cce60cab0d5d0b669f5473966))

## [2.2.2](https://github.com/OpenCloning/OpenCloning/compare/v2.2.1...v2.2.2) (2026-11-13)


### Bug Fixes

* Fix too many requests to the db when checking sequencing data ([#115](https://github.com/OpenCloning/OpenCloning/issues/115)) ([16f5f10](https://github.com/OpenCloning/OpenCloning/commit/16f5f10c1262f522bd11fcad321f294825ebe0d1))

## [2.2.1](https://github.com/OpenCloning/OpenCloning/compare/v2.2.0...v2.2.1) (2026-11-13)


### Miscellaneous Chores

* release 2.2.1 ([#112](https://github.com/OpenCloning/OpenCloning/issues/112)) ([db2879a](https://github.com/OpenCloning/OpenCloning/commit/db2879ab0c34c1fd4f773dab6149712a3cfe2e34))

## [2.2.0](https://github.com/OpenCloning/OpenCloning/compare/v2.1.1...v2.2.0) (2026-11-12)


### Features

* bulk linking of sequencing data + sequencing data overview table ([#110](https://github.com/OpenCloning/OpenCloning/issues/110)) ([fabdc18](https://github.com/OpenCloning/OpenCloning/commit/fabdc18ae256f629e0133d67958ac9d7a4b17da5))
* enable filter by sequence type in bulk sequence import + fix error when assembler loads linear sequences ([#105](https://github.com/OpenCloning/OpenCloning/issues/105)) ([5fa16e2](https://github.com/OpenCloning/OpenCloning/commit/5fa16e2fdc516f29861a8e0e16c830a13e08742a))


### Bug Fixes

* delete clerk ci user in test cleanup ([#108](https://github.com/OpenCloning/OpenCloning/issues/108)) ([b5009ea](https://github.com/OpenCloning/OpenCloning/commit/b5009ea649358c276fa6946ecff1640589fecbf9))
