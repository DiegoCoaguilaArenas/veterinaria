import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';

// Las páginas se cargan con React.lazy: en frío (o con la máquina ocupada) el primer render puede superar el
// segundo que Testing Library espera por defecto en findBy*/waitFor. Solo se agota si algo falla de verdad.
configure({ asyncUtilTimeout: 5000 });

// jsdom no implementa estas APIs del navegador: se simulan con valores inocuos.
beforeEach(() => {
  if (!window.matchMedia) {
    window.matchMedia = (consulta) => ({
      matches: false,
      media: consulta,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    });
  }
  window.scrollTo = () => {};
  if (!window.ResizeObserver) {
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

// Sin `globals: true` Testing Library no limpia solo: se hace aquí, junto con el estado global del documento.
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  document.body.removeAttribute('style');
  document.documentElement.removeAttribute('style');
});
