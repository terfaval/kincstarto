import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { freezeKclCandidate, type KclModule, type KclModuleProjection } from "@/lib/kclReleaseCandidate";
import { persistKclReleaseJournal, readKclReleaseJournal } from "@/lib/kclReleaseJournal";
import { reviewKclShiori } from "@/lib/kclShioriProjection";
import { projectKclKaori } from "@/lib/kclKaoriProjection";
import { projectKclYasuragi } from "@/lib/kclYasuragiProjection";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const run = promisify(execFile);
const sha = /^[a-f0-9]{64}$/;
const moduleNames: readonly KclModule[] = ["shiori", "yasuragi", "kaori"];
const reply = (value: unknown, status = 200) => NextResponse.json(value, { status,
  headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });

async function selectedProjections(root: string, selected: KclModule[]): Promise<KclModuleProjection[]> {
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

/** Read persisted state after restart without exposing frozen content or remote credentials. */
export async function GET(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  const root = kclLocalRoot(); if (!root) return reply({ error: "Local KCL mode required" }, 403);
  const candidateSha = new URL(request.url).searchParams.get("candidateSha");
  if (!candidateSha || !sha.test(candidateSha)) return reply({ error: "Invalid candidate ID" }, 400);
  try {
    const journal = await readKclReleaseJournal(root, candidateSha, process.cwd());
    return reply({ candidateSha, state: journal.state, createdAt: journal.createdAt,
      modules: journal.candidate.modules, branch: journal.candidate.branch, head: journal.candidate.head,
      files: journal.candidate.files, removed: journal.candidate.removed,
      rollbackOf: journal.rollbackOf ?? null, commit: journal.commit ?? null, recoveryReason: journal.recoveryReason ?? null,
      gitAvailable: process.env.KCL_RELEASE_GIT_ENABLED === "1" &&
        process.env.KCL_RELEASE_APPROVED_REMOTE === journal.remoteUrl &&
        process.env.KCL_RELEASE_APPROVED_BRANCH === journal.candidate.branch });
  } catch { return reply({ error: "Frozen candidate is missing or inconsistent" }, 409); }
}

/** Explicit durable freeze. The preview GET and this route never write repo files or Git index. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  const root = kclLocalRoot(); if (!root) return reply({ error: "Local KCL mode required" }, 403);
  if (Number(request.headers.get("content-length") ?? 0) > 2_000) return reply({ error: "Request too large" }, 413);
  if (request.headers.get("X-KCL-Release-Confirmed") !== "freeze") return reply({ error: "Explicit freeze confirmation required" }, 400);
  let input: Record<string, unknown>;
  try {
    const body = await request.text();
    if (Buffer.byteLength(body, "utf8") > 2_000) return reply({ error: "Request too large" }, 413);
    input = JSON.parse(body) as Record<string, unknown>;
  } catch { return reply({ error: "Invalid request" }, 400); }
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).sort().join("|") !== "expectedCandidateSha|modules" ||
      !Array.isArray(input.modules) || !input.modules.length ||
      input.modules.some(module => !moduleNames.includes(module as KclModule)) ||
      new Set(input.modules).size !== input.modules.length ||
      typeof input.expectedCandidateSha !== "string" || !sha.test(input.expectedCandidateSha))
    return reply({ error: "Invalid module selection or candidate ID" }, 400);
  try {
    const repo = process.cwd();
    const projections = await selectedProjections(root, input.modules as KclModule[]);
    const frozen = await freezeKclCandidate(repo, projections);
    if (input.expectedCandidateSha !== frozen.candidateSha) return reply({ error: "Release preview is stale" }, 409);
    const { stdout } = await run("git", ["-C", repo, "remote", "get-url", "origin"], { encoding: "utf8", timeout: 15_000 });
    const journal = await persistKclReleaseJournal(root, repo, projections, { remoteUrl: stdout.trim() });
    return reply({ candidateSha: journal.candidate.candidateSha, state: journal.state,
      modules: journal.candidate.modules, createdAt: journal.createdAt }, 201);
  } catch { return reply({ error: "Release source, Git base or provenance is not ready" }, 409); }
}
