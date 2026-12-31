/**
 * Mark a local-import job as delivered after its strategy was successfully
 * applied to the cloning canvas.
 */
export async function ackLocalImport(httpClient, token) {
  await httpClient.post(`local_import/ack/${encodeURIComponent(token)}`);
}
