import { cva, type VariantProps } from "class-variance-authority";
import { forwardRef } from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-[background,color,box-shadow,transform] duration-150 ease-[var(--e-standard)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-accent text-accent-contrast hover:bg-teal-deep shadow-xs",
        secondary: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-sunken",
        ghost: "text-ink-2 hover:text-ink hover:bg-sunken",
        soft: "bg-accent-soft text-accent hover:bg-mint",
        human: "bg-human-soft text-[color:var(--s-human)] hover:bg-coral-soft border border-transparent",
        danger: "bg-crit-soft text-crit hover:bg-crit hover:text-white",
      },
      size: {
        sm: "h-8 px-3 text-[13px] rounded-sm",
        md: "h-9 px-4 text-sm rounded-md",
        lg: "h-11 px-5 text-[15px] rounded-lg",
        xl: "h-12 px-6 text-base rounded-xl",
        icon: "h-9 w-9 rounded-md",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ className, variant, size, ...props }, ref) {
  return <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});
