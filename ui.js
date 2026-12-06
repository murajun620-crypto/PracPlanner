const paths = {
  weight: '<path d="M3 9v6m3-9v12m3-8v4m0-2h6m0-2v4m3-8v12m3-9v6"/>',
  ladder: '<path d="m4 20 7-16m2 16 7-16M7 14h9M9.5 8h9"/>',
  court: '<rect x="2.5" y="5" width="19" height="14" rx="1.5"/><path d="M12 5v14M2.5 9h3v6h-3m19-6h-3v6h3"/><circle cx="12" cy="12" r="2.5"/>',
  rope: '<path d="M5 8v6a7 7 0 0 0 14 0V8M4 5l1 4m15-4-1 4"/>',
  family: '<circle cx="9" cy="8" r="3.3"/><path d="M2.5 20v-2a6.5 6.5 0 0 1 13 0v2M15.5 5.1a3.2 3.2 0 0 1 0 6m2 3.1c2.8.5 4 2.3 4 5.8"/>',
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  list: '<rect x="4" y="4.5" width="16" height="16" rx="2.5"/><path d="M8 9h.1M11.5 9H16M8 14h.1m3.4 0H16"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M7 3v5m10-5v5M3 11h18m-14 4h2m3 0h2"/>',
  award: '<path d="m8 14-2 7 6-3 6 3-2-7"/><circle cx="12" cy="9" r="6.5"/><path d="m10 9 1.4 1.4L14 8"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.8"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="m6 5.3 12 13.4M5.3 18l13.4-12M3.3 10.4c5.7 1 9.2 4.9 9.7 10.4M11 3.2c.5 5.5 4 9.4 9.7 10.4"/>',
  clock: '<circle cx="12" cy="12" r="8.7"/><path d="M12 7v5l3.5 2"/>',
  timer: '<circle cx="12" cy="14" r="7.5"/><path d="M12 10v4l2.5 1.5M9.5 2.5h5M12 3v3m7 1 1.5-1.5"/>',
  clipboard: '<rect x="4.5" y="4.5" width="15" height="17" rx="2"/><rect x="8.5" y="2.5" width="7" height="4" rx="1.5"/><path d="m8.5 13 2.2 2.2 4.8-5"/>',
  activity: '<path d="M3 14h4l3-9 3.7 14 2.5-8 1.8 3h3"/>',
  check: '<path d="m5 12 4.3 4.3L19 6.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
  'chevron-left': '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',
  'chevron-right': '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  'arrow-right': '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  play: '<path d="m9 6 10 6-10 6z"/>',
  edit: '<path d="m15 4 5 5M4 20l4.6-.8L20 7.8a1.8 1.8 0 0 0 0-2.5l-1.3-1.4a1.8 1.8 0 0 0-2.6 0L4.8 15.4z"/>',
  bolt: '<path d="M13.5 2.5 4.8 14h6l-.3 7.5L19.3 10h-6z"/>',
  shield: '<path d="m12 3 8 3v5c0 4.5-4 8-8 10-4-2-8-5.5-8-10V6z"/>',
  trophy: '<path d="M7.5 3.5h9v6a4.5 4.5 0 0 1-9 0zM7.3 5H3v2a5 5 0 0 0 5 5m8.7-7H21v2a5 5 0 0 1-5 5M12 14v5M8 21h8"/>',
  trash: '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  tag: '<path d="m3 4 8-.5 9 9-8 8-9-9z"/><circle cx="7.4" cy="7.5" r="1"/>'
};
export function icon(name, size = 20) {
  return `<svg aria-hidden="true" class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.ball}</svg>`;
}
export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
export function practiceVideoButton(practice) {
  if (!practice.youtubeUrl) return "";
  return `<button type="button" class="practice-video-button" data-action="practice-video" data-id="${esc(practice.id)}"
    aria-haspopup="dialog" aria-label="${esc(practice.title)}の練習動画">${icon("play", 15)} 練習動画</button>`;
}
