import { join } from "node:path";
import { isBlobEnabled, readJsonStore, writeJsonStore } from "./jsonStore";
import { normalizeSlug } from "./slug";
import type { Anatomy, KnowledgeCard, Pose } from "./yogiKnowledgeSchema";
import { normalizePoseProps } from "./yogiPropCatalog";
import { applyPoseOverrides } from "./yogiPoseOverrides";
import { readLegacyYogiPoseBlobSnapshot, readYogiPoseBlobSnapshot, commitYogiPoseBlobSnapshot } from "./yogiPoseRevisionStore";
import { readLocalPoseSnapshot, commitLocalPoseSnapshot } from "./yogiPoseConcurrency";
import { kclLocalRoot, kclSourceMode } from "./kclWorkspace";
import { readKclPoseCatalogue, saveKclPoseCatalogue } from "./kclYasuragiCatalogue";
import { readRepoKclPoseCatalogue } from "./kclYasuragiPoseRepo";

export type YogiCollectionKey = "poses" | "anatomy" | "knowledge_cards";

type CollectionConfig = {
  blobPath: string;
  filePath: string;
};

const BASE_DIR = join(process.cwd(), "data", "yogi");

const COLLECTIONS: Record<YogiCollectionKey, CollectionConfig> = {
  poses: {
    blobPath: "yogi/poses.json",
    filePath: join(BASE_DIR, "poses.json"),
  },
  anatomy: {
    blobPath: "yogi/anatomy.json",
    filePath: join(BASE_DIR, "anatomy.json"),
  },
  knowledge_cards: {
    blobPath: "yogi/knowledge-cards.json",
    filePath: join(BASE_DIR, "knowledge-cards.json"),
  },
};

export type YogiKnowledgeStore = {
  readCollection<T>(key: YogiCollectionKey, fallback: T[]): Promise<T[]>;
  writeCollection<T>(key: YogiCollectionKey, items: T[]): Promise<void>;
  listPoses(): Promise<Pose[]>;
  readPoseSnapshot(): Promise<{ poses: Pose[]; revision: string }>;
  readRawPoseSnapshot(): Promise<{ poses: Pose[]; revision: string }>;
  listAnatomy(): Promise<Anatomy[]>;
  listKnowledgeCards(): Promise<KnowledgeCard[]>;
  savePoses(items: Pose[], expectedRevision: string): Promise<string>;
  saveAnatomy(items: Anatomy[]): Promise<void>;
  saveKnowledgeCards(items: KnowledgeCard[]): Promise<void>;
};

function createJsonStore(): YogiKnowledgeStore {
  async function readCollection<T>(key: YogiCollectionKey, fallback: T[]): Promise<T[]> {
    if (key === "poses" && kclLocalRoot()) return (await readRawPoseSnapshot()).poses as T[];
    if (key === "poses" && kclSourceMode("yasuragi") === "repo") return (await readRepoKclPoseCatalogue()).poses as T[];
    const config = COLLECTIONS[key];
    const parsed = await readJsonStore<T[]>({
      blobPath: config.blobPath,
      filePath: config.filePath,
      fallbackValue: fallback,
    });
    return Array.isArray(parsed) ? parsed : fallback;
  }

  async function writeCollection<T>(key: YogiCollectionKey, items: T[]) {
    if (key === "poses") throw new Error("Use savePoses with an expected revision for catalogue changes");
    const config = COLLECTIONS[key];
    await writeJsonStore(
      {
        blobPath: config.blobPath,
        filePath: config.filePath,
      },
      items
    );
  }

  async function readRawPoseSnapshot(): Promise<{ poses: Pose[]; revision: string }> {
    if (kclLocalRoot()) {
      const local = await readKclPoseCatalogue();
      if (!local) throw new Error("KCL pose catalogue missing");
      return { poses: local.poses, revision: local.sha };
    }
    if (kclSourceMode("yasuragi") === "repo") return readRepoKclPoseCatalogue();
    if (isBlobEnabled()) {
      const headSnapshot = await readYogiPoseBlobSnapshot();
      if (headSnapshot) return headSnapshot;
      return readLegacyYogiPoseBlobSnapshot();
    }
    return readLocalPoseSnapshot(COLLECTIONS.poses.filePath);
  }

  async function readPoseSnapshot(): Promise<{ poses: Pose[]; revision: string }> {
    const snapshot = await readRawPoseSnapshot();
    if (kclLocalRoot() || kclSourceMode("yasuragi") === "repo") return snapshot;
    const overridden = await applyPoseOverrides(snapshot.poses);
    return {
      revision: snapshot.revision,
      poses: overridden.map((pose) => ({ ...pose, props: normalizePoseProps(pose.props) })),
    };
  }

  return {
    readCollection,
    writeCollection,
    readPoseSnapshot,
    readRawPoseSnapshot,
    listPoses: async () => (await readPoseSnapshot()).poses,
    listAnatomy: () => readCollection<Anatomy>("anatomy", []),
    listKnowledgeCards: () => readCollection<KnowledgeCard>("knowledge_cards", []),
    savePoses: async (items, expectedRevision) => {
      if (kclLocalRoot()) return (await saveKclPoseCatalogue(expectedRevision, items)).sha;
      if (kclSourceMode("yasuragi") === "repo") throw new Error("Repo pose catalogue is read-only");
      if (process.env.NODE_ENV === "production" && !isBlobEnabled()) {
        throw new Error("Durable pose storage is unavailable in production");
      }
      if (isBlobEnabled()) {
        // Legacy content is used only to initialize the CAS head on the first write.
        const legacy = expectedRevision.startsWith("legacy:")
          ? (await readRawPoseSnapshot()).poses
          : [];
        return commitYogiPoseBlobSnapshot(items, expectedRevision, legacy);
      }
      return commitLocalPoseSnapshot(COLLECTIONS.poses.filePath, items, expectedRevision);
    },
    saveAnatomy: (items) => writeCollection<Anatomy>("anatomy", items),
    saveKnowledgeCards: (items) => writeCollection<KnowledgeCard>("knowledge_cards", items),
  };
}

export function getYogiKnowledgeStore() {
  return createJsonStore();
}

export function createYogiId(prefix: "pose" | "anat" | "card", slug: string) {
  return `${prefix}_${slug}`;
}

export { normalizeSlug };
