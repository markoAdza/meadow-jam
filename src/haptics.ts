/**
 * Light haptic taps.
 * - Android: navigator.vibrate.
 * - iPhone (iOS 18+ Safari / home-screen apps): there is no vibration API, but toggling a
 *   native `<input type="checkbox" switch>` plays the system haptic. Must run inside a user gesture.
 */
let enabled = true;

export function setHaptics(on: boolean): void {
  enabled = on;
}

export function hapticTap(): void {
  if (!enabled) return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(8);
      return;
    }
    const label = document.createElement('label');
    label.ariaHidden = 'true';
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    label.appendChild(input);
    document.head.appendChild(label);
    label.click();
    label.remove();
  } catch {
    /* haptics are a nicety; never break the game for them */
  }
}
