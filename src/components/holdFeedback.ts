export function showHoldFeedback(target: HTMLElement | null, progress: number, highlight = false): void {
  if (!target) return;
  if (progress > 0) {
    target.toggleAttribute('data-hold-progress', true);
    target.style.setProperty('--hold-progress', `${progress}turn`);
  } else if (target.style.getPropertyValue('--hold-progress')) {
    target.style.removeProperty('--hold-progress');
    target.removeAttribute('data-hold-progress');
  }
  target.toggleAttribute('data-hold-highlight', highlight);
}
