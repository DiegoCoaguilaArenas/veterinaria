import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTenant } from '../context/TenantProvider';
import BrandHeader from './BrandHeader';

vi.mock('../context/TenantProvider', () => ({ useTenant: vi.fn() }));

const CLINICA = {
  id: 'clinica-1',
  nombre: 'Patitas Felices',
  direccion: 'Av. Primavera 123, Lima',
  logoUrl: null,
  logoArchivoUrl: null,
};

const conClinica = (clinica) => vi.mocked(useTenant).mockReturnValue({ clinica });

beforeEach(() => conClinica(CLINICA));

describe('BrandHeader', () => {
  it('muestra el nombre, la dirección y las iniciales si no hay logo', () => {
    const { container } = render(<BrandHeader />);
    expect(screen.getByText('Patitas Felices')).toBeInTheDocument();
    expect(screen.getByText('Av. Primavera 123, Lima')).toBeInTheDocument();
    expect(screen.getByText('PF')).toBeInTheDocument();
    expect(container.querySelector('img')).not.toBeInTheDocument();
  });

  it('usa el logo subido (URL absoluta resuelta con logoDeClinica) con prioridad sobre la URL externa', () => {
    conClinica({ ...CLINICA, logoUrl: 'https://cdn.vetsaas.test/externo.png', logoArchivoUrl: '/public/clinicas/clinica-1/logo?v=abc12345' });
    render(<BrandHeader />);

    const img = screen.getByRole('img', { name: 'Logo de Patitas Felices' });
    expect(img.getAttribute('src')).toMatch(/^https?:\/\/.+\/public\/clinicas\/clinica-1\/logo\?v=abc12345$/);
    expect(screen.queryByText('PF')).not.toBeInTheDocument();
  });

  it('sin logo subido usa la URL externa', () => {
    conClinica({ ...CLINICA, logoUrl: 'https://cdn.vetsaas.test/externo.png' });
    render(<BrandHeader />);
    expect(screen.getByRole('img', { name: 'Logo de Patitas Felices' })).toHaveAttribute('src', 'https://cdn.vetsaas.test/externo.png');
  });

  it('una URL externa no http(s) se ignora (iniciales)', () => {
    conClinica({ ...CLINICA, logoUrl: 'javascript:alert(1)' });
    const { container } = render(<BrandHeader />);
    expect(container.querySelector('img')).not.toBeInTheDocument();
    expect(screen.getByText('PF')).toBeInTheDocument();
  });

  it('si la imagen falla vuelve a las iniciales y, al cambiar el logo, lo reintenta', async () => {
    conClinica({ ...CLINICA, logoArchivoUrl: '/public/clinicas/clinica-1/logo?v=roto0001' });
    const { rerender } = render(<BrandHeader />);

    screen.getByRole('img').dispatchEvent(new Event('error'));
    await waitFor(() => expect(screen.queryByRole('img')).not.toBeInTheDocument());
    expect(screen.getByText('PF')).toBeInTheDocument();

    conClinica({ ...CLINICA, logoArchivoUrl: '/public/clinicas/clinica-1/logo?v=nuevo0001' });
    rerender(<BrandHeader />);
    expect(await screen.findByRole('img')).toHaveAttribute('src', expect.stringContaining('v=nuevo0001'));
  });

  it('sin clínica muestra «Clinipet» y pinta los hijos a la derecha', () => {
    conClinica(null);
    render(
      <BrandHeader>
        <a href="/login">Iniciar sesión</a>
      </BrandHeader>,
    );
    expect(screen.getByText('Clinipet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toBeInTheDocument();
  });
});
