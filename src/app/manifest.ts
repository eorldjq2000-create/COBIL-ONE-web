import { MetadataRoute } from 'next';
import { getBrand } from '../config/brand';

export default function manifest(): MetadataRoute.Manifest {
  const brand = getBrand();

  return {
    name: `${brand.nameKo} (${brand.name})`,
    short_name: brand.name,
    description: brand.seo.manifestDescription,
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#000000',
    icons: [
      {
        src: brand.assets.appIcon192,
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: brand.assets.appIcon512,
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
