import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { readKclReleaseJournal } from "@/lib/kclReleaseJournal";
import { type KclModule, type KclModuleProjection } from "@/lib/kclReleaseCandidate";
import { reviewKclShiori } from "@/lib/kclShioriProjection";
import { projectKclKaori } from "@/lib/kclKaoriProjection";
import { projectKclYasuragi } from "@/lib/kclYasuragiProjection";
import { prepareKclRollback, readKclRollbackProjections } from "@/lib/kclReleaseRollback";
import { commitKclRelease, recoverKclRelease, pushKclRelease, reconcileKclPush } from "@/lib/kclReleaseTransaction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const sha = /^[a-f0-9]{64}$/;
const oid = /^[a-f0-9]{40,64}$/;
const moduleNames: readonly KclModule[] = ["shiori", "yasuragi", "kaori"];
const actions = ["commit", "recover", "push", "reconcile", "prepare-rollback"] as const;
const reply = (value: unknown, status = 200) => NextResponse.json(value, { status,
  headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });

async function currentProjections(root: string, selected: readonly KclModule[]): Promise<KclModuleProjection[]> {
  const projections: KclModuleProjection[] = [];
  for (const module of selected) {
    if (module === "shiori") {
      const review = await reviewKclShiori(root);
      if (!review.candidate?.readyForRelease || review.blocked) throw new Error("Shiori release gate is closed");
      projections.push({ module, readyForRelease: true, acceptedSha: review.acceptedSha, files: review.candidate.files });
    } else if (module === "kaori") {
      const projection = await projectKclKaori(root);
      if (!projection.readyForRelease) throw new Error("Kaori release gate is closed");
      projections.push(projection);
    } else {
      const projection = await projectKclYasuragi();
      if (!projection.readyForRelease) throw new Error("Yasuragi release gate is closed");
      projections.push(projection);
    }
  }
  return projections;
}

/** Git operations are opt-in, authenticated, same-origin and individually confirmed. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  const root = kclLocalRoot(); if (!root || process.env.KCL_RELEASE_GIT_ENABLED !== "1")
    return reply({ error: "Local release Git operations are disabled" }, 403);
  const approvedRemote = process.env.KCL_RELEASE_APPROVED_REMOTE;
  const approvedBranch = process.env.KCL_RELEASE_APPROVED_BRANCH;
  if (!approvedRemote || !approvedBranch || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(approvedBranch) || approvedBranch.includes(".."))
    return reply({ error: "Approved release remote and branch are required" }, 403);
  if (Number(request.headers.get("content-length") ?? 0) > 2_000) return reply({ error: "Request too large" }, 413);
  let input: Record<string, unknown>;
  try {
    const body = await request.text();
    if (Buffer.byteLength(body, "utf8") > 2_000) return reply({ error: "Request too large" }, 413);
    input = JSON.parse(body) as Record<string, unknown>;
  } catch { return reply({ error: "Invalid request" }, 400); }
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      !actions.includes(input.action as typeof actions[number]) ||
      !sha.test(String(input.candidateSha)) ||
      request.headers.get("X-KCL-Release-Confirmed") !== input.action)
    return reply({ error: "Explicit action confirmation required" }, 400);
  const action = input.action as typeof actions[number];
  const expectedKeys = action === "prepare-rollback" ? "action|candidateSha|expectedCommit|modules" :
    action === "push" || action === "commit" ? "action|candidateSha|expectedCommit" : "action|candidateSha";
  if (Object.keys(input).sort().join("|") !== expectedKeys) return reply({ error: "Invalid release action fields" }, 400);
  if ((action === "push" || action === "commit" || action === "prepare-rollback") && !oid.test(String(input.expectedCommit)))
    return reply({ error: "Expected Git commit required" }, 400);
  const repo = process.cwd(), candidateSha = input.candidateSha as string;
  try {
    if (action === "prepare-rollback") {
      if (!Array.isArray(input.modules) || !input.modules.length ||
          input.modules.some(module => !moduleNames.includes(module as KclModule)) ||
          new Set(input.modules).size !== input.modules.length) return reply({ error: "Invalid rollback modules" }, 400);
      const source = await readKclReleaseJournal(root, candidateSha, repo);
      if (source.remoteUrl !== approvedRemote || source.candidate.branch !== approvedBranch)
        return reply({ error: "Release target differs from approved target" }, 403);
      if (source.commit !== input.expectedCommit) return reply({ error: "Rollback source changed" }, 409);
      const prepared = await prepareKclRollback(root, repo, candidateSha, input.modules as KclModule[]);
      return reply({ candidateSha: prepared.journal.candidate.candidateSha, state: prepared.journal.state,
        modules: prepared.journal.candidate.modules, rollbackOf: candidateSha }, 201);
    }
    const journal = await readKclReleaseJournal(root, candidateSha, repo);
    if (journal.remoteUrl !== approvedRemote || journal.candidate.branch !== approvedBranch)
      return reply({ error: "Release target differs from approved target" }, 403);
    if (action === "commit") {
      if (journal.candidate.head !== input.expectedCommit) return reply({ error: "Git base changed" }, 409);
      const project = journal.rollbackOf
        ? () => readKclRollbackProjections(root, repo, journal.rollbackOf!, journal.candidate.modules)
        : () => currentProjections(root, journal.candidate.modules);
      const result = await commitKclRelease(root, repo, candidateSha, journal.remoteUrl!, project, true);
      return reply({ candidateSha, ...result });
    }
    if (action === "recover") return reply({ candidateSha, ...(await recoverKclRelease(root, repo, candidateSha, true)) });
    if (action === "push") {
      if (journal.commit !== input.expectedCommit) return reply({ error: "Commit changed" }, 409);
      return reply({ candidateSha, ...(await pushKclRelease(root, repo, candidateSha, true)) });
    }
    return reply({ candidateSha, ...(await reconcileKclPush(root, repo, candidateSha)) });
  } catch {
    return reply({ error: "Release action failed or outcome is uncertain; reload the journal before any retry" }, 409);
  }
}
