import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { NOMBRES_ICONO } from '../../icons/iconRegistry';
import IconPicker from './IconPicker';

const ICONOS = ['Stethoscope', 'Syringe', 'Scissors', 'Bath'];

function Controlado({ inicial = 'Syringe', iconos = ICONOS, onChange }) {
  const [valor, setValor] = useState(inicial);
  return (
    <IconPicker
      iconos={iconos}
      valor={valor}
      onChange={(n) => {
        setValor(n);
        onChange?.(n);
      }}
    />
  );
}

describe('IconPicker', () => {
  it('es un radiogroup con un radio por icono (22 con el registro completo)', () => {
    render(<IconPicker iconos={NOMBRES_ICONO} valor="Stethoscope" onChange={() => {}} />);
    expect(screen.getByRole('radiogroup', { name: 'Icono del servicio' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(22);
    expect(NOMBRES_ICONO).toHaveLength(22);
  });

  it('marca el icono elegido con aria-checked y solo él es parada de Tab', () => {
    render(<IconPicker iconos={ICONOS} valor="Scissors" onChange={() => {}} />);
    expect(screen.getByRole('radio', { name: 'Scissors' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Stethoscope' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('radio', { name: 'Scissors' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('radio', { name: 'Bath' })).toHaveAttribute('tabindex', '-1');
  });

  it('sin valor reconocido la parada de Tab cae en el primer icono', () => {
    render(<IconPicker iconos={ICONOS} valor={null} onChange={() => {}} />);
    expect(screen.getByRole('radio', { name: 'Stethoscope' })).toHaveAttribute('tabindex', '0');
  });

  it('un clic selecciona el icono', async () => {
    const onChange = vi.fn();
    render(<IconPicker iconos={ICONOS} valor="Syringe" onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Bath' }));
    expect(onChange).toHaveBeenCalledWith('Bath');
  });

  it('las flechas mueven la selección y el foco, con vuelta al otro extremo', async () => {
    const user = userEvent.setup();
    render(<Controlado inicial="Syringe" />);

    screen.getByRole('radio', { name: 'Syringe' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Scissors' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Scissors' })).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('radio', { name: 'Bath' })).toHaveFocus();

    await user.keyboard('{ArrowRight}'); // vuelve al primero
    expect(screen.getByRole('radio', { name: 'Stethoscope' })).toHaveFocus();
    expect(screen.getByRole('radio', { name: 'Stethoscope' })).toHaveAttribute('aria-checked', 'true');

    await user.keyboard('{ArrowLeft}'); // vuelve al último
    expect(screen.getByRole('radio', { name: 'Bath' })).toHaveFocus();

    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('radio', { name: 'Scissors' })).toHaveFocus();
  });

  it('Inicio y Fin saltan al primer y al último icono', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Controlado inicial="Syringe" onChange={onChange} />);

    screen.getByRole('radio', { name: 'Syringe' }).focus();
    await user.keyboard('{End}');
    expect(onChange).toHaveBeenLastCalledWith('Bath');
    await user.keyboard('{Home}');
    expect(onChange).toHaveBeenLastCalledWith('Stethoscope');
    expect(screen.getByRole('radio', { name: 'Stethoscope' })).toHaveFocus();
  });

  it('con `invalido` marca el grupo como inválido', () => {
    render(<IconPicker iconos={ICONOS} valor="Bath" onChange={() => {}} invalido etiqueta="Elige" />);
    expect(screen.getByRole('radiogroup', { name: 'Elige' })).toHaveAttribute('aria-invalid', 'true');
  });
});
