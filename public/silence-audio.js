// Runs before the app. A file rather than inline, so the page can refuse every inline script.
// Pre-emptive Audio Silencer Lock
try {
  window.Audio = class { play() { return Promise.resolve(); } pause() {} };
  window.AudioContext = class { constructor() { this.state = 'suspended'; } resume() { return Promise.resolve(); } };
  window.webkitAudioContext = window.AudioContext;
  if (window.HTMLMediaElement) {
    window.HTMLMediaElement.prototype.play = function() { this.muted = true; return Promise.resolve(); };
  }
} catch {
  // Nothing to silence.
}
