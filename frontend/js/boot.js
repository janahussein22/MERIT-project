window.addEventListener('hashchange', router);
window.addEventListener('load', async () => {
  if (getToken()) { try { await refreshUser(); } catch { /* api() handles expired sessions */ } }
  router();
});
// Pick up permission or billing changes made by someone else when the tab regains focus.
window.addEventListener('focus', async () => {
  if (!getToken()) return;
  try { await refreshUser(); } catch { return; }
  if (/^#\/company\/(plan|team)/.test(location.hash)) refresh();
});
