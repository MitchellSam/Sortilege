import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-[7px] py-[2px] text-[10.5px] font-[620] tracking-[0.02em] whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'bg-[var(--surface-2)] text-[var(--muted)] border border-[var(--border)]',
        move: 'bg-[rgba(99,102,241,0.13)] text-[var(--accent-bright)]',
        delete: 'bg-[var(--danger-dim)] text-[#fb7185]',
        manual: 'bg-[var(--warning-dim)] text-[#fbbf24]',
        pending: 'bg-[var(--surface-2)] text-[var(--muted)] border border-[var(--border)]',
        approved: 'bg-[var(--success-dim)] text-[#4ade80]',
        rejected: 'bg-[var(--danger-dim)] text-[#f87171]',
        outline: 'border border-[var(--border)] text-[var(--text-2)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
