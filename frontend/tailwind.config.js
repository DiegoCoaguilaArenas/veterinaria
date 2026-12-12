/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      // Tipografía del diseño de Figma: Inter para todo el texto y Poppins SemiBold para la marca.
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        marca: ['Poppins', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      // Marca blanca: los colores salen de variables CSS con canales RGB ("r g b"),
      // que TenantProvider reemplaza en runtime con los colores de la clínica.
      // El formato `<alpha-value>` permite usar opacidad: bg-primary/10, ring-primary/40...
      colors: {
        // Neutros con un matiz verdoso (los del diseño): todas las clases gray-* de la app los heredan.
        gray: {
          50: '#f7f8f2',
          100: '#edf0e5',
          200: '#e1e7d9',
          300: '#d3ddd0',
          400: '#9aa89c',
          500: '#6b7a6c',
          600: '#586859',
          700: '#3f5444',
          800: '#244735',
          900: '#183f34',
        },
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
