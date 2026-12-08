async function openWorkshop() {
  const session = await fetch('./gm-session', { cache: 'no-store', redirect: 'error' });
  if (session.status !== 204 || session.headers.get('X-Hollow-Lantern-Session') !== 'active') return;
  await import('./gm.mjs');
  document.querySelector('#gm-unavailable').hidden = true;
  document.querySelector('#gm-workspace').hidden = false;
}

openWorkshop().catch(() => {
  // Keep the workshop hidden if the session check or editor fails to load.
});
