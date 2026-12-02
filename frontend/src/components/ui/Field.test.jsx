import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';
import Field from './Field';
import Input from './Input';
import Select from './Select';
import Textarea from './Textarea';

describe('Field', () => {
  it('asocia la etiqueta al control (getByLabelText) y le pasa el id', () => {
    render(
      <Field id="email" etiqueta="Correo">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText('Correo');
    expect(input).toHaveAttribute('id', 'email');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
  });

  it('con error: aria-invalid, aria-describedby y mensaje con role="alert"', () => {
    render(
      <Field id="nombre" etiqueta="Nombre" error="No puede estar vacío">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText('Nombre');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'nombre-error');
    expect(input).toHaveClass('border-red-500');

    const alerta = screen.getByRole('alert');
    expect(alerta).toHaveAttribute('id', 'nombre-error');
    expect(alerta).toHaveTextContent('No puede estar vacío');
  });

  it('la ayuda y el error se enlazan juntos', () => {
    render(
      <Field id="password" etiqueta="Contraseña" ayuda="Mínimo 8 caracteres." error="Muy corta">
        <Input type="password" />
      </Field>,
    );
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('aria-describedby', 'password-error password-ayuda');
    expect(screen.getByText('Mínimo 8 caracteres.')).toHaveAttribute('id', 'password-ayuda');
  });

  it('requerido marca aria-required y muestra el asterisco decorativo', () => {
    render(
      <Field id="x" etiqueta="Campo" requerido>
        <Input />
      </Field>,
    );
    expect(screen.getByLabelText(/Campo/)).toHaveAttribute('aria-required', 'true');
    expect(screen.getByText('*')).toHaveAttribute('aria-hidden', 'true');
  });

  it('funciona con Select, Textarea y elementos DOM nativos (sin pasar props inválidas)', () => {
    render(
      <>
        <Field id="especie" etiqueta="Especie" error="Obligatoria">
          <Select placeholder="Elige" opciones={[{ valor: 'perro', etiqueta: 'Perro' }, { valor: 'gato', etiqueta: 'Gato' }]} defaultValue="" />
        </Field>
        <Field id="notas" etiqueta="Notas">
          <Textarea />
        </Field>
        <Field id="crudo" etiqueta="Crudo" error="Mal">
          <input />
        </Field>
      </>,
    );
    const select = screen.getByLabelText('Especie');
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('option', { name: 'Gato' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Elige' })).toBeDisabled();
    expect(screen.getByLabelText('Notas').tagName).toBe('TEXTAREA');
    expect(screen.getByLabelText('Crudo')).not.toHaveAttribute('invalido');
  });

  it('conserva la `ref` del control hijo', () => {
    const ref = createRef();
    render(
      <Field id="a" etiqueta="A">
        <Input ref={ref} />
      </Field>,
    );
    expect(ref.current).toBe(screen.getByLabelText('A'));
  });
});
