import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

interface AlertBannerProps {
  variant: 'error' | 'success' | 'info';
  message: string;
}

export function AlertBanner({ variant, message }: AlertBannerProps) {
  const styles = {
    error: 'border-swiss-red bg-white text-swiss-red',
    success: 'border-swiss-black bg-swiss-surface text-swiss-black',
    info: 'border-swiss-line bg-swiss-surface text-swiss-ink',
  }[variant];

  const Icon =
    variant === 'error'
      ? AlertCircle
      : variant === 'success'
        ? CheckCircle2
        : Info;

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-3 border px-4 py-3 text-xs leading-relaxed ${styles}`}
    >
      <Icon
        className={`mt-0.5 h-4 w-4 shrink-0 ${
          variant === 'success' ? 'text-swiss-red' : ''
        }`}
      />
      <span>{message}</span>
    </div>
  );
}
