// Un solo <dialog> riusato per tutti i pannelli.
const dialog = document.getElementById('sheet');
let current = null;

dialog.addEventListener('close', () => {
  // L'evento arriva in ritardo: se nel frattempo si è aperto un altro pannello, non va toccato
  if (dialog.open) return;
  current = null;
  dialog.innerHTML = '';
});
dialog.addEventListener('click', (e) => {
  if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
});

// view(): HTML del pannello. bind(el): collega gli eventi, richiamata dopo ogni disegno.
export function openSheet({ view, bind }) {
  const sheet = {
    draw() {
      if (current !== sheet) return;
      const key = document.activeElement?.dataset?.key;
      const scroll = dialog.querySelector('.sheet-body')?.scrollTop || 0;
      dialog.innerHTML = view();
      bind?.(dialog);
      const body = dialog.querySelector('.sheet-body');
      if (body) body.scrollTop = scroll;
      const again = key && dialog.querySelector(`[data-key="${CSS.escape(key)}"]`);
      (again || dialog.querySelector('[autofocus]'))?.focus({ preventScroll: true });
    },
    close() {
      if (current === sheet) dialog.close();
    }
  };
  current = sheet;
  dialog.innerHTML = '';
  if (!dialog.open) dialog.showModal();
  sheet.draw();
  return sheet;
}
