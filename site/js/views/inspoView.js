// Inspo library: the posts the team saved in the Instagram chat. The library is its own page
// on this Mac (site/private/inspo, never in git), shown here in a frame.
const ON_THIS_MAC = /^(localhost|127\.0\.0\.1)$/;

export function inspo() {
  return '<div id="inspo-slot"><p class="muted">Opening the library…</p></div>';
}

inspo.mount = async () => {
  const slot = document.getElementById('inspo-slot');
  if (!slot) return;
  const there = ON_THIS_MAC.test(location.hostname) && await fetch('private/inspo/index.html', { method: 'HEAD' }).then((r) => r.ok, () => false);
  slot.innerHTML = there
    ? '<iframe class="inspo-frame" src="private/inspo/index.html" title="Inspo library" allow="clipboard-write"></iframe>'
    : '<div class="empty">The inspo library opens only on the Mac that holds it. The saved posts belong to other people, so they are not put online.</div>';
};
