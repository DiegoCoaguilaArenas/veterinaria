import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { fechaHora } from '../../utils/formato';
import HistoriaVista from './HistoriaVista';

const HISTORIA = {
  id: 'h1',
  citaId: 'c1',
  diagnostico: 'Otitis leve\nen oído izquierdo',
  receta: 'Gotas óticas cada 12 h',
  observaciones: 'Control en 7 días',
  createdAt: '2026-11-18T15:00:00.000Z',
  updatedAt: '2026-11-18T15:00:00.000Z',
  editableHasta: '2026-11-21T15:00:00.000Z',
};

describe('HistoriaVista', () => {
  it('muestra diagnóstico, receta y observaciones en solo lectura', () => {
    render(<HistoriaVista historia={HISTORIA} />);

    expect(screen.getByText('Diagnóstico')).toBeInTheDocument();
    expect(screen.getByText('Gotas óticas cada 12 h')).toBeInTheDocument();
    expect(screen.getByText('Control en 7 días')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('respeta los saltos de línea con whitespace-pre-wrap', () => {
    render(<HistoriaVista historia={HISTORIA} />);
    const diagnostico = screen.getByText(/Otitis leve/);
    expect(diagnostico).toHaveClass('whitespace-pre-wrap');
    expect(diagnostico.textContent).toBe('Otitis leve\nen oído izquierdo');
  });

  it('indica cuándo se registró y hasta cuándo es editable', () => {
    render(<HistoriaVista historia={HISTORIA} />);
    expect(screen.getByText(`Registrada el ${fechaHora(HISTORIA.createdAt)}.`)).toBeInTheDocument();
    expect(screen.getByText(`Editable hasta ${fechaHora(HISTORIA.editableHasta)}.`)).toBeInTheDocument();
  });

  it('con mostrarEditable={false} oculta «Editable hasta»', () => {
    render(<HistoriaVista historia={HISTORIA} mostrarEditable={false} />);
    expect(screen.queryByText(/Editable hasta/)).not.toBeInTheDocument();
    expect(screen.getByText(/Registrada el/)).toBeInTheDocument();
  });

  it('omite receta y observaciones cuando son null', () => {
    render(<HistoriaVista historia={{ ...HISTORIA, receta: null, observaciones: null }} />);
    expect(screen.queryByText('Receta')).not.toBeInTheDocument();
    expect(screen.queryByText('Observaciones')).not.toBeInTheDocument();
    expect(screen.getByText('Diagnóstico')).toBeInTheDocument();
  });

  it('sin historia no pinta nada', () => {
    const { container } = render(<HistoriaVista historia={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
