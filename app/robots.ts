import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
    return {
        rules: {
            userAgent: '*',
            allow: '/',
            disallow: ['/api/', '/admin/', '/dashboard/', '/auth/'],
        },
        sitemap: 'https://ledger.thekada.in/sitemap.xml',
    };
}
