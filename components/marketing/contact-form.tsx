'use client';

import { useState } from 'react';
import { ArrowBubble, cx } from './ui';

const SUPPORT = 'support@thekada.in';
const TOPICS = ['Getting started', 'GST invoices', 'Inventory', 'Billing and plans', 'Password reset', 'Something else'];

/**
 * Contact form. There is no mail-sending backend yet, so instead of pretending
 * to send (the old form showed "Message sent" and sent nothing), it opens the
 * visitor's email app with the message filled in, addressed to support.
 */
export default function ContactForm() {
    const [f, setF] = useState({ name: '', phone: '', topic: TOPICS[0], message: '' });
    const [opened, setOpened] = useState(false);
    const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        const subject = `${f.topic} — ${f.name}`.slice(0, 120);
        const body = `${f.message.trim()}\n\n— ${f.name}${f.phone ? `\nPhone: ${f.phone}` : ''}`;
        window.location.href = `mailto:${SUPPORT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        setOpened(true);
    };
    const input = 'w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-ink outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/10';

    return (
        <form onSubmit={submit} className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-700">Your name
                    <input required value={f.name} onChange={set('name')} autoComplete="name" className={cx(input, 'mt-1.5')} />
                </label>
                <label className="block text-sm font-medium text-slate-700">Phone (optional)
                    <input value={f.phone} onChange={set('phone')} type="tel" inputMode="tel" autoComplete="tel" className={cx(input, 'mt-1.5')} />
                </label>
            </div>
            <label className="block text-sm font-medium text-slate-700">Topic
                <select value={f.topic} onChange={set('topic')} className={cx(input, 'mt-1.5')}>{TOPICS.map((t) => <option key={t}>{t}</option>)}</select>
            </label>
            <label className="block text-sm font-medium text-slate-700">Message
                <textarea required rows={5} maxLength={2000} value={f.message} onChange={set('message')} placeholder="How can we help?" className={cx(input, 'mt-1.5 resize-y')} />
            </label>
            <button type="submit" className="group inline-flex h-12 w-full items-center justify-between rounded-full bg-ink pl-6 pr-2 text-[15px] font-semibold text-white transition-colors hover:bg-ink-soft sm:w-auto sm:gap-6">
                Write the email
                <ArrowBubble className="bg-sun text-ink" />
            </button>
            <p className="text-sm text-slate-500" aria-live="polite">
                {opened
                    ? <>Your email app should have opened with the message. If it didn’t, email us at <a className="font-semibold text-brand-strong underline" href={`mailto:${SUPPORT}`}>{SUPPORT}</a>.</>
                    : <>This opens your email app with the message filled in — nothing is sent until you press send there.</>}
            </p>
        </form>
    );
}
