export { generateMetadata, default } from '@/app/products/[slug]/page';

// Segment config re-export edilemez; değer products/[slug]/page.tsx ile aynı olmalı.
export const revalidate = 900;
