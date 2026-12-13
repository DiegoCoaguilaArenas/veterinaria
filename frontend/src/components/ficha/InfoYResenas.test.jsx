import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { obtenerFichaInformativa } from '../../services/clinicaService';
import { listarResenasPublicas } from '../../services/resenaService';
import { renderConProviders } from '../../test/utils';
import { InfoDeLaClinica, ResenasDeLaClinica } from './InfoYResenas';

vi.mock('../../services/clinicaService');
vi.mock('../../services/resenaService');

const VACIA = { descripcion: null, sitioWeb: null, facebook: null, instagram: null, horarioTexto: null };
const resena = (n, extra = {}) => ({ id: `r${n}`, calificacion: 5, comentario: `Comentario ${n}`, autor: 'María Q.', createdAt: '2026-12-01T10:00:00.000Z', ...extra });
const respuesta = (total, resenas, promedio = 4.5) => ({ data: { resumen: { promedio, total, distribucion: {} }, resenas }, meta: {} });

beforeEach(() => {
  vi.mocked(obtenerFichaInformativa).mockReset().mockResolvedValue(VACIA);
  vi.mocked(listarResenasPublicas).mockReset().mockResolvedValue(respuesta(0, [], 0));
});

describe.each(['CLASICA', 'EDITORIAL', 'MOSAICO'])('información y reseñas de la clínica (%s)', (variante) => {
  it('muestra la ficha informativa: descripción, horario y solo enlaces http(s)', async () => {
    vi.mocked(obtenerFichaInformativa).mockResolvedValue({
      ...VACIA,
      descripcion: 'Clínica familiar',
      horarioTexto: 'Lunes a sábado',
      sitioWeb: 'https://patitas.example.pe',
      facebook: 'javascript:alert(1)',
    });
    renderConProviders(<InfoDeLaClinica clinicaId="c1" variante={variante} />);
    expect(await screen.findByText('Clínica familiar')).toBeInTheDocument();
    expect(screen.getByText('Lunes a sábado')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sitio web' })).toHaveAttribute('href', 'https://patitas.example.pe/');
    expect(screen.queryByRole('link', { name: 'Facebook' })).not.toBeInTheDocument();
  });

  it('muestra el promedio, el total y las reseñas, y «Ver más» pide más sin perder las anteriores', async () => {
    vi.mocked(listarResenasPublicas).mockImplementation(async (_id, { limite }) => respuesta(5, Array.from({ length: Math.min(limite, 5) }, (_, i) => resena(i + 1))));
    const { user } = renderConProviders(<ResenasDeLaClinica clinicaId="c1" variante={variante} />);
    expect(await screen.findByText('4.5')).toBeInTheDocument();
    expect(screen.getByText(/de 5 · 5 reseñas/)).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: '5 de 5 estrellas' })).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: 'Ver más reseñas' }));
    expect(await screen.findByText('Comentario 5')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver más reseñas' })).not.toBeInTheDocument();
  });

  it('sin ficha ni reseñas (o si fallan) no pinta nada', async () => {
    vi.mocked(listarResenasPublicas).mockRejectedValue(new Error('x'));
    const { container } = renderConProviders(
      <>
        <InfoDeLaClinica clinicaId="c1" variante={variante} />
        <ResenasDeLaClinica clinicaId="c1" variante={variante} />
      </>,
    );
    await waitFor(() => expect(listarResenasPublicas).toHaveBeenCalled());
    expect(container.querySelector('section')).toBeNull();
  });
});
