/** Where a new account is in its first minutes, kept in this browser only. */
const SETUP = 'kada:setup';
const FIRST = 'kada:first';

/** Marks an account as still to go through setup; the dashboard sends it to /onboarding until then. */
export const startSetup = (vendorId: string) => localStorage.setItem(SETUP, vendorId);
export const setupPending = (vendorId: string) => localStorage.getItem(SETUP) === vendorId;
export const finishSetup = () => localStorage.removeItem(SETUP);

/** The form to open on arrival, for "What would you like to do first?". */
export const openFirst = (form: 'customer' | 'supplier') => sessionStorage.setItem(FIRST, form);
export function takeFirst(form: 'customer' | 'supplier') {
    if (sessionStorage.getItem(FIRST) !== form) return false;
    sessionStorage.removeItem(FIRST);
    return true;
}
