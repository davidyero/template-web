// Sin imports: también lo lee vite.config.ts para el manifest de la PWA.

/** Color de marca: `primary` en claro, barra del navegador y manifest. */
export const brandColor = '#4f46e5';

/** Color de la barra del navegador en móvil (meta theme-color), por modo. */
export const themeColor = { light: brandColor, dark: '#0f1020' } as const;
