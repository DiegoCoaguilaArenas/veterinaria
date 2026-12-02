import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { foto } from '../../test/adopcion';
import GaleriaAdopcion from './GaleriaAdopcion';

const fotos = [foto('m1', 1), foto('m1', 2), foto('m1', 3)];
const montar = (props = {}) => render(<GaleriaAdopcion fotos={fotos} nombre="Rocky" {...props} />);
const grande = () => screen.getByRole('img', { name: /^Rocky: foto/ });

describe('GaleriaAdopcion', () => {
  it('sin fotos muestra un recuadro (sin controles)', () => {
    const { container } = render(<GaleriaAdopcion fotos={[]} nombre="Rocky" />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('con una sola foto no hay flechas ni miniaturas', () => {
    montar({ fotos: [fotos[0]] });
    expect(grande()).toHaveAccessibleName('Rocky: foto 1 de 1');
    expect(screen.queryByRole('button', { name: 'Foto siguiente' })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Miniaturas' })).not.toBeInTheDocument();
  });

  it('empieza en la portada y las flechas navegan (con vuelta circular)', async () => {
    montar();
    expect(grande()).toHaveAccessibleName('Rocky: foto 1 de 3');
    await userEvent.click(screen.getByRole('button', { name: 'Foto siguiente' }));
    expect(grande()).toHaveAccessibleName('Rocky: foto 2 de 3');
    await userEvent.click(screen.getByRole('button', { name: 'Foto anterior' }));
    await userEvent.click(screen.getByRole('button', { name: 'Foto anterior' }));
    expect(grande()).toHaveAccessibleName('Rocky: foto 3 de 3');
    await userEvent.click(screen.getByRole('button', { name: 'Foto siguiente' }));
    expect(grande()).toHaveAccessibleName('Rocky: foto 1 de 3');
  });

  it('las miniaturas eligen la foto y marcan la actual con aria-current', async () => {
    montar();
    await userEvent.click(screen.getByRole('button', { name: 'Ver foto 3 de 3' }));
    expect(grande()).toHaveAccessibleName('Rocky: foto 3 de 3');
    expect(screen.getByRole('button', { name: 'Ver foto 3 de 3' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'Ver foto 1 de 3' })).not.toHaveAttribute('aria-current');
  });

  it('las flechas del teclado ← → cambian de foto', async () => {
    montar();
    screen.getByRole('button', { name: 'Foto siguiente' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(grande()).toHaveAccessibleName('Rocky: foto 2 de 3');
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(grande()).toHaveAccessibleName('Rocky: foto 3 de 3');
  });

  it('si la lista se acorta y el índice ya no existe, vuelve a la portada', async () => {
    const { rerender } = montar();
    await userEvent.click(screen.getByRole('button', { name: 'Ver foto 3 de 3' }));
    rerender(<GaleriaAdopcion fotos={[fotos[0]]} nombre="Rocky" />);
    expect(grande()).toHaveAccessibleName('Rocky: foto 1 de 1');
  });

  it('es una región con nombre', () => {
    montar();
    expect(screen.getByRole('region', { name: 'Fotos de Rocky' })).toBeInTheDocument();
  });
});
