import { db, type Contact } from '../db'
import type { HouseholdAsset, HouseholdMember, HouseholdRecord } from '../types/household'

/** Track F4: realistic Indian sample household, every row tagged `isSample: true` so it can be cleared cleanly. */
const dayIso = (offsetDays: number) => {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export async function seedSampleData(): Promise<void> {
  const now = new Date().toISOString()
  const base = { createdAt: now, updatedAt: now, isSample: true as const }
  const rohan = 'sample_member_rohan', priya = 'sample_member_priya', aarav = 'sample_member_aarav', car = 'sample_asset_swift'
  const members: HouseholdMember[] = [
    { id: rohan, name: 'Rohan Sharma', role: 'self', dob: '1988-04-12', bloodGroup: 'B+', allergies: 'Penicillin', iceName: 'Priya Sharma', icePhone: '9876500001', ...base },
    { id: priya, name: 'Priya Sharma', role: 'spouse', dob: '1990-09-03', bloodGroup: 'O+', iceName: 'Rohan Sharma', icePhone: '9876500002', ...base },
    { id: aarav, name: 'Aarav Sharma', role: 'child', dob: '2016-01-20', bloodGroup: 'B+', allergies: 'Peanuts', iceName: 'Priya Sharma', icePhone: '9876500001', ...base },
  ]
  const assets: HouseholdAsset[] = [{ id: car, type: 'vehicle', name: 'Maruti Swift', identifier: 'KA01AB1234', ...base }]
  const rec = (id: string, ownerId: string, category: HouseholdRecord['category'], subType: string, title: string, extra: Partial<HouseholdRecord>): HouseholdRecord => ({
    id: `sample_rec_${id}`, ownerId, category, subType, title, ...base, ...extra,
  })
  const records: HouseholdRecord[] = [
    rec('aadhaar', rohan, 'identity', 'aadhaar', 'Aadhaar - Rohan Sharma', { accountOrPolicyNumber: '2345 6789 0123', details: { nameOnDoc: 'Rohan Sharma' } }),
    rec('pan', rohan, 'identity', 'pan', 'PAN - Rohan Sharma', { accountOrPolicyNumber: 'ABCPS1234K' }),
    rec('passport', priya, 'identity', 'passport', 'Passport - Priya Sharma', { accountOrPolicyNumber: 'Z1234567', expiryDate: dayIso(75) }),
    rec('health', rohan, 'health', 'mediclaim', 'Star Health Insurance - Rohan Sharma', {
      institutionOrIssuer: 'Star Health', accountOrPolicyNumber: 'P/700012/01/2025/004321', expiryDate: dayIso(21),
      details: { plan_type: 'floater', sum_insured: '1000000', tpa: 'Medi Assist', toll_free: '1800 425 2255', covered_members: [rohan, priya, aarav] },
    }),
    rec('term', rohan, 'life', 'term_life', 'HDFC Life Term Plan - Rohan Sharma', {
      institutionOrIssuer: 'HDFC Life', accountOrPolicyNumber: 'TL-55012345', expiryDate: dayIso(200), nomineeName: 'Priya Sharma', nomineeStatus: 'registered',
      details: { sum_assured: '20000000', annual_premium: '24500', policy_term: 'Till age 60', toll_free: '1860 267 9999' },
    }),
    rec('motor', car, 'vehicles', 'insurance', 'ICICI Lombard Insurance - Maruti Swift', {
      institutionOrIssuer: 'ICICI Lombard', accountOrPolicyNumber: 'MOT-3001/2025', expiryDate: dayIso(12), details: { toll_free: '1800 266 9725 (24x7 RSA)' },
    }),
  ]
  await db.transaction('rw', db.household_members, db.household_assets, db.household_records, db.contacts, async () => {
    await db.household_members.bulkPut(members)
    await db.household_assets.bulkPut(assets)
    await db.household_records.bulkPut(records)
    await db.contacts.add({ name: 'Dr. Meera Iyer', relationship: 'Family Doctor', phone: '9876500003', email: '', notes: '', isSample: true, createdAt: now, updatedAt: now } as Contact)
  })
}

export async function clearSampleData(): Promise<void> {
  await db.transaction('rw', db.household_members, db.household_assets, db.household_records, db.contacts, async () => {
    await db.household_members.filter((m) => m.isSample === true).delete()
    await db.household_assets.filter((a) => a.isSample === true).delete()
    await db.household_records.filter((r) => r.isSample === true).delete()
    await db.contacts.filter((c) => c.isSample === true).delete()
  })
}
