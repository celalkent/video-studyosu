import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Class name helper (shadcn/ui convention): conditional classes, later Tailwind classes win.
export const cn = (...inputs) => twMerge(clsx(inputs));
