import { createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileWorkspace } from '../src/lib/kclWorkspace.ts';
import { kclOwnerAdoptionReceiptKey, planKclOwnerAdoption, readKclOwnerAdoption } from '../src/lib/kclOwnerAdoption.ts';

const [action, root, original, backup, approvedSha, keyPath] = process.argv.slice(2);
if (!['inspect', 'approve'].includes(action) || !root || !original || !backup ||
    (action === 'approve' && (!approvedSha || !keyPath)) || (action === 'inspect' && (approvedSha || keyPath))) {
  process.stderr.write('Usage: kcl-owner-adoption.mjs <inspect|approve> <workspace> <original-partial-backup> <workspace-backup> [approved-plan-sha] [independent-private-key]\n');
  process.exitCode = 2;
} else {
  try {
    if (process.env.NODE_ENV === 'production' || process.env.KCL_LOCAL_MODE !== '1' || process.env.KCL_WORKSPACE_DIR !== root)
      throw new Error('Explicit local workspace required');
    const result = await planKclOwnerAdoption(root, original, backup);
    if (action === 'inspect') {
      process.stdout.write(`${JSON.stringify({ ...result, plan: result.plan }, null, 2)}\n`);
    } else {
      if (approvedSha !== result.planSha || process.env.KCL_OWNER_ADOPTION_ACK !== `OWNER_APPROVED_${approvedSha}`)
        throw new Error('Exact owner-approved plan SHA and acknowledgement required');
      if (!isAbsolute(keyPath)) throw new Error('Private signing key must be outside Git');
      const rel = relative(resolve(process.cwd()), resolve(keyPath));
      if (!rel || rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
        throw new Error('Private signing key must be outside Git');
      const privateKey = createPrivateKey(await readFile(keyPath));
      const configured = process.env.KCL_OWNER_ADOPTION_PUBLIC_KEY;
      if (!configured || createPublicKey(privateKey).export({ type: 'spki', format: 'pem' }).trim() !== configured.trim())
        throw new Error('Independent adoption signing key does not match configured public key');
      process.env.KCL_OWNER_ADOPTION_REPORT_SHA = result.plan.originalReportSha;
      process.env.KCL_OWNER_ADOPTION_BACKUP_SHA = result.plan.workspaceBackupSha;
      const receipt = { format: 'kcl.owner-adoption.v1', plan: result.plan, planSha: result.planSha,
        signature: sign(null, Buffer.from(result.planSha), privateKey).toString('base64'), approvedAt: new Date().toISOString() };
      const workspace = fileWorkspace(root);
      await workspace.create(kclOwnerAdoptionReceiptKey, Buffer.from(`${JSON.stringify(receipt, null, 2)}\n`));
      if (!(await readKclOwnerAdoption(root))) throw new Error('Adoption receipt readback failed; stop and inspect before retry');
      process.stdout.write(`Owner adoption receipt verified: ${result.planSha}\n`);
    }
  } catch (error) {
    process.stderr.write(`Owner adoption failed: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
