import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius)] text-sm font-medium transition-all disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg:not([class*=\'size-\'])]:size-4 shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-[var(--accent)] text-white hover:bg-[var(--accent-bright)]',
        destructive: 'bg-[var(--danger)] text-white hover:brightness-110',
        outline: 'border border-[var(--border)] bg-transparent text-[var(--text-2)] hover:bg-[var(--surface)] hover:text-[var(--text)]',
        secondary: 'bg-[var(--surface-2)] text-[var(--text-2)] hover:bg-[var(--surface-hover)]',
        ghost: 'text-[var(--text-2)] hover:bg-[var(--surface)] hover:text-[var(--text)]',
        link: 'text-[var(--accent-bright)] underline-offset-4 hover:underline',
        approve: 'bg-[var(--success)] text-[#052e16] hover:brightness-110',
        reject: 'border border-[rgba(239,68,68,0.5)] bg-transparent text-[#fb7185] hover:bg-[var(--danger-dim)] hover:border-[var(--danger)]',
      },
      size: {
        default: 'h-8 px-3 py-1.5 text-xs',
        sm: 'h-7 px-2.5 text-xs',
        lg: 'h-10 px-4 text-sm',
        icon: 'size-8',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
