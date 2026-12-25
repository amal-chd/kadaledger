const PLAN: Record<string, string> = { FREE: 'Free', TRIAL: 'Trial', MONTHLY: 'Monthly', YEARLY: 'Yearly', LIFETIME: 'Lifetime' };

/** One readable line for an admin_audit entry. */
export function auditText(a: Record<string, unknown>): string {
    const shop = (a.vendorName as string) || 'a shop';
    const names = Array.isArray(a.vendorNames) ? (a.vendorNames as string[]) : null;
    const ids = Array.isArray(a.vendorIds) ? a.vendorIds.length : 0;
    const many = ids === 1 ? names?.[0] ?? '1 shop' : `${ids} shops`;
    const fields = Array.isArray(a.fields) ? (a.fields as string[]) : [];
    switch (a.action) {
        case 'SET_PLAN': return `Set ${many} to ${PLAN[String(a.value)] ?? a.value}`;
        case 'SET_STATUS': return `${a.value === 'SUSPENDED' ? 'Suspended' : 'Reactivated'} ${many}`;
        case 'UPDATE_VENDOR': {
            if (a.planType) return `Set ${shop} to ${PLAN[String(a.planType)] ?? a.planType}`;
            if (a.status) return `${a.status === 'SUSPENDED' ? 'Suspended' : 'Reactivated'} ${shop}`;
            return `Edited ${shop}${fields.length ? ` (${fields.map(f => f.replace(/([A-Z])/g, ' $1').toLowerCase()).join(', ')})` : ''}`;
        }
        case 'CLOSE_ACCOUNT': return `Closed ${shop}`;
        case 'UPDATE_PLAN': return `Changed the ${PLAN[String(a.planId)] ?? a.planId} plan${typeof a.price === 'number' ? ` (price ₹${a.price})` : ''}`;
        case 'UPDATE_SETTINGS':
            if (typeof a.maintenanceMode === 'boolean') return `Turned maintenance mode ${a.maintenanceMode ? 'on' : 'off'}`;
            return `Changed settings${fields.length ? ` (${fields.join(', ')})` : ''}`;
        default: return String(a.action ?? 'Change').replace(/_/g, ' ').toLowerCase();
    }
}
