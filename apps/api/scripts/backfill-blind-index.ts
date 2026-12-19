/**
 * Fills listings.registration_hash / vin_hash for rows written before the fraud-monitoring migration.
 * Safe to run more than once (only rows with a value but no hash are touched).
 *   npm run db:backfill-hashes -w @carmarket/api
 */
import { blindIndex, decrypt } from '../src/lib/crypto.js';
import { prisma } from '../src/lib/prisma.js';

let updated = 0;
for (;;) {
  const batch = await prisma.listing.findMany({
    where: { OR: [{ registrationNumber: { not: null }, registrationHash: null }, { vin: { not: null }, vinHash: null }] },
    select: { id: true, registrationNumber: true, vin: true },
    take: 500,
  });
  if (!batch.length) break;
  for (const l of batch) {
    await prisma.listing.update({
      where: { id: l.id },
      data: {
        registrationHash: l.registrationNumber ? blindIndex('registration', decrypt(l.registrationNumber)) : null,
        vinHash: l.vin ? blindIndex('vin', decrypt(l.vin)) : null,
      },
    });
    updated++;
  }
}
console.log(`Backfilled blind indexes on ${updated} listings`);
await prisma.$disconnect();
