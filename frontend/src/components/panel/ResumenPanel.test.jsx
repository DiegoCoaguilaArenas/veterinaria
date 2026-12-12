import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ResumenPanel from './ResumenPanel';

describe('ResumenPanel', () => {
  it('pinta una tarjeta por dato con su título, cifra y nota dentro de un grupo accesible', () => {
    render(
      <ResumenPanel
        etiqueta="Resumen de prueba"
        items={[
          { titulo: 'En el listado', valor: 6, nota: 'Productos del catálogo' },
          { titulo: 'Visibles', valor: 0 },
        ]}
      />,
    );
    const grupo = screen.getByRole('group', { name: 'Resumen de prueba' });
    expect(within(grupo).getByText('En el listado').nextSibling).toHaveTextContent('6');
    expect(within(grupo).getByText('Productos del catálogo')).toBeInTheDocument();
    // El cero también se muestra (no se oculta como «sin dato») y sin nota no sobra ningún párrafo.
    expect(within(grupo).getByText('Visibles').nextSibling).toHaveTextContent('0');
    expect(grupo.querySelectorAll('p')).toHaveLength(5);
  });
});
