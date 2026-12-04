export const version = 1;
export const collections = [
  'medications',
  'schedules',
  'packages',
  'movements',
  'occurrences',
  'prescriptionRequests',
  'prescriptionItems',
];
export function emptyState() {
  return {
    settings: {
      id: 'settings',
      patientFirstName: '',
      patientLastName: '',
      doctorLastName: '',
      doctorGender: 'F',
      leadBusinessDays: 5,
      groupingDays: 7,
      theme: 'system',
      mode: 'advanced',
      includeRemainingDays: false,
    },
    metadata: { id: 'metadata', schemaVersion: version, revision: 0, lastReconciledDate: null },
    ...Object.fromEntries(collections.map((k) => [k, []])),
  };
}
export function upgrade(db, oldVersion) {
  if (oldVersion !== 0) throw Error('Versione del database incompatibile.');
  const indices = {
    medications: ['status', 'name'],
    schedules: [['medicationId', 'validFrom']],
    packages: ['medicationId', 'purchaseDate'],
    movements: [['medicationId', 'effectiveDate'], 'packageId', 'occurrenceId'],
    occurrences: [['medicationId', 'date']],
    prescriptionRequests: ['sentAt'],
    prescriptionItems: ['requestId', 'medicationId', 'status'],
  };
  for (const key of [...collections, 'settings', 'metadata']) {
    const store = db.createObjectStore(key, { keyPath: 'id' });
    for (const index of indices[key] || []) store.createIndex([index].flat().join('_'), index);
  }
}
