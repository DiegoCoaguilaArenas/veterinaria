import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { tarjeta } from '../../test/adopcion';
import FotoMascota from './FotoMascota';
import { EstadoAdopcionBadge, EstadoSolicitudBadge } from './Insignias';
import TarjetaAdopcion from './TarjetaAdopcion';

const montar = (props = {}) =>
  render(
    <MemoryRouter>
      <ul>
        <TarjetaAdopcion mascota={tarjeta('m1', { nombre: 'Rocky' })} {...props} />
      </ul>
    </MemoryRouter>,
  );

describe('TarjetaAdopcion', () => {
  it('muestra nombre, especie y raza, sexo, edad y tamaño; el título enlaza al detalle', () => {
    montar();
    const enlace = screen.getByRole('link', { name: 'Rocky' });
    expect(enlace).toHaveAttribute('href', '/adopcion/m1');
    expect(screen.getByRole('heading', { level: 3, name: 'Rocky' })).toBeInTheDocument();
    expect(screen.getByText('Perro · Mestizo')).toBeInTheDocument();
    expect(screen.getByText('Macho · 2 años y 6 meses · Mediano')).toBeInTheDocument();
  });

  it('marca Vacunado y Esterilizado solo si aplica, y «En proceso» solo si lo está', () => {
    montar({ mascota: tarjeta('m1', { vacunado: true, esterilizado: true, estado: 'EN_PROCESO' }) });
    expect(screen.getByText('Vacunado')).toBeInTheDocument();
    expect(screen.getByText('Esterilizado')).toBeInTheDocument();
    expect(screen.getByText('En proceso de adopción')).toBeInTheDocument();
  });

  it('una mascota disponible sin marcas no pinta insignias', () => {
    montar({ mascota: tarjeta('m1', { vacunado: false, esterilizado: false, estado: 'DISPONIBLE' }) });
    expect(screen.queryByText('Vacunado')).not.toBeInTheDocument();
    expect(screen.queryByText('En proceso de adopción')).not.toBeInTheDocument();
  });

  it('muestra la clínica y la distancia si vienen; se oculta la clínica dentro de su propia ficha', () => {
    const { unmount } = montar({ mascota: tarjeta('m1', { distanciaKm: 3.44 }) });
    expect(screen.getByText(/Patitas Felices · a 3,4 km/)).toBeInTheDocument();
    unmount();

    montar({ mostrarClinica: false });
    expect(screen.queryByText(/Patitas Felices/)).not.toBeInTheDocument();
  });

  it('sin raza no deja un separador colgando', () => {
    montar({ mascota: tarjeta('m1', { raza: null }) });
    expect(screen.getByText('Perro')).toBeInTheDocument();
  });

  it.each(['CLASICA', 'EDITORIAL', 'MOSAICO', 'DESCONOCIDA'])('se pinta con la variante %s', (variante) => {
    montar({ variante });
    expect(screen.getByRole('link', { name: 'Rocky' })).toBeInTheDocument();
  });

  it('sin portada o con una ruta no admitida muestra el recuadro de respaldo (sin <img>)', () => {
    const { container } = montar({ mascota: tarjeta('m1', { portadaUrl: 'https://malo.test/x.png' }) });
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('FotoMascota', () => {
  it('si la imagen falla al cargar cae al recuadro de respaldo', async () => {
    const { container } = render(<FotoMascota ruta="/public/adopciones/a/fotos/b?v=abcd1234" />);
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    img.dispatchEvent(new Event('error'));
    await vi.waitFor(() => expect(container.querySelector('img')).toBeNull());
  });
});

describe('insignias de estado', () => {
  it('muestran el TEXTO del estado (no dependen del color)', () => {
    render(
      <>
        <EstadoAdopcionBadge estado="ADOPTADA" />
        <EstadoSolicitudBadge estado="RECHAZADA" />
      </>,
    );
    expect(screen.getByText('Adoptada')).toBeInTheDocument();
    expect(screen.getByText('Rechazada')).toBeInTheDocument();
  });
});
