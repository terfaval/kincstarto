/** Source consistency checks shared by the read-only native adapters and isolated tests. */
export async function verifyShioriRegistrySnapshot(beforeEtag, readRegistry, NotInitialized) {
  try {
    const current = await readRegistry();
    if (beforeEtag === null || current.etag !== beforeEtag)
      throw new Error('Shiori cover registry changed during export');
  } catch (error) {
    if (!(error instanceof NotInitialized) || beforeEtag !== null) throw error;
  }
}

export function verifyYasuragiDraftSnapshot(before, after) {
  const normalize = rows => rows.map(row => ({ draftId: row.draftId, sha256: row.sha256 }))
    .sort((a, b) => a.draftId.localeCompare(b.draftId));
  if (JSON.stringify(normalize(before)) !== JSON.stringify(normalize(after)))
    throw new Error('Yasuragi drafts changed during export');
}
