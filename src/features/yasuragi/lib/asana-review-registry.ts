import type { Pose } from "@/lib/yogiKnowledgeSchema";
import { randomUUID } from "node:crypto";
import { parseHistoricalDraft, QA_REGISTRY_MAX_BYTES, type ReviewRegistry } from "./asana-review-persistence.ts";
import { parseReviewDraft, reviewRows, type ReviewDraft } from "./asana-review-workspace.ts";
import type { RegistryBackend } from "./pose-family-registry.ts";
export class ReviewRegistryConflict extends Error {}
export class ReviewRegistryInputError extends Error {}
const FORMAT="yasuragi.asana-review.registry.v1";
const bounded=(raw:string)=>{if(Buffer.byteLength(raw,"utf8")>QA_REGISTRY_MAX_BYTES)throw new Error("Túlméretezett QA-tároló.");return raw;};
type Catalogue = {poses:Pose[];revision:string};
export async function getReviewRegistry(backend:RegistryBackend):Promise<ReviewRegistry> {
  const stored=await backend.read(); if(!stored)return {version:null,savedAt:null,draft:null};
  const value=JSON.parse(bounded(stored.raw));
  if(value?.format!==FORMAT||typeof value.saveId!=="string"||typeof value.savedAt!=="string"||!Number.isFinite(Date.parse(value.savedAt))||!stored.version)throw new Error("Sérült QA-tároló.");
  return {version:stored.version,savedAt:value.savedAt,draft:parseHistoricalDraft(value.draft)};
}
export async function saveReviewRegistry(backend:RegistryBackend, value:unknown, readCatalogue:()=>Promise<Catalogue>):Promise<ReviewRegistry> {
  if(!value||typeof value!=="object"||Array.isArray(value))throw new ReviewRegistryInputError("Érvénytelen mentés.");
  const input=value as Record<string,unknown>;
  if(Object.keys(input).sort().join("|")!=="draft|expectedVersion"||!(input.expectedVersion===null||typeof input.expectedVersion==="string"&&input.expectedVersion.length>0&&input.expectedVersion.length<=512))throw new ReviewRegistryInputError("Érvénytelen mentési revízió.");
  const previous=await getReviewRegistry(backend);
  if(previous.version!==input.expectedVersion)throw new ReviewRegistryConflict("A QA-tervezet közben megváltozott. Mentsd le a helyi jegyzeteket és töltsd újra a nézetet.");
  const start=await readCatalogue(); let draft:ReviewDraft;
  try {const historical=parseHistoricalDraft(input.draft);if(historical.catalogueRevision!==start.revision)throw new ReviewRegistryConflict("A katalógus megváltozott.");draft=parseReviewDraft(historical,start.revision,reviewRows(start.poses));}
  catch(cause){if(cause instanceof ReviewRegistryConflict)throw cause;throw new ReviewRegistryInputError(cause instanceof Error?cause.message:"Érvénytelen QA-tervezet.");}
  const end=await readCatalogue();if(end.revision!==start.revision||JSON.stringify(end.poses)!==JSON.stringify(start.poses))throw new ReviewRegistryConflict("A katalógus mentés közben megváltozott.");
  const savedAt=new Date().toISOString();
  const raw=JSON.stringify({format:FORMAT,saveId:randomUUID(),savedAt,draft});
  if(Buffer.byteLength(raw,"utf8")>QA_REGISTRY_MAX_BYTES)throw new ReviewRegistryInputError("A QA-tervezet túl nagy.");
  const version=await backend.compareAndSwap(raw,previous.version);
  const saved=await backend.read();if(!saved||saved.version!==version||saved.raw!==raw)throw new Error("A QA-mentés visszaolvasása eltér.");
  return {version,savedAt,draft};
}
