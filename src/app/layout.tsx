import type { Metadata, Viewport } from 'next'
import { Inter, Libre_Baskerville, Geist_Mono } from 'next/font/google'

import './globals.css'

const inter = Inter({
    variable: '--font-inter',
    subsets: ['latin'],
})

const libre = Libre_Baskerville({
    variable: '--font-libre',
    subsets: ['latin'],
    weight: ['400', '700'],
    display: 'swap',
})

const geistMono = Geist_Mono({
    variable: '--font-geist-mono',
    subsets: ['latin'],
})

export const metadata: Metadata = {
    title: 'Martín del Campo',
    description: 'Administración del negocio de miel Martín del Campo.',
    applicationName: 'Martín del Campo',
    appleWebApp: {
        capable: true,
        title: 'Martín del Campo',
        statusBarStyle: 'default',
    },
}

export const viewport: Viewport = {
    themeColor: '#44240B',
}

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode
}>) {
    return (
        <html
            lang="es"
            className={`${inter.variable} ${libre.variable} ${geistMono.variable} h-full antialiased`}
        >
            <body className="min-h-full flex flex-col">{children}</body>
        </html>
    )
}
