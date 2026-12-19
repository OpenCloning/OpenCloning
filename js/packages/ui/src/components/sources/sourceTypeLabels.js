import repositoryMetadata from './repositoryMetadata';

// The name of each source type in the interface: in the menu to choose the type of a source (SourceTypeSelector),
// and wherever a sequence says how it was made (e.g. its provenance in OpenCloningDB)
export const sourceTypeLabels = {
  UploadedFileSource: 'Submit file',
  LocalFileSource: 'Local server file',
  RepositoryIdSource: 'Repository',
  GenomeCoordinatesSource: 'Genome region',
  ManuallyTypedSource: 'Enter manually',
  OligoHybridizationSource: 'Oligonucleotide hybridization',
  CopySequence: 'Use an existing sequence',
  RestrictionEnzymeDigestionSource: 'Restriction',
  PCRSource: 'PCR',
  PolymeraseExtensionSource: 'Polymerase extension',
  ReverseComplementSource: 'Reverse complement',
  LigationSource: 'Ligation (sticky / blunt)',
  GibsonAssemblySource: 'Gibson assembly',
  HomologousRecombinationSource: 'Homologous recombination',
  CRISPRSource: 'CRISPR',
  RestrictionAndLigationSource: 'Restriction + ligation / Golden Gate',
  OverlapExtensionPCRLigationSource: 'Join overlap extension PCR fragments',
  InFusionSource: 'In-Fusion',
  InVivoAssemblySource: 'In vivo assembly',
  GatewaySource: 'Gateway',
  CreLoxRecombinationSource: 'Cre/Lox recombination',
  RecombinaseSource: 'Recombinase',
  CollectionSource: 'Template',
};

/**
 * The name of a source type in the interface (see sourceTypeLabels). Sources from a repository are named after it
 * (e.g. Addgene), and types without a name keep their own.
 */
export function getSourceTypeLabel(type) {
  return sourceTypeLabels[type] ?? repositoryMetadata[type]?.label ?? type;
}
