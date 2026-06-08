import { storageService } from '../services/storageService.js';

const SOUND_PATHS = {
  correct: '/assets/sounds/correct.mp3',
  wrong: '/assets/sounds/wrong.mp3',
  success: '/assets/sounds/success.mp3',
};

function resolveAssetUrl(path) {
  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}${path.replace(/^\/+/, '')}`;
}

export function getSoundPreference() {
  return storageService.getSettings().soundEnabled;
}

export function setSoundPreference(enabled) {
  storageService.saveSettings({ soundEnabled: enabled });
}

function playSound(kind) {
  if (!getSoundPreference()) {
    return;
  }

  try {
    const audio = new Audio(resolveAssetUrl(SOUND_PATHS[kind]));
    audio.volume = 0.28;
    audio.play().catch(() => {
      // Missing files, autoplay restrictions or unsupported audio should never break study flow.
    });
  } catch {
    // Audio is optional and intentionally non-blocking.
  }
}

export function playCorrectSound() {
  playSound('correct');
}

export function playWrongSound() {
  playSound('wrong');
}

export function playSuccessSound() {
  playSound('success');
}
