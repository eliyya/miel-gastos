'use client'

import { cn } from 'cn'
import {
    BookOpen,
    ChartNoAxesCombined,
    HandCoins,
    ReceiptText,
    Settings2,
    ShoppingBag,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { buttonVariants } from '@/components/ui/button'

const links = [
    { href: '/', label: 'Estadísticas', icon: ChartNoAxesCombined },
    { href: '/expenses', label: 'Gastos', icon: ReceiptText },
    { href: '/sales', label: 'Ventas', icon: ShoppingBag },
    { href: '/commissions', label: 'Comisiones', icon: HandCoins },
    { href: '/sales/catalog', label: 'Catálogos', icon: BookOpen },
    { href: '/settings', label: 'Mi cuenta', icon: Settings2 },
]

export function AppNav() {
    const pathname = usePathname()
    return (
        <nav
            aria-label="Navegación principal"
            className="grid w-full grid-cols-3 gap-0.5 pb-1 min-[360px]:grid-cols-6 md:flex md:w-auto md:gap-1"
        >
            {links.map(({ href, label, icon: Icon }) => (
                <Link
                    key={href}
                    href={href}
                    aria-current={pathname === href ? 'page' : undefined}
                    className={cn(
                        buttonVariants({ variant: 'ghost' }),
                        'h-auto min-w-0 flex-col gap-1 px-0.5 py-2 text-[9px] text-muted-foreground min-[420px]:text-[10px] md:h-10 md:flex-row md:gap-1.5 md:px-2.5 md:text-sm lg:px-3',
                        pathname === href &&
                            'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 hover:text-primary-foreground',
                    )}
                >
                    <Icon aria-hidden="true" />
                    {label}
                </Link>
            ))}
        </nav>
    )
}
