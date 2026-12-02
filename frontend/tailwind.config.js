/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      // Marca blanca: los colores salen de variables CSS con canales RGB ("r g b"),
      // que TenantProvider reemplaza en runtime con los colores de la clínica.
      // El formato `<alpha-value>` permite usar opacidad: bg-primary/10, ring-primary/40...
      colors: {
        primary: {
          DEFAULT: 'rgb(var(--color-primary) / <alpha-value>)',
          // Texto legible sobre el color primario (blanco u oscuro según luminancia).
          foreground: 'rgb(var(--color-on-primary) / <alpha-value>)',
        },
        secondary: {
          DEFAULT: 'rgb(var(--color-secondary) / <alpha-value>)',
          // Texto legible sobre el color secundario (se calcula igual que el del primario).
          foreground: 'rgb(var(--color-on-secondary) / <alpha-value>)',
        },
      },
    },
  },
  plugins: [],
};
