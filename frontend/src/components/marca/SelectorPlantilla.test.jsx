import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PLANTILLAS } from '../../utils/plantillas';
import MiniaturaPlantilla from './MiniaturaPlantilla';
import SelectorPlantilla from './SelectorPlantilla';

describe('SelectorPlantilla', () => {
  it('es un grupo de radios con una tarjeta por plantilla, con su nombre y descripción', () => {
    render(<SelectorPlantilla valor="CLASICA" onChange={() => {}} />);

    const grupo = screen.getByRole('group', { name: 'Plantilla de la ficha pública' });
    expect(grupo).toBeInTheDocument();
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(3);
    for (const p of PLANTILLAS) {
      const radio = screen.getByRole('radio', { name: p.nombre });
      expect(radio).toHaveAccessibleDescription(p.descripcion);
    }
  });

  it('marca como elegida la plantilla actual (y una desconocida cuenta como Consultorio)', () => {
    const { rerender } = render(<SelectorPlantilla valor="EDITORIAL" onChange={() => {}} />);
    expect(screen.getByRole('radio', { name: 'Cercana' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Consultorio' })).not.toBeChecked();
    expect(screen.getByText('Elegida')).toBeInTheDocument();

    rerender(<SelectorPlantilla valor="FUTURA" onChange={() => {}} />);
    expect(screen.getByRole('radio', { name: 'Consultorio' })).toBeChecked();
  });

  it('cada tarjeta lleva una miniatura decorativa distinta', () => {
    const { container } = render(<SelectorPlantilla valor="CLASICA" onChange={() => {}} />);
    const claves = [...container.querySelectorAll('svg[data-plantilla]')].map((s) => s.getAttribute('data-plantilla'));
    expect(claves).toEqual(['CLASICA', 'EDITORIAL', 'MOSAICO']);
    container.querySelectorAll('svg[data-plantilla]').forEach((svg) => expect(svg).toHaveAttribute('aria-hidden', 'true'));
  });

  it('al hacer clic en una tarjeta llama a onChange con su clave', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<SelectorPlantilla valor="CLASICA" onChange={onChange} />);

    await user.click(screen.getByText('Panel'));
    expect(onChange).toHaveBeenCalledWith('MOSAICO');
  });

  it('se maneja con teclado: Tab entra en el grupo y las flechas cambian la elección', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<SelectorPlantilla valor="CLASICA" onChange={onChange} />);

    await user.tab();
    expect(screen.getByRole('radio', { name: 'Consultorio' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('EDITORIAL');
  });

  it('deshabilitado no permite elegir', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<SelectorPlantilla valor="CLASICA" onChange={onChange} disabled />);

    expect(screen.getByRole('radio', { name: 'Panel' })).toBeDisabled();
    await user.click(screen.getByText('Panel'));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('MiniaturaPlantilla', () => {
  it('una clave desconocida dibuja la clásica', () => {
    const { container } = render(<MiniaturaPlantilla clave="OTRA" />);
    expect(container.querySelector('svg')).toHaveAttribute('data-plantilla', 'OTRA');
    expect(container.querySelectorAll('rect').length).toBeGreaterThan(5);
  });
});
