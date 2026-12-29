// Line icons: 1.5 px strokes in the current colour. No icon font, no emoji.
const svg = (body: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ten = `<text x="12" y="15.2" font-size="6.6" text-anchor="middle" fill="currentColor" stroke="none" font-family="Instrument Sans Variable, sans-serif">10</text>`;

export const ICON = {
  watch: svg(`<rect x="2.5" y="4" width="19" height="13" rx="1.5"/><path d="M8 21h8M12 17v4"/><path d="M10.5 8.2v5.6l4.6-2.8z"/>`),
  read: svg(`<path d="M10 7C8.3 5.8 6 5.5 3.5 5.8v12c2.5-.3 4.8 0 6.5 1.2 1.7-1.2 4-1.5 6.5-1.2"/><path d="M10 7v12"/><path d="M17.5 8.5a3.5 3.5 0 0 1 0 5M20 6.5a6.5 6.5 0 0 1 0 9"/>`),
  credits: svg(`<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.01" />`),
  ask: svg(`<path d="M14.5 6.5V5a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1H6v2.6L8.6 12"/><path d="M10 8.5h9.5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H18v2.8l-3.2-2.8H10a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1z"/><path d="M12.5 12.5h.01M15.25 12.5h.01M18 12.5h.01" stroke-width="2.2"/>`),
  shelf: svg(`<path d="M4 4.5h3.5v15H4zM9.5 4.5H13v15H9.5zM15 5.6l3.3-.9 3.7 14-3.3.9z"/><path d="M3 19.5h18"/>`),
  contents: svg(`<path d="M8 6.5h12M8 12h12M8 17.5h12"/><path d="M4 6.5h.01M4 12h.01M4 17.5h.01" stroke-width="2.4"/>`),
  plus: svg(`<path d="M12 5v14M5 12h14"/>`),
  link: svg(`<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>`),
  close: svg(`<path d="M6 6l12 12M18 6 6 18"/>`),
  down: svg(`<path d="M6 9.5l6 6 6-6"/>`),
  play: svg(`<path d="M8 5.5v13l10.5-6.5z"/>`),
  pause: svg(`<path d="M8.5 5.5v13M15.5 5.5v13"/>`),
  back: svg(`<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 3.5v3.7h3.7"/>${ten}`),
  fwd: svg(`<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 3.5v3.7h-3.7"/>${ten}`),
  captions: svg(`<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M10.5 10.3a2.2 2.2 0 1 0 0 3.4M17 10.3a2.2 2.2 0 1 0 0 3.4"/>`),
  full: svg(`<path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15"/>`),
  drive: svg(`<path d="M7 17.5a4.5 4.5 0 0 1-.6-8.96A5.5 5.5 0 0 1 17 9.6a4 4 0 0 1 .5 7.9z"/><path d="M12 16.5v-5M9.8 13.4 12 11.2l2.2 2.2"/>`),
};

/** Put an icon inside every element that asks for one with data-icon="name". */
export function paintIcons(root: ParentNode = document): void {
  for (const el of root.querySelectorAll<HTMLElement>("[data-icon]")) {
    const name = el.dataset.icon as keyof typeof ICON;
    if (ICON[name]) el.innerHTML = ICON[name];
  }
}
