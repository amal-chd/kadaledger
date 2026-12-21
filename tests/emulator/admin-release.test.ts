import { getFirestore } from 'firebase-admin/firestore';
import jwt from 'jsonwebtoken';
import { GET as plans, PUT as save } from '@/app/api/admin/plans/route';
import { GET as stats } from '@/app/api/admin/stats/route';
import { GET as transactions } from '@/app/api/admin/transactions/route';
import { GET as settings } from '@/app/api/admin/settings/route';
import { GET as campaigns } from '@/app/api/admin/campaigns/route';
import { PATCH as bulk } from '@/app/api/admin/vendors/bulk/route';
import { billingAccess, newTrial } from '@/lib/payments/access';
import { storeAccountToken, saveStorePurchase, ForeignStorePurchase, type StorePurchase } from '@/lib/payments/store-payments';

const db = getFirestore();
const request = (body?: object, role = 'ADMIN') => new Request('http://test/?limit=15', {
    headers: { Authorization: 'Bearer ' + jwt.sign({ role }, process.env.JWT_SECRET!) },
    method: body ? 'PUT' : 'GET', body: body ? JSON.stringify(body) : undefined,
});

test('admin views enforce roles and reading plans preserves saved edits and legacy data', async () => {
    for (const read of [plans, settings, stats, campaigns, transactions]) {
        expect([401,403]).toContain((await read(request(undefined, 'VENDOR'))).status);
        expect((await read(request())).status).toBe(200);
    }
    const legacy = db.doc('plans/legacy-for-test');
    await legacy.set({ price: 47 });
    expect((await save(request({id:'MONTHLY', price: 157}))).status).toBe(200);
    const list = await (await plans(request())).json();
    expect(list.find((p: {id:string}) => p.id === 'MONTHLY').price).toBe(157);
    expect((await legacy.get()).exists).toBe(true);
});

test('trial, manual upgrade, store ownership, restore and refund', async () => {
    const vendor = db.collection('vendors').doc();
    await vendor.set({ ...newTrial(new Date()), createdAt: new Date() });
    const access = async () => billingAccess((await vendor.get()).data()!).planType;
    expect(await access()).toBe('TRIAL');
    expect((await bulk(request({vendorIds:[vendor.id],action:'SET_PLAN',value:'MONTHLY'}))).status).toBe(200);
    expect(await access()).toBe('MONTHLY');
    const purchase: StorePurchase = { source:'PLAY_STORE', id:vendor.id, planType:'LIFETIME', checkedAt:1,
        accountToken:await storeAccountToken(db,vendor.id), autoRenews:false, status:'ACTIVE', endDate:null };
    await saveStorePurchase(db,purchase,vendor.id);
    await saveStorePurchase(db,purchase,vendor.id);
    expect(await access()).toBe('LIFETIME');
    await expect(saveStorePurchase(db,purchase,'other')).rejects.toThrow(ForeignStorePurchase);
    await saveStorePurchase(db,{ ...purchase, checkedAt:2, status:'EXPIRED' });
    await saveStorePurchase(db,purchase);
    expect(await access()).toBe('MONTHLY');
});
