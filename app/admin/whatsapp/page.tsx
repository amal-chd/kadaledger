'use client';

import { MessageSquare } from 'lucide-react';
import { WHATSAPP_TEMPLATES } from '@/lib/whatsapp-templates';
import { Badge, Card, CopyButton, PageHeader } from '@/components/admin/ui';

/** Read-only list of the WhatsApp message templates the product sends. */
export default function WhatsAppTemplates() {
    return (
        <>
            <PageHeader
                title="WhatsApp templates"
                description="The messages Kada Ledger sends on WhatsApp. They are defined in code and must be approved in Meta Business Manager before use."
            />
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {WHATSAPP_TEMPLATES.map(t => (
                    <Card key={t.id} className="flex flex-col">
                        <div className="flex items-start justify-between gap-2">
                            <span className="grid h-9 w-9 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><MessageSquare className="h-4 w-4" aria-hidden /></span>
                            <Badge tone={t.status === 'APPROVED' ? 'green' : 'amber'} dot>{String(t.status).toLowerCase()}</Badge>
                        </div>
                        <h2 className="mt-3 text-[15px] font-semibold text-slate-900">{t.name}</h2>
                        <p className="text-xs text-slate-500">{t.language === 'en' ? 'English' : 'Malayalam'} · <span className="font-mono">{t.id}</span></p>
                        <div className="relative mt-3 flex-1 rounded-lg bg-slate-50 p-3 pr-9">
                            <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-slate-700">{t.content}</p>
                            <span className="absolute right-1 top-1"><CopyButton value={t.content} label="Copy template text" /></span>
                        </div>
                        {t.variables.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-1.5">
                                {t.variables.map(v => <span key={v} className="rounded-full bg-sky-50 px-2 py-0.5 font-mono text-[11px] text-sky-700 ring-1 ring-inset ring-sky-200">{`{{${v}}}`}</span>)}
                            </div>
                        )}
                    </Card>
                ))}
            </div>
        </>
    );
}
