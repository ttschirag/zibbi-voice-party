import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Zibbi — Live Voice Party Room',
    short_name: 'Zibbi',
    description: 'Live multi-seat voice party lounge with HD Opus audio, music, soundboard, and background listening.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0b071a',
    theme_color: '#0b071a',
    orientation: 'portrait',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  };
}
