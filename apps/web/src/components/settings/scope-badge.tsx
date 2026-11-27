import { Smartphone, Users } from 'lucide-react';

import { cn } from '@/lib/utils';

type ScopeBadgeProps = {
    scope: 'device' | 'room';
    label: string;
    className?: string;
};

export function ScopeBadge({ scope, label, className }: ScopeBadgeProps) {
    const Icon = scope === 'device' ? Smartphone : Users;

    return (
        <span
            className={cn(
                'inline-flex min-w-0 max-w-full shrink items-center gap-1 overflow-hidden rounded-md px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide',
                scope === 'device'
                    ? 'bg-muted text-muted-foreground'
                    : 'bg-primary/10 text-primary',
                className,
            )}
        >
            <Icon className="h-3 w-3 shrink-0" aria-hidden />
            <span className="min-w-0 truncate">{label}</span>
        </span>
    );
}
