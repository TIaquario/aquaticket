export const promptPassword = (title: string, confirmLabel = 'Confirmar'): Promise<string | null> => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.style.position = 'fixed';
    overlay.style.inset = '0';
    overlay.style.background = 'rgba(2, 6, 23, 0.65)';
    overlay.style.zIndex = '999999';
    overlay.style.display = 'flex';
    overlay.style.alignItems = 'center';
    overlay.style.justifyContent = 'center';
    overlay.style.padding = '16px';

    const modal = document.createElement('div');
    modal.style.width = '100%';
    modal.style.maxWidth = '420px';
    modal.style.background = '#ffffff';
    modal.style.borderRadius = '12px';
    modal.style.padding = '16px';
    modal.style.boxShadow = '0 20px 50px rgba(2,6,23,0.25)';
    modal.style.fontFamily = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';

    const heading = document.createElement('div');
    heading.textContent = title;
    heading.style.fontSize = '16px';
    heading.style.fontWeight = '700';
    heading.style.color = '#0f172a';
    heading.style.marginBottom = '12px';

    const input = document.createElement('input');
    input.type = 'password';
    input.placeholder = 'Digite a senha';
    input.autocomplete = 'current-password';
    input.style.width = '100%';
    input.style.boxSizing = 'border-box';
    input.style.border = '1px solid #cbd5e1';
    input.style.borderRadius = '8px';
    input.style.padding = '10px 12px';
    input.style.fontSize = '15px';
    input.style.marginBottom = '12px';

    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.justifyContent = 'flex-end';
    actions.style.gap = '8px';

    const btnCancel = document.createElement('button');
    btnCancel.type = 'button';
    btnCancel.textContent = 'Cancelar';
    btnCancel.style.border = '1px solid #cbd5e1';
    btnCancel.style.background = '#f8fafc';
    btnCancel.style.color = '#0f172a';
    btnCancel.style.padding = '8px 12px';
    btnCancel.style.borderRadius = '8px';
    btnCancel.style.cursor = 'pointer';

    const btnConfirm = document.createElement('button');
    btnConfirm.type = 'button';
    btnConfirm.textContent = confirmLabel;
    btnConfirm.style.border = '1px solid #0ea5e9';
    btnConfirm.style.background = '#0ea5e9';
    btnConfirm.style.color = '#ffffff';
    btnConfirm.style.padding = '8px 12px';
    btnConfirm.style.borderRadius = '8px';
    btnConfirm.style.cursor = 'pointer';

    let done = false;
    const close = (value: string | null) => {
      if (done) return;
      done = true;
      document.removeEventListener('keydown', onKeyDown, true);
      overlay.remove();
      resolve(value);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(null);
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        close(input.value);
      }
    };

    btnCancel.onclick = () => close(null);
    btnConfirm.onclick = () => close(input.value);
    overlay.onclick = (event) => {
      if (event.target === overlay) close(null);
    };

    actions.appendChild(btnCancel);
    actions.appendChild(btnConfirm);
    modal.appendChild(heading);
    modal.appendChild(input);
    modal.appendChild(actions);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    document.addEventListener('keydown', onKeyDown, true);
    window.setTimeout(() => input.focus(), 0);
  });
};

