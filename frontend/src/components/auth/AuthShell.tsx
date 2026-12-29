import { ReactNode } from 'react';
import { motion } from 'framer-motion';

interface AuthShellProps {
  index: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  asideTitle: string;
  asidePoints: string[];
  children: ReactNode;
}

export function AuthShell({
  index,
  eyebrow,
  title,
  subtitle,
  asideTitle,
  asidePoints,
  children,
}: AuthShellProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      className="mx-auto grid w-full max-w-5xl grid-cols-1 border border-swiss-black bg-white lg:grid-cols-12"
    >
      <div className="flex min-w-0 flex-col justify-between border-b border-swiss-black bg-swiss-surface p-4 sm:p-8 lg:col-span-5 lg:border-b-0 lg:border-r">
        <div className="space-y-4 sm:space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-swiss-line pb-3 sm:pb-4">
            <span className="font-mono text-xs font-bold tracking-[0.16em] text-swiss-red">
              {index}
            </span>
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-swiss-muted">
              {eyebrow}
            </span>
          </div>

          <div className="space-y-2.5 sm:space-y-3">
            <h1 className="font-display text-2xl font-bold leading-tight tracking-tight text-swiss-black sm:text-3xl">
              {title}
            </h1>
            <p className="text-sm leading-relaxed text-swiss-muted">{subtitle}</p>
          </div>
        </div>

        <div className="mt-6 space-y-3 border-t border-swiss-line pt-5 sm:mt-8 sm:pt-6">
          <p className="font-display text-xs font-bold uppercase tracking-[0.14em] text-swiss-black">
            {asideTitle}
          </p>
          <ul className="space-y-2">
            {asidePoints.map((point) => (
              <li
                key={point}
                className="flex items-start gap-2.5 text-xs leading-relaxed text-swiss-muted"
              >
                <span
                  className="mt-1.5 inline-block h-1.5 w-1.5 shrink-0 bg-swiss-red"
                  aria-hidden="true"
                />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="min-w-0 p-4 sm:p-8 lg:col-span-7">{children}</div>
    </motion.div>
  );
}
