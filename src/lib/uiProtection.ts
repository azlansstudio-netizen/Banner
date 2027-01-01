function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.closest('input, textarea, [contenteditable="true"], .allow-select')) {
    return true;
  }
  return false;
}

let installed = false;

export function installUiCopyProtection(): void {
  if (installed || typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  installed = true;

  document.addEventListener('contextmenu', (e) => {
    if (!isEditableTarget(e.target)) {
      e.preventDefault();
    }
  });

  document.addEventListener('dragstart', (e) => {
    if (!isEditableTarget(e.target)) {
      e.preventDefault();
    }
  });

  document.addEventListener('copy', (e) => {
    if (!isEditableTarget(e.target)) {
      const sel = window.getSelection();
      const anchor = sel?.anchorNode
        ? sel.anchorNode instanceof HTMLElement
          ? sel.anchorNode
          : sel.anchorNode.parentElement
        : null;
      if (!isEditableTarget(anchor)) {
        e.preventDefault();
      }
    }
  });

  document.addEventListener('cut', (e) => {
    if (!isEditableTarget(e.target)) {
      e.preventDefault();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (typeof e.key !== 'string') return;
    const key = e.key.toLowerCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;

    if (e.key === 'F12') {
      e.preventDefault();
      return;
    }

    if (ctrlOrMeta && e.shiftKey && (key === 'i' || key === 'j' || key === 'c')) {
      e.preventDefault();
      return;
    }

    if (ctrlOrMeta && !e.shiftKey && (key === 'u' || key === 's')) {
      e.preventDefault();
      return;
    }

    if (ctrlOrMeta && !e.shiftKey && key === 'c' && !isEditableTarget(e.target)) {
      const sel = window.getSelection();
      const anchor = sel?.anchorNode
        ? sel.anchorNode instanceof HTMLElement
          ? sel.anchorNode
          : sel.anchorNode.parentElement
        : null;
      if (!isEditableTarget(anchor)) {
        e.preventDefault();
      }
    }
  });
}
