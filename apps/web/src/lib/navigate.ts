/**
 * A full page load, used whenever the session changes. It drops everything Next has cached in the
 * browser, so nothing rendered for the previous session can be shown again.
 */
export function navigate(path: string): void {
  window.location.assign(path);
}
