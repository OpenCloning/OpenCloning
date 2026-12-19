"""Shared Pydantic request/response models for the API."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, EmailStr, Field, field_validator

import opencloning_linkml.datamodel.models as opencloning_models
from opencloning.pydantic_models import MAX_PRIMER_LENGTH
from opencloning_db.models import (
    BaseSequence,
    SequenceType,
    Sequence,
    Primer,
    Line,
    SequenceInLine,
    SequenceSample,
    SequencingFile,
    WorkspaceRole,
    validate_sample_uid,
)


def _strip_str(v: object) -> object:
    if isinstance(v, str):
        return v.strip()
    return v


StrippedStr = Annotated[str, BeforeValidator(_strip_str)]
SampleUid = Annotated[StrippedStr, AfterValidator(validate_sample_uid)]


class ApiModel(BaseModel):
    """Reject unknown JSON keys on all API request/response models in this module."""

    model_config = ConfigDict(extra='forbid')


# --- Auth (OIDC bearer) ---
class UserPublic(ApiModel):
    id: int
    email: str | None = None
    display_name: str
    is_instance_admin: bool


class UserRef(ApiModel):
    """Minimal user reference for embedding in resource responses."""

    id: int
    display_name: str


class UserWithRoleRef(UserRef):
    """User reference with workspace membership role."""

    role: str


class WorkspaceRef(ApiModel):
    id: int
    name: str
    role: str


class WorkspaceCreate(ApiModel):
    name: StrippedStr = Field(min_length=1)


class WorkspaceRename(ApiModel):
    name: StrippedStr = Field(min_length=1)


class WorkspaceMemberAdd(ApiModel):
    email: EmailStr
    role: WorkspaceRole


class WorkspaceMemberRoleUpdate(ApiModel):
    role: WorkspaceRole


# --- Sequence sample ---
class SequenceSampleCreate(ApiModel):
    uid: SampleUid
    sequence_id: int
    location: StrippedStr | None = None


class SequenceSampleUpdate(ApiModel):
    """Rename a sample and/or change its location. An empty location clears it; a missing or null field is left
    unchanged (so that dumping a model with its defaults does not clear the location).
    To point a sample to another sequence, use the reassign endpoint."""

    uid: SampleUid | None = Field(default=None, min_length=1)
    location: StrippedStr | None = None


class SequenceSampleReassign(ApiModel):
    sequence_id: int


class SequenceSampleBulkRename(ApiModel):
    """A row of a bulk rename of samples: the sample with UID uid (case-insensitive) is renamed to new_uid. The
    new UID is checked in the validation rows, not here, so that one bad row does not reject the whole file."""

    uid: StrippedStr = Field(min_length=1)
    new_uid: StrippedStr = Field(min_length=1)


class SequenceSampleBulkRenameRow(SequenceSampleBulkRename):
    """Validation of a bulk rename row. Any flag set is an error: the row cannot be submitted."""

    sample_id: int | None = None
    # No sample with this UID in the workspace
    not_found: bool
    # The same sample is renamed in several rows
    uid_duplicated: bool
    # The new UID is the current UID
    unchanged: bool
    # The new UID cannot be used (see validate_sample_uid)
    new_uid_invalid: bool
    # Another sample of the workspace already has the new UID
    new_uid_exists: bool
    # Several rows give the same new UID
    new_uid_duplicated: bool

    @property
    def has_error(self) -> bool:
        return (
            self.not_found
            or self.uid_duplicated
            or self.unchanged
            or self.new_uid_invalid
            or self.new_uid_exists
            or self.new_uid_duplicated
        )


class SequenceSampleBulkRenameResult(ApiModel):
    renamed: int


class SequenceSampleRead(ApiModel):
    id: int
    uid: str
    sequence_id: int
    location: str | None = None


class SequenceSampleCreated(ApiModel):
    id: int
    uid: str


# --- Tags ---
class TagCreate(ApiModel):
    name: StrippedStr = Field(min_length=1)


class TagRead(ApiModel):
    id: int
    name: str


class EntityTagAttach(ApiModel):
    tag_id: int


# --- Entity refs ---
class InputEntityRef(ApiModel):
    id: int
    type: str
    name: str


class SequencingFileRef(ApiModel):
    id: int
    original_name: str
    # None for files of instances that are not samples (e.g. sequences in lines)
    sample_uid: str | None = None


# --- Common responses ---
class IdResponse(ApiModel):
    id: int


class RemovedResponse(ApiModel):
    removed: int


class DeletedResponse(ApiModel):
    deleted: int
    data: dict | None = None


# --- Cloning strategy ---
class CloningStrategyIdMapping(ApiModel):
    localId: int
    databaseId: int


class CloningStrategyResponse(ApiModel):
    id: int
    mappings: list[CloningStrategyIdMapping]


class PrimerDatabaseIdMismatch(ApiModel):
    """Incoming ``database_id`` on a strategy primer could not be trusted."""

    primer_id: int
    provided_database_id: int
    kind: Literal['not_found', 'sequence_mismatch']


class SequenceDatabaseIdMismatch(ApiModel):
    """Incoming ``database_id`` on a strategy sequence could not be trusted."""

    sequence_id: int
    provided_database_id: int
    kind: Literal['not_found', 'seguid_mismatch']


class CloningStrategySyncResult(ApiModel):
    file_name: str | None = None
    cloning_strategy: opencloning_models.CloningStrategy | None = None
    parsing_errors: list[str] = Field(default_factory=list)
    parsing_warnings: list[str] = Field(default_factory=list)
    primer_database_id_mismatches: list[PrimerDatabaseIdMismatch] = Field(default_factory=list)
    sequence_database_id_mismatches: list[SequenceDatabaseIdMismatch] = Field(default_factory=list)
    already_synced: bool = False


class CloningStrategySyncResultFilled(ApiModel):
    cloning_strategy: opencloning_models.CloningStrategy
    file_name: str


# --- Sequence / primer refs ---
class SequenceRef(ApiModel):
    id: int
    type: str
    name: str | None
    sequence_type: SequenceType
    tags: list[TagRead] = []
    sample_uids: list[str] = []
    seguid: str | None = None
    created_at: datetime
    created_by: UserRef

    def __hash__(self):
        return hash(self.id)


class SequenceUpdate(ApiModel):
    name: StrippedStr | None = Field(default=None, min_length=1)
    sequence_type: SequenceType | None = None


class TemplateSequenceCreate(ApiModel):
    name: StrippedStr = Field(min_length=1)
    sequence_type: SequenceType


class TemplateSequenceBulkRow(TemplateSequenceCreate):
    name_exists: bool
    name_duplicated: bool


class SequenceBulkUpdate(ApiModel):
    """A row of a bulk update of sequences: the sequence called name (case-insensitive, exact case if several
    sequences match) is renamed to new_name, and/or gets a new sample with UID new_sample_uid. Empty values are
    left out. The values are checked in the validation rows, so that one bad row does not reject the whole file."""

    name: StrippedStr = Field(min_length=1)
    new_name: StrippedStr | None = None
    new_sample_uid: StrippedStr | None = None

    @field_validator('new_name', 'new_sample_uid', mode='after')
    @classmethod
    def empty_to_none(cls, v: str | None) -> str | None:
        return v or None

    @field_validator('name', 'new_name', mode='after')
    @classmethod
    def no_nul_character(cls, v: str | None) -> str | None:
        # The database cannot store it, nor look it up
        if v is not None and '\x00' in v:
            raise ValueError('Sequence names cannot contain a NUL character')
        return v


class SequenceBulkUpdateRow(SequenceBulkUpdate):
    """Validation of a bulk update row. The row cannot be submitted if it has an error: not_found, ambiguous,
    name_duplicated, nothing_to_do, the sample flags, or, for template sequences (whose names are unique),
    new_name_exists or new_name_duplicated. For other sequences, these two are warnings."""

    sequence_id: int | None = None
    is_template: bool = False
    # No sequence with this name in the workspace
    not_found: bool
    # Several sequences with this name in the workspace
    ambiguous: bool
    # The same sequence is updated in several rows
    name_duplicated: bool
    # Neither a new name nor a new sample
    nothing_to_do: bool
    # Another sequence of the workspace already has the new name (another template sequence for templates)
    new_name_exists: bool
    # Several rows give the same new name
    new_name_duplicated: bool
    # The new sample UID cannot be used (see validate_sample_uid)
    sample_uid_invalid: bool
    # A sample of the workspace already has the new sample UID
    sample_uid_exists: bool
    # Several rows give the same new sample UID
    sample_uid_duplicated: bool

    @property
    def has_error(self) -> bool:
        return (
            self.not_found
            or self.ambiguous
            or self.name_duplicated
            or self.nothing_to_do
            or self.sample_uid_invalid
            or self.sample_uid_exists
            or self.sample_uid_duplicated
            or (self.is_template and (self.new_name_exists or self.new_name_duplicated))
        )

    @property
    def has_warning(self) -> bool:
        return not self.is_template and (self.new_name_exists or self.new_name_duplicated)


class SequenceBulkUpdateResult(ApiModel):
    renamed: int
    created_samples: int


class PrimerUpdate(ApiModel):
    name: StrippedStr | None = Field(default=None, min_length=1)
    uid: StrippedStr | None = None


class PrimerCreate(ApiModel):
    name: StrippedStr
    uid: StrippedStr | None = None
    sequence: str = Field(min_length=2, max_length=MAX_PRIMER_LENGTH, pattern=r'^[ACGTacgt]+$')


class PrimerBulkSubmission(ApiModel):
    name: StrippedStr
    uid: StrippedStr | None = None
    sequence: str


class PrimerBulkRow(PrimerBulkSubmission):
    sequence_invalid: bool
    name_exists: bool
    sequence_exists: bool
    uid_exists: bool
    name_duplicated: bool
    sequence_duplicated: bool
    uid_duplicated: bool


class PrimerRef(ApiModel):
    id: int
    name: str | None
    sequence: str
    uid: str | None = None
    tags: list[TagRead] = []
    created_at: datetime
    created_by: UserRef


class SequenceSampleWithSequence(ApiModel):
    id: int
    uid: str
    sequence_id: int
    location: str | None = None
    sequence: SequenceRef
    sequencing_files: list[SequencingFileRef] = []
    created_at: datetime
    created_by: UserRef


# --- Line ---
class SequenceInLineRef(ApiModel):
    """Sequence in a line, including the SequenceInLine instance id."""

    id: int
    sequence: SequenceRef


class LineRef(ApiModel):
    id: int
    uid: str
    sequences_in_line: list[SequenceInLineRef]
    parent_ids: list[int]
    tags: list[TagRead]
    created_at: datetime
    created_by: UserRef


class LineCreate(ApiModel):
    uid: StrippedStr
    allele_ids: list[int] = []
    plasmid_ids: list[int] = []
    parent_ids: list[int] = []


class LineCopiesCreate(ApiModel):
    """UIDs of the lines to create as copies of a line, one per UID."""

    uids: list[Annotated[StrippedStr, Field(min_length=1)]] = Field(min_length=1)


class LineUpdate(ApiModel):
    uid: StrippedStr | None = Field(default=None, min_length=1)
    allele_ids: list[int] | None = None
    plasmid_ids: list[int] | None = None
    parent_ids: list[int] | None = None


class LineBulkSubmission(ApiModel):
    uid: StrippedStr
    genotype: list[StrippedStr] = Field(default_factory=list)
    plasmids: list[StrippedStr] = Field(default_factory=list)
    parent_uids: list[StrippedStr] = Field(
        default_factory=list,
        max_length=2,
        description='Up to two parent strain UIDs',
    )

    @field_validator('parent_uids', mode='after')
    @classmethod
    def deduplicate_parent_uids(cls, v: list[StrippedStr]) -> list[StrippedStr]:
        return list(sorted(set(v)))


class LineBulkParentUidFlag(ApiModel):
    uid: str | None
    line_id: int | None = None


class LineBulkSequenceNameFlag(ApiModel):
    name: str
    not_found: bool
    ambiguous: bool
    duplicated: bool
    sequence_id: int | None = None


class LineBulkRow(LineBulkSubmission):
    uid_exists: bool
    uid_duplicated: bool
    genotype_flags: list[LineBulkSequenceNameFlag]
    plasmid_flags: list[LineBulkSequenceNameFlag]
    parent_flags: list[LineBulkParentUidFlag]


def _user_ref(user) -> UserRef | None:
    if user is None:
        return None
    return UserRef(id=user.id, display_name=user.display_name)


def user_with_role_ref(user, role: WorkspaceRole) -> UserWithRoleRef:
    return UserWithRoleRef(id=user.id, display_name=user.display_name, role=role.value)


def sequence_ref(sequence: BaseSequence) -> SequenceRef:
    return SequenceRef(
        id=sequence.id,
        type=sequence.type,
        name=sequence.name,
        sequence_type=sequence.sequence_type,
        tags=[TagRead(id=t.id, name=t.name) for t in sequence.tags],
        sample_uids=sequence.sample_uids,
        seguid=sequence.seguid if isinstance(sequence, Sequence) else None,
        created_at=sequence.created_at,
        created_by=_user_ref(sequence.created_by),
    )


def sequencing_file_ref(sequencing_file: SequencingFile) -> SequencingFileRef:
    return SequencingFileRef(
        id=sequencing_file.id,
        original_name=sequencing_file.original_name,
        sample_uid=sequencing_file.sample_uid,
    )


def sequence_sample_read(sample: SequenceSample) -> SequenceSampleRead:
    return SequenceSampleRead(id=sample.id, uid=sample.uid, sequence_id=sample.sequence_id, location=sample.location)


def sequence_sample_with_sequence(sample: SequenceSample) -> SequenceSampleWithSequence:
    return SequenceSampleWithSequence(
        id=sample.id,
        uid=sample.uid,
        sequence_id=sample.sequence_id,
        location=sample.location,
        sequence=sequence_ref(sample.sequence),
        sequencing_files=[sequencing_file_ref(f) for f in sample.sequencing_files],
        created_at=sample.created_at,
        created_by=_user_ref(sample.created_by),
    )


def primer_ref(primer: Primer) -> PrimerRef:
    return PrimerRef(
        id=primer.id,
        name=primer.name,
        sequence=primer.sequence,
        uid=primer.uid,
        tags=[TagRead(id=t.id, name=t.name) for t in primer.tags],
        created_at=primer.created_at,
        created_by=_user_ref(primer.created_by),
    )


def sequence_in_line_ref(sil: SequenceInLine) -> SequenceInLineRef:
    """Build a SequenceInLineRef from a SequenceInLine ORM instance."""
    seq = sil.sequence
    return SequenceInLineRef(
        id=sil.id,
        sequence=sequence_ref(seq),
    )


def line_ref(line: Line) -> LineRef:
    return LineRef(
        id=line.id,
        uid=line.uid,
        sequences_in_line=[sequence_in_line_ref(sil) for sil in line.sequences_in_line],
        parent_ids=line.parent_ids,
        tags=[TagRead(id=tag.id, name=tag.name) for tag in line.tags],
        created_at=line.created_at,
        created_by=_user_ref(line.created_by),
    )


# --- Export (id-based refs; nested entities live in top-level lists) ---
class ExportSequenceRef(ApiModel):
    id: int
    type: str
    name: str | None
    sequence_type: SequenceType
    tag_ids: list[int] = []
    sample_uids: list[str] = []
    seguid: str | None = None
    created_at: datetime
    created_by_id: int


class ExportPrimerRef(ApiModel):
    id: int
    name: str | None
    sequence: str
    uid: str | None = None
    tag_ids: list[int] = []
    created_at: datetime
    created_by_id: int


class ExportSampleRef(ApiModel):
    id: int
    uid: str
    sequence_id: int
    location: str | None = None
    created_at: datetime
    created_by_id: int


class ExportLineRef(ApiModel):
    id: int
    uid: str
    sequence_ids: list[int]
    parent_ids: list[int]
    tag_ids: list[int]
    created_at: datetime
    created_by_id: int


def export_sequence_ref(sequence: BaseSequence) -> ExportSequenceRef:
    return ExportSequenceRef(
        id=sequence.id,
        type=sequence.type,
        name=sequence.name,
        sequence_type=sequence.sequence_type,
        tag_ids=[t.id for t in sequence.tags],
        sample_uids=sequence.sample_uids,
        seguid=sequence.seguid if isinstance(sequence, Sequence) else None,
        created_at=sequence.created_at,
        created_by_id=sequence.created_by_id,
    )


def export_primer_ref(primer: Primer) -> ExportPrimerRef:
    return ExportPrimerRef(
        id=primer.id,
        name=primer.name,
        sequence=primer.sequence,
        uid=primer.uid,
        tag_ids=[t.id for t in primer.tags],
        created_at=primer.created_at,
        created_by_id=primer.created_by_id,
    )


def export_sample_ref(sample: SequenceSample) -> ExportSampleRef:
    return ExportSampleRef(
        id=sample.id,
        uid=sample.uid,
        sequence_id=sample.sequence_id,
        location=sample.location,
        created_at=sample.created_at,
        created_by_id=sample.created_by_id,
    )


def export_line_ref(line: Line) -> ExportLineRef:
    return ExportLineRef(
        id=line.id,
        uid=line.uid,
        sequence_ids=[sil.sequence_id for sil in line.sequences_in_line],
        parent_ids=line.parent_ids,
        tag_ids=[tag.id for tag in line.tags],
        created_at=line.created_at,
        created_by_id=line.created_by_id,
    )


class WorkspaceExport(ApiModel):
    lines: list[ExportLineRef]
    primers: list[ExportPrimerRef]
    sequences: list[ExportSequenceRef]
    samples: list[ExportSampleRef]
    tags: list[TagRead]
    users: list[UserRef]
    cloning_strategy: opencloning_models.CloningStrategy


class SequenceSearchResult(ApiModel):
    sequence_ref: SequenceRef
    sequence: opencloning_models.TextFileSequence
    shift: int = 0
    reverse_complemented: bool = False


# Maximum number of keys (e.g. SEGUIDs, sample UIDs) that can be looked up in one request
MAX_BULK_LOOKUP = 1000


class SequenceSamplesByUidsQuery(ApiModel):
    uids: list[str] = Field(max_length=MAX_BULK_LOOKUP)


class SequencesBySeguidsQuery(ApiModel):
    seguids: list[str] = Field(max_length=MAX_BULK_LOOKUP)
    without_samples: bool = Field(default=False, description='Only the sequences that have no samples')


class SequenceWithTextFile(ApiModel):
    sequence_ref: SequenceRef
    sequence: opencloning_models.TextFileSequence
    sequencing_files: list[SequencingFileRef]


class SequenceValidationRow(ApiModel):
    file_name: str
    reading_error: bool

    name: str | None = None
    length: int | None = None
    circular: bool | None = None
    seguid: str | None = None
    circularised_seguid: str | None = None

    sequence_exists: bool | None = None
    sequence_circularised_exists: bool | None = None
    name_exists: bool | None = None

    duplicated_seguid: bool | None = None
    duplicated_name: bool | None = None
