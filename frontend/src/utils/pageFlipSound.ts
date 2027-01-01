const PAGE_FLIP_SOUND_URL = "/sounds/page-flip.ogg";

let preloadedAudio: HTMLAudioElement | null = null;

function getTemplateAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") {
    return null;
  }
  if (!preloadedAudio) {
    preloadedAudio = new Audio(PAGE_FLIP_SOUND_URL);
    preloadedAudio.preload = "auto";
    preloadedAudio.volume = 0.7;
  }
  return preloadedAudio;
}

/**
 * Play a real recorded hardcover book page-turn sound.
 */
export function playPageFlipSound(): void {
  try {
    const template = getTemplateAudio();
    if (!template) return;

    // Clone node so rapid consecutive page flips play cleanly without cutting off
    const instance = template.cloneNode(true) as HTMLAudioElement;
    instance.volume = 0.7;
    void instance.play().catch(() => {
      // Ignore autoplay restrictions
    });
  } catch {
    // Ignore audio errors in restricted environments
  }
}
