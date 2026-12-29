import { Outlet } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Navbar } from './Navbar';
import { Footer } from './Footer';

export function MainLayout() {
  return (
    <div className="flex min-h-screen w-full flex-col overflow-x-clip bg-white text-swiss-black">
      <Navbar />
      <motion.main
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        className="flex-1 min-w-0"
      >
        <div className="mx-auto w-full max-w-7xl px-3 py-5 sm:px-6 sm:py-8 lg:px-8 xl:max-w-[1440px] 2xl:max-w-[1600px]">
          <Outlet />
        </div>
      </motion.main>
      <Footer />
    </div>
  );
}
