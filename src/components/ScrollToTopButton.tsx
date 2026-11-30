import { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';

export function ScrollToTopButton() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > 300);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label="Прокрутить наверх"
      title="Наверх"
      className={`fixed left-4 bottom-safe-fab z-30 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-[#141821]/90 text-zinc-200 shadow-lg shadow-black/60 backdrop-blur-md transition-all duration-200 hover:border-[#E53935]/60 hover:bg-[#E53935] hover:text-white active:scale-95 md:bottom-6 md:left-6 ${
        visible
          ? 'translate-y-0 opacity-100 pointer-events-auto'
          : 'translate-y-4 opacity-0 pointer-events-none'
      }`}
    >
      <ArrowUp className="h-5 w-5" />
    </button>
  );
}
