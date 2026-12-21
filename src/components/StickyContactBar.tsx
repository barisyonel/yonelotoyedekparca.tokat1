'use client';

import PhoneIcon from '@mui/icons-material/Phone';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';

const PHONE_NUMBER = '+905542597273';

/** Mobilde ekranın altına sabitlenen "Ara" ve "WhatsApp" çubuğu (md ve üstünde gizli). */
export default function StickyContactBar() {
  const whatsappNumber = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '905542597273';

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-[1000] flex md:hidden shadow-[0_-4px_16px_rgba(0,0,0,0.15)]"
      role="navigation"
      aria-label="Hızlı iletişim"
    >
      <a
        href={`tel:${PHONE_NUMBER}`}
        className="flex flex-1 items-center justify-center gap-2 bg-primary py-3.5 text-base font-bold text-white active:bg-red-800"
      >
        <PhoneIcon fontSize="small" />
        Hemen Ara
      </a>
      <a
        href={`https://wa.me/${whatsappNumber}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex flex-1 items-center justify-center gap-2 bg-[#25D366] py-3.5 text-base font-bold text-white active:bg-[#128C7E]"
      >
        <WhatsAppIcon fontSize="small" />
        WhatsApp
      </a>
    </div>
  );
}
