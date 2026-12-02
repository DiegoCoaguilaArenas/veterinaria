import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import Alert from './Alert';
import Badge from './Badge';
import Button, { claseBoton } from './Button';
import Card from './Card';
import EstadoCitaBadge from './EstadoCitaBadge';
import PageHeader from './PageHeader';
import Skeleton from './Skeleton';

describe('Button', () => {
  it('es type="button" por defecto y dispara onClick', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Guardar</Button>);
    const boton = screen.getByRole('button', { name: 'Guardar' });
    expect(boton).toHaveAttribute('type', 'button');
    await user.click(boton);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('con `cargando` se deshabilita, marca aria-busy y no dispara onClick', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button cargando onClick={onClick}>Enviar</Button>);
    const boton = screen.getByRole('button', { name: 'Enviar' });
    expect(boton).toBeDisabled();
    expect(boton).toHaveAttribute('aria-busy', 'true');
    await user.click(boton);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('aplica la variante y garantiza 44 px de alto mínimo', () => {
    render(
      <>
        <Button variante="peligro">Borrar</Button>
        <Button variante="secundario">Volver</Button>
        <Button variante="fantasma">Ver</Button>
      </>,
    );
    expect(screen.getByText('Borrar')).toHaveClass('bg-red-600', 'min-h-[44px]');
    expect(screen.getByText('Volver')).toHaveClass('border-gray-300');
    expect(screen.getByText('Ver')).toHaveClass('hover:bg-gray-100');
  });

  it('pinta el icono (componente) antes del texto, decorativo', () => {
    const { container } = render(<Button icono={Plus}>Nueva</Button>);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  it('`as={Link}` da aspecto de botón a un enlace', () => {
    render(
      <MemoryRouter future={{ v7_startTransition: false, v7_relativeSplatPath: true }}>
        <Button as={Link} to="/cuenta/citas">
          Mis citas
        </Button>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Mis citas' })).toHaveAttribute('href', '/cuenta/citas');
  });

  it('claseBoton se puede usar en un <Link> directamente', () => {
    expect(claseBoton({ variante: 'primario' })).toContain('bg-primary');
  });
});

describe('Alert', () => {
  it('los errores usan role="alert" y el resto role="status"', () => {
    render(
      <>
        <Alert tipo="error">Falló</Alert>
        <Alert tipo="aviso" titulo="Ojo">Tu sesión expiró</Alert>
      </>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Falló');
    const estado = screen.getByRole('status');
    expect(estado).toHaveTextContent('Ojo');
    expect(estado).toHaveTextContent('Tu sesión expiró');
  });
});

describe('Badge, EstadoCitaBadge, Card, Skeleton', () => {
  it('Badge aplica el tono', () => {
    render(<Badge tono="exito">Activo</Badge>);
    expect(screen.getByText('Activo')).toHaveClass('bg-green-100');
  });

  it.each([
    ['PENDIENTE', 'Pendiente'],
    ['CONFIRMADA', 'Confirmada'],
    ['EN_CURSO', 'En curso'],
    ['COMPLETADA', 'Completada'],
    ['CANCELADA', 'Cancelada'],
    ['NO_ASISTIO', 'No asistió'],
    ['RECHAZADA', 'Rechazada'],
  ])('EstadoCitaBadge %s -> "%s"', (estado, etiqueta) => {
    render(<EstadoCitaBadge estado={estado} />);
    expect(screen.getByText(etiqueta)).toBeInTheDocument();
  });

  it('EstadoCitaBadge RECHAZADA lleva borde punteado además del color (no depende solo del color)', () => {
    render(<EstadoCitaBadge estado="RECHAZADA" />);
    expect(screen.getByText('Rechazada')).toHaveClass('border-dashed');
    render(<EstadoCitaBadge estado="PENDIENTE" />);
    expect(screen.getByText('Pendiente')).not.toHaveClass('border-dashed');
  });

  it('EstadoCitaBadge con un estado desconocido no se rompe', () => {
    render(<EstadoCitaBadge estado="RARO" />);
    expect(screen.getByText('Sin estado')).toBeInTheDocument();
  });

  it('Card admite `as` y Skeleton es decorativo', () => {
    const { container } = render(
      <>
        <Card as="section" aria-label="Resumen">contenido</Card>
        <Skeleton className="h-4 w-20" />
      </>,
    );
    expect(screen.getByRole('region', { name: 'Resumen' })).toBeInTheDocument();
    expect(container.querySelector('[aria-hidden="true"].animate-pulse')).toHaveClass('h-4', 'w-20');
  });
});

describe('PageHeader', () => {
  it('muestra el h1, la descripción y las acciones, y fija document.title', () => {
    const { unmount } = render(
      <PageHeader titulo="Mis citas" descripcion="Próximas e historial" acciones={<button>Nueva</button>} />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Mis citas' })).toBeInTheDocument();
    expect(screen.getByText('Próximas e historial')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nueva' })).toBeInTheDocument();
    expect(document.title).toBe('Mis citas · Clinipet');

    const anterior = document.title;
    unmount();
    expect(document.title).not.toBe(anterior);
  });
});
