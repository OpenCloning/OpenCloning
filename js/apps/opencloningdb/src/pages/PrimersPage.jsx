import React, { useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import {
  CircularProgress,
  Alert,
  Typography,
  Button,
  Switch,
  FormControlLabel,
} from '@mui/material';
import { openCloningDBHttpClient, endpoints, TagMultiSelect } from '@opencloning/opencloningdb';
import { parsePrimersParams, applyPrimersParamsToSearchParams } from '../utils/query_utils';
import SearchBarTextField from '../components/SearchBarTextField';
import { UrlParamsForm, filterFieldSx } from '../components/urlParamsForm';
import TagEntitiesButton from '../components/TagEntitiesButton';
import TopButtonSection from '../components/TopButtonSection';
import AddToCloningButton from '../components/AddToCloningButton';
import BulkUploadPrimersButton from '../components/bulk_upload/BulkUploadPrimersButton';
import PageContainer from '../components/PageContainer';
import ListTableContainer from '../components/ListTableContainer';
import PrimersTable from '../components/PrimersTable';
import useRowSelection from '../hooks/useRowSelection';
import error2String from '@opencloning/utils/error2String';

function PrimerQueryFields({ pendingParams, setPendingParams }) {
  return (
    <>
      <SearchBarTextField
        label="UID"
        placeholder="Search by UID"
        value={pendingParams.uid ?? ''}
        onChange={(value) => setPendingParams((p) => ({ ...p, uid: value }))}
      />
      <SearchBarTextField
        label="Name"
        placeholder="Search by name"
        value={pendingParams.name ?? ''}
        onChange={(value) => setPendingParams((p) => ({ ...p, name: value }))}
      />
      <TagMultiSelect
        allowCreate={false}
        value={pendingParams.tags ?? []}
        onChange={(value) => setPendingParams((p) => ({ ...p, tags: value }))}
        sx={filterFieldSx}
      />
      <SearchBarTextField
        label="Created by"
        placeholder="Search by user name"
        value={pendingParams.created_by ?? ''}
        onChange={(value) => setPendingParams((p) => ({ ...p, created_by: value }))}
      />
      <FormControlLabel
        control={
          <Switch
            checked={pendingParams.has_uid ?? false}
            onChange={() => setPendingParams((p) => ({ ...p, has_uid: !p.has_uid }))}
          />
        }
        label="With UID"
        labelPlacement="top"
      />
      <Button variant="contained" color="primary" type="submit">
        Search
      </Button>
    </>
  );
}

function PrimersPage() {
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [searchParams] = useSearchParams();


  const filters = useMemo(
    () => parsePrimersParams(searchParams),
    [searchParams],
  );

  const { data, isLoading, error } = useQuery({
    queryKey: ['primers', { page: page + 1, size: rowsPerPage, ...filters }],
    queryFn: async () => {
      const { data: res } = await openCloningDBHttpClient.get(endpoints.primers, {
        params: {
          page: page + 1,
          size: rowsPerPage,
          ...filters,
        },
      });
      return res;
    },
    placeholderData: keepPreviousData,
  });

  const items = data?.items ?? [];
  const orderedIds = useMemo(() => items.map((item) => item.id), [items]);
  const { selectedIds, toggleRow, clearSelection } = useRowSelection(orderedIds);

  const selectedPrimers = items.filter((primer) => selectedIds.has(primer.id));

  if (isLoading && !data) return <CircularProgress />;
  if (error) return <Alert severity="error">{error2String(error)}</Alert>;

  return (
    <PageContainer data-testid="primers-page">
      <Typography variant="h5" sx={{ mb: 2 }}>
        Primers
      </Typography>
      <UrlParamsForm
        parse={parsePrimersParams}
        applyToSearchParams={applyPrimersParamsToSearchParams}
        component={PrimerQueryFields}
      />
      <TopButtonSection>
        <BulkUploadPrimersButton />
        <TagEntitiesButton
          selectedEntities={selectedPrimers}
          entityType="input_entities"
          label="Primers"
          onSuccess={clearSelection}
        />
        <AddToCloningButton selectedEntities={selectedPrimers} entityType="primer">
          Add to Design Tab
        </AddToCloningButton>
      </TopButtonSection>
      <ListTableContainer total={data?.total ?? 0} {...{ page, setPage, rowsPerPage, setRowsPerPage, filters }} itemsName="primers">
        <PrimersTable
          primers={items}
          showCreatedBy
          showCreatedAt
          withCheckbox={true}
          selectedIds={selectedIds}
          toggleRow={toggleRow}
        />
      </ListTableContainer>
    </PageContainer>
  );
}

export default PrimersPage;
