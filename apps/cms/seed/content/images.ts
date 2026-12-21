/** Imágenes de la web actual de la empresa que la siembra descarga a la biblioteca de medios. */
const uploads = 'https://illapa.com/wp-content/uploads/'
export const images = {
  logo: ['2022/04/logo-illapa-colores.png', 'Illapa Culturas Andinas'],
  machuPicchu: ['2026/09/MachuPichuHome4.webp', 'Machu Picchu'],
  moray: ['2026/06/Moray-1.webp', 'Moray'],
  cusco: ['2026/05/Cusco.webp', 'Cusco'],
  qoricancha: ['2026/05/Qoricancha-Cusco.webp', 'Qoricancha, Cusco'],
  sacsayhuaman: ['2026/07/sacsaywaman2.webp', 'Sacsayhuamán'],
  pisac: ['2026/05/Ruinas-Pisac-1.webp', 'Pisac'],
  ollantaytambo: ['2026/06/Ollantaytambo-Fortaleza.webp', 'Ollantaytambo'],
  train: ['2026/05/Tren-a-Machu-Picchu-1.webp', 'PeruRail · Machu Picchu'],
  citadel: ['2026/05/Machu-Picchu2.webp', 'Machu Picchu'],
  maras: ['2026/06/Salineras-de-Maras.webp', 'Salineras de Maras'],
  vinicunca: ['2026/05/Vinicunca-1.webp', 'Vinicunca'],
  toritos: ['2026/07/Toritos.webp', 'Toritos de Pucará'],
  quality: ['2026/05/Quality-Control.webp', 'Illapa'],
  tailorMade: ['2026/05/TAILOR-MADE-TRIPS-1.webp', 'Illapa'],
  guides: ['2026/04/PASSIONATE-GUIDES-1.webp', 'Illapa'],
  community: ['2026/04/RESPECT-FOR-THE-COMMUNITY.webp', 'Illapa'],
  environment: ['2026/04/RESPECT-FOR-THE-ENVIRONMENT.webp', 'Illapa'],
  safeTravel: ['2026/04/safe-travel.webp', 'Safe Travels'],
  iso9001: ['2026/04/ISO-9001.webp', 'ISO 9001'],
  tourCert: ['2026/05/Logo-TourCert-1.webp', 'TourCert'],
  iata: ['2026/04/logo-IATA-1.webp', 'IATA'],
  blogTrain: ['2025/05/tren-a-Machu-Pichu.jpg', 'PeruRail'],
  blogExpedition: ['2025/05/vieja-en-tren.jpg', 'PeruRail Expedition'],
  blogVistadome: ['2025/05/Tren-Peru-Rail.jpg', 'PeruRail Vistadome'],
  advisor: ['2026/11/Jhosep.webp', 'Jhosep'],
} as const satisfies Record<string, readonly [string, string]>
export type ImageKey = keyof typeof images
export const imageUrl = (key: ImageKey) => uploads + images[key][0]
