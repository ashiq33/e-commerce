import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type LabelHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-none text-sm font-medium tracking-wide transition-colors disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-charcoal text-ivory hover:bg-gold-dark',
        gold: 'bg-gold text-charcoal hover:bg-gold-dark hover:text-ivory',
        outline: 'border border-charcoal bg-transparent text-charcoal hover:bg-charcoal hover:text-ivory',
        ghost: 'hover:bg-beige',
        link: 'text-charcoal underline underline-offset-4 hover:text-gold-dark',
      },
      size: { default: 'h-11 px-6', sm: 'h-9 px-4', lg: 'h-12 px-8 text-base', icon: 'h-10 w-10' },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, type = 'button', ...props }, ref) => (
  <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
));
Button.displayName = 'Button';
export { buttonVariants };

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn('flex h-11 w-full border border-charcoal/30 bg-white px-3 text-sm placeholder:text-charcoal/40 focus-visible:border-gold disabled:opacity-50', className)} {...props} />
));
Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn('flex min-h-[88px] w-full border border-charcoal/30 bg-white px-3 py-2 text-sm placeholder:text-charcoal/40 focus-visible:border-gold', className)} {...props} />
));
Textarea.displayName = 'Textarea';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...props }, ref) => (
  <select ref={ref} className={cn('h-11 w-full border border-charcoal/30 bg-white px-3 text-sm focus-visible:border-gold disabled:opacity-50', className)} {...props} />
));
Select.displayName = 'Select';

export const Label = ({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) => (
  <label className={cn('mb-1.5 block text-xs font-medium uppercase tracking-wider text-charcoal/70', className)} {...props} />
);

export const Badge = ({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) => (
  <span className={cn('inline-block bg-charcoal px-2 py-0.5 text-[11px] font-medium uppercase tracking-wider text-ivory', className)} {...props} />
);

export const Skeleton = ({ className }: { className?: string }) => <div className={cn('animate-pulse bg-beige', className)} aria-hidden />;

export const FieldError = ({ message }: { message?: string }) => (message ? <p role="alert" className="mt-1 text-xs text-red-700">{message}</p> : null);
