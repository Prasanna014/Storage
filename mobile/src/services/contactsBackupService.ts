import * as Contacts from 'expo-contacts';
import { Platform } from 'react-native';
import { mynasClient } from '../api/mynasClient';

function normalizePhone(raw: string): string {
  return raw.replace(/[\s()-]/g, '').toLowerCase();
}

export async function backupPhoneContactsToNas(deviceName?: string) {
  const perm = await Contacts.requestPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Contacts permission is required to back up your phone contacts to MyNAS.');
  }

  const { data } = await Contacts.getContactsAsync({
    fields: [
      Contacts.Fields.PhoneNumbers,
      Contacts.Fields.Emails,
      Contacts.Fields.Company,
      Contacts.Fields.Note,
    ],
  });

  const payload = data
    .map((c) => ({
      name: (c.name || `${c.firstName || ''} ${c.lastName || ''}`.trim()).slice(0, 140),
      phones: (c.phoneNumbers || []).map((p) => String(p.number || '').trim()).filter(Boolean),
      emails: (c.emails || []).map((e) => String(e.email || '').trim()).filter(Boolean),
      ...(c.company ? { organization: String(c.company).slice(0, 120) } : {}),
      ...(c.note ? { note: String(c.note).slice(0, 300) } : {}),
    }))
    .filter((c) => c.name || c.phones.length > 0 || c.emails.length > 0);

  if (!payload.length) {
    throw new Error('No contacts were found on this phone.');
  }

  return mynasClient.backupContacts({
    deviceName: deviceName || (Platform.OS === 'ios' ? 'iPhone' : 'Android Phone'),
    contacts: payload,
    mergeExisting: true,
  });
}

export async function restoreContactsToNewPhone() {
  const perm = await Contacts.requestPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Contacts permission is required to restore your contacts onto this phone.');
  }

  const nasData = await mynasClient.contactsList();
  if (!nasData.contacts.length) {
    throw new Error('No backed-up contacts found on your Home NAS yet.');
  }

  const existing = await Contacts.getContactsAsync({
    fields: [Contacts.Fields.PhoneNumbers],
  });
  const existingKeys = new Set<string>();
  for (const c of existing.data) {
    const nameKey = (c.name || '').trim().toLowerCase();
    const firstPhone = normalizePhone(c.phoneNumbers?.[0]?.number || '');
    existingKeys.add(`${nameKey}|${firstPhone}`);
  }

  let restoredCount = 0;
  let skippedExisting = 0;

  for (const item of nasData.contacts) {
    const nameKey = item.name.trim().toLowerCase();
    const firstPhone = normalizePhone(item.phones?.[0] || '');
    const key = `${nameKey}|${firstPhone}`;
    if (existingKeys.has(key)) {
      skippedExisting += 1;
      continue;
    }

    const parts = item.name.trim().split(/\s+/);
    const firstName = parts[0] || item.name;
    const lastName = parts.length > 1 ? parts.slice(1).join(' ') : undefined;

    await Contacts.addContactAsync({
      [Contacts.Fields.ContactType]: Contacts.ContactTypes.Person,
      [Contacts.Fields.Name]: item.name,
      [Contacts.Fields.FirstName]: firstName,
      ...(lastName ? { [Contacts.Fields.LastName]: lastName } : {}),
      ...(item.organization ? { [Contacts.Fields.Company]: item.organization } : {}),
      ...(item.note ? { [Contacts.Fields.Note]: item.note } : {}),
      [Contacts.Fields.PhoneNumbers]: (item.phones || []).map((number) => ({
        label: 'mobile',
        number,
      })),
      [Contacts.Fields.Emails]: (item.emails || []).map((email) => ({
        label: 'home',
        email,
      })),
    });
    existingKeys.add(key);
    restoredCount += 1;
  }

  return {
    restoredCount,
    skippedExisting,
    totalOnNas: nasData.contacts.length,
  };
}
