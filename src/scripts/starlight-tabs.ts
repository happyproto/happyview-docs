// Starlight's Tabs keep every synced set they have seen in a static list, which
// holds a swapped-out page in memory. Cutting the old sets loose after the swap
// leaves only the sets themselves behind.
let outgoing: Element[] = [];

document.addEventListener('astro:before-swap', () => {
  outgoing = [...document.querySelectorAll('starlight-tabs[data-sync-key]')];
});

document.addEventListener('astro:after-swap', () => {
  for (const tabs of outgoing) tabs.remove();
  outgoing = [];
});
