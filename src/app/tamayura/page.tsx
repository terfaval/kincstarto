import { loadSharedFreeDefault } from "@/features/tamayura/lib/shared-free-default";
import { loadMeditationAudioMap } from "@/features/audio/lib/audio-loaders";
import { MeditationSpace, loadMeditations } from "@/features/meditations";

export const metadata = {
  title: "Tamayura · Üveggyöngyök",
  description: "Lassú, atmoszférikus meditációs tér",
};

export const dynamic = "force-dynamic";

export default async function MeditationPage() {
  const meditations = await loadMeditations();
  const audioMap = await loadMeditationAudioMap();
  const shared = await loadSharedFreeDefault();
  return (
    <MeditationSpace meditations={meditations} audioMap={audioMap} isAdmin={false} showGuide freeDefault={shared.config} />
  );
}
