import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import BarraNecesidad from './BarraNecesidad';
import ChipsEtiquetas from './ChipsEtiquetas';
import EtiquetaCoincidencia from './EtiquetaCoincidencia';
import ResumenInterpretacion from './ResumenInterpretacion';
import SugerenciasBusqueda from './SugerenciasBusqueda';

const ETIQUETAS = [
  { clave: 'VACUNACION', nombre: 'Vacunación', icono: 'Syringe' },
  { clave: 'DERMATOLOGIA', nombre: 'Dermatología', icono: 'Bath' },
  { clave: 'CIRUGIA', nombre: 'Cirugía', icono: 'IconoQueNoExiste' },
];

describe('BarraNecesidad', () => {
  function Controlada({ onBuscar }) {
    const [valor, setValor] = useState('');
    return <BarraNecesidad valor={valor} onCambio={setValor} onBuscar={onBuscar} />;
  }

  it('expone un buscador con etiqueta visible, ayuda con ejemplos y límite de 200', () => {
    render(<Controlada onBuscar={vi.fn()} />);

    const buscador = screen.getByRole('search');
    const campo = within(buscador).getByRole('searchbox', { name: '¿Qué necesita tu mascota?' });
    expect(campo).toHaveAttribute('maxlength', '200');
    expect(campo).toHaveAccessibleDescription('Cuéntalo con tus palabras: vacunas, mi perro se rasca, limpieza dental…');
  });

  it('envía el texto con Enter y con el botón', async () => {
    const onBuscar = vi.fn();
    const user = userEvent.setup();
    render(<Controlada onBuscar={onBuscar} />);

    await user.type(screen.getByRole('searchbox'), 'dientes{Enter}');
    expect(onBuscar).toHaveBeenLastCalledWith('dientes');

    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(onBuscar).toHaveBeenCalledTimes(2);
  });

  it('cerca del límite muestra el contador y lo asocia al campo', async () => {
    const user = userEvent.setup();
    render(<Controlada onBuscar={vi.fn()} />);
    expect(screen.queryByText(/caracteres/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('searchbox'));
    await user.paste('a'.repeat(170));

    expect(screen.getByText('170 de 200 caracteres')).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveAccessibleDescription(/170 de 200 caracteres/);
  });
});

describe('ChipsEtiquetas', () => {
  it('pinta un chip por etiqueta con aria-pressed y alterna al pulsar', async () => {
    const onAlternar = vi.fn();
    const user = userEvent.setup();
    render(<ChipsEtiquetas etiquetas={ETIQUETAS} seleccionadas={['DERMATOLOGIA']} onAlternar={onAlternar} />);

    expect(screen.getByRole('group', { name: /O elige lo que buscas/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dermatología' })).toHaveAttribute('aria-pressed', 'true');
    const vacunacion = screen.getByRole('button', { name: 'Vacunación' });
    expect(vacunacion).toHaveAttribute('aria-pressed', 'false');

    await user.click(vacunacion);
    expect(onAlternar).toHaveBeenCalledWith('VACUNACION');
  });

  it('un icono desconocido no rompe el chip (usa el de respaldo)', () => {
    render(<ChipsEtiquetas etiquetas={ETIQUETAS} seleccionadas={[]} onAlternar={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Cirugía' })).toBeInTheDocument();
  });

  it('en el límite bloquea las no elegidas (aria-disabled, enfocables) y avisa', async () => {
    const onAlternar = vi.fn();
    const user = userEvent.setup();
    render(
      <ChipsEtiquetas etiquetas={ETIQUETAS} seleccionadas={['DERMATOLOGIA', 'CIRUGIA']} maximo={2} onAlternar={onAlternar} />,
    );

    expect(screen.getByText('Elegiste el máximo de 2 necesidades. Quita una para elegir otra.')).toBeInTheDocument();
    const bloqueado = screen.getByRole('button', { name: 'Vacunación' });
    expect(bloqueado).toHaveAttribute('aria-disabled', 'true');
    bloqueado.focus();
    expect(bloqueado).toHaveFocus();

    await user.click(bloqueado);
    expect(onAlternar).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Cirugía' }));
    expect(onAlternar).toHaveBeenCalledWith('CIRUGIA');
  });

  it('muestra esqueletos al cargar y el error con reintento', async () => {
    const onReintentar = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <ChipsEtiquetas etiquetas={null} seleccionadas={[]} onAlternar={vi.fn()} cargando />,
    );
    expect(screen.queryAllByRole('button')).toHaveLength(0);

    rerender(
      <ChipsEtiquetas
        etiquetas={null}
        seleccionadas={[]}
        onAlternar={vi.fn()}
        error={{ mensaje: 'Sin conexión' }}
        onReintentar={onReintentar}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Sin conexión');
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(onReintentar).toHaveBeenCalled();
  });
});

describe('EtiquetaCoincidencia', () => {
  it('especialidad: insignia rellena con el texto', () => {
    const { container } = render(
      <EtiquetaCoincidencia
        coincidencia={{ tipo: 'ESPECIALIDAD', etiqueta: 'DERMATOLOGIA', texto: 'Se especializa en Dermatología' }}
      />,
    );
    expect(screen.getByText('Se especializa en Dermatología')).toBeInTheDocument();
    expect(container.firstChild).toHaveClass('bg-primary');
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('servicio: insignia con contorno (sin relleno) y su propio texto', () => {
    const { container } = render(
      <EtiquetaCoincidencia
        coincidencia={{
          tipo: 'SERVICIO',
          etiqueta: 'VACUNACION',
          servicio: { id: 's1', nombre: 'Vacuna antirrábica' },
          texto: 'Ofrece el servicio Vacuna antirrábica',
        }}
      />,
    );
    expect(screen.getByText('Ofrece el servicio Vacuna antirrábica')).toBeInTheDocument();
    expect(container.firstChild).toHaveClass('bg-white');
    expect(container.firstChild).not.toHaveClass('bg-primary');
  });

  it('sin texto no pinta nada', () => {
    const { container } = render(<EtiquetaCoincidencia coincidencia={{ tipo: 'SERVICIO' }} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('ResumenInterpretacion', () => {
  const interpretacion = [
    { clave: 'DERMATOLOGIA', nombre: 'Dermatología' },
    { clave: 'CIRUGIA', nombre: 'Cirugía' },
  ];

  it('lista lo entendido, permite quitar cada necesidad y muestra el aviso médico', async () => {
    const onQuitar = vi.fn();
    const user = userEvent.setup();
    render(<ResumenInterpretacion interpretacion={interpretacion} onQuitar={onQuitar} />);

    expect(screen.getByText('Entendimos:')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar Cirugía' }));
    expect(onQuitar).toHaveBeenCalledWith('CIRUGIA');
    expect(screen.getByText(/no un diagnóstico\. Si es una urgencia, llama a tu clínica\./)).toBeInTheDocument();
  });

  it('sin interpretación solo muestra el aviso, y sin aviso no pinta nada', () => {
    const { container, rerender } = render(<ResumenInterpretacion interpretacion={[]} onQuitar={vi.fn()} />);
    expect(screen.queryByText('Entendimos:')).not.toBeInTheDocument();
    expect(screen.getByText(/sugerencia de especialidad/)).toBeInTheDocument();

    rerender(<ResumenInterpretacion interpretacion={[]} onQuitar={vi.fn()} mostrarAviso={false} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('SugerenciasBusqueda', () => {
  const CATALOGO = [
    { clave: 'VACUNACION', nombre: 'Vacunación', icono: 'Syringe' },
    { clave: 'DERMATOLOGIA', nombre: 'Dermatología', icono: 'Bath' },
    { clave: 'CARDIOLOGIA', nombre: 'Cardiología', icono: 'HeartPulse' },
  ];

  it('ofrece solo populares que existen en el catálogo y excluye las ya elegidas', async () => {
    const onElegir = vi.fn();
    const user = userEvent.setup();
    render(<SugerenciasBusqueda etiquetas={CATALOGO} excluir={['DERMATOLOGIA']} onElegir={onElegir} />);

    expect(screen.queryByRole('button', { name: 'Buscar Dermatología' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Buscar Cardiología' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Buscar Vacunación' }));
    expect(onElegir).toHaveBeenCalledWith('VACUNACION');
  });

  it('sin catálogo o sin populares no pinta nada', () => {
    const { container, rerender } = render(<SugerenciasBusqueda etiquetas={null} onElegir={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();

    rerender(<SugerenciasBusqueda etiquetas={[CATALOGO[2]]} onElegir={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
