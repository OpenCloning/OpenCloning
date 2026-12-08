import { openCloningDBHttpClient, endpoints } from '@opencloning/opencloningdb';
import { sampleUidError } from './sample_uid';

/**
 * The sample whose UID is uid (case-insensitive), with its sequence and files, or null if there is none.
 * config is passed to the request (e.g. a timeout).
 */
export async function fetchSampleByUid(uid, config = {}) {
  // No sample can have an invalid UID, and the request would go to another route (e.g. 'S1/sequencing_files')
  if (sampleUidError(uid)) {
    return null;
  }
  try {
    const { data } = await openCloningDBHttpClient.get(endpoints.sequenceSample(uid), config);
    return data;
  } catch (e) {
    if (e.response?.status === 404) {
      return null;
    }
    throw e;
  }
}

/**
 * The samples whose UID is one of uids (case-insensitive), with their sequence and files, in one request: a Map
 * from the UID in lowercase to the sample. Invalid UIDs are not looked up, as no sample can have them.
 * config is passed to the request (e.g. a timeout).
 */
export async function fetchSamplesByUids(uids, config = {}) {
  const validUids = [...new Set(uids.filter((uid) => !sampleUidError(uid)))];
  if (validUids.length === 0) {
    return new Map();
  }
  const { data } = await openCloningDBHttpClient.post(endpoints.sequenceSamplesByUids, { uids: validUids }, config);
  return new Map(data.map((sample) => [sample.uid.toLowerCase(), sample]));
}

/**
 * Query of the samples of the workspace whose UID contains uid (case-insensitive), with their sequence and files.
 * Only the first page of the search is returned, but the sample whose UID is exactly uid is always included if it
 * exists.
 */
export const sampleSearchQuery = (uid) => ({
  queryKey: ['sequence_samples', { uid }],
  queryFn: async () => {
    const { data } = await openCloningDBHttpClient.get(endpoints.sequenceSamples, { params: { uid } });
    const hasExact = data.items.some((sample) => sample.uid.toLowerCase() === uid.toLowerCase());
    if (hasExact || data.total <= data.items.length) {
      return data.items;
    }
    const exact = await fetchSampleByUid(uid);
    return exact ? [exact, ...data.items] : data.items;
  },
});
