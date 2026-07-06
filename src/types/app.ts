// AUTOMATICALLY GENERATED TYPES - DO NOT EDIT

export type LookupValue = { key: string; label: string };
export type GeoLocation = { lat: number; long: number; info?: string };

export type AttachmentType = 'file' | 'note' | 'url' | 'json';
export interface Attachment {
  id: string;
  type: AttachmentType;
  label: string | null;
  value: string | null;
  active: boolean;
  createdat?: string | null;
  updatedat?: string | null;
}

export interface AttachmentInput {
  type: AttachmentType;
  label?: string;
  value: string;
  active?: boolean;
}

export interface Patienten {
  record_id: string;
  createdat: string;
  updatedat: string | null;
  fields: {
    vorname?: string;
    nachname?: string;
    geburtsdatum?: string; // Format: YYYY-MM-DD oder ISO String
    telefon?: string;
    email?: string;
    notizen?: string;
  };
}

export interface Termine {
  record_id: string;
  createdat: string;
  updatedat: string | null;
  fields: {
    patient?: string; // applookup -> URL zu 'Patienten' Record
    behandlungsart?: LookupValue;
    datum_uhrzeit?: string; // Format: YYYY-MM-DD oder ISO String
    status?: LookupValue;
    therapeut?: string;
    terminnotizen?: string;
  };
}

export const APP_IDS = {
  PATIENTEN: '6a46310362b919fe1447589f',
  TERMINE: '6a463107fd199de6fb6258a6',
} as const;


export const LOOKUP_OPTIONS: Record<string, Record<string, {key: string, label: string}[]>> = {
  'termine': {
    behandlungsart: [{ key: "manuelle_therapie", label: "Manuelle Therapie" }, { key: "krankengymnastik", label: "Krankengymnastik" }, { key: "massage", label: "Massage" }, { key: "elektrotherapie", label: "Elektrotherapie" }, { key: "ultraschalltherapie", label: "Ultraschalltherapie" }, { key: "waermebehandlung", label: "Wärmebehandlung" }, { key: "kaeltebehandlung", label: "Kältebehandlung" }, { key: "lymphdrainage", label: "Lymphdrainage" }, { key: "atemtherapie", label: "Atemtherapie" }, { key: "sonstige", label: "Sonstige" }],
    status: [{ key: "angefragt", label: "Angefragt" }, { key: "bestaetigt", label: "Bestätigt" }, { key: "abgesagt", label: "Abgesagt" }],
  },
};

export const FIELD_TYPES: Record<string, Record<string, string>> = {
  'patienten': {
    'vorname': 'string/text',
    'nachname': 'string/text',
    'geburtsdatum': 'date/date',
    'telefon': 'string/tel',
    'email': 'string/email',
    'notizen': 'string/textarea',
  },
  'termine': {
    'patient': 'applookup/select',
    'behandlungsart': 'lookup/select',
    'datum_uhrzeit': 'date/datetimeminute',
    'status': 'lookup/radio',
    'therapeut': 'string/text',
    'terminnotizen': 'string/textarea',
  },
};

export const HUB_TOPOLOGY: Record<string, { field: string; entity: string }[]> = {
};

type StripLookup<T> = {
  [K in keyof T]: T[K] extends LookupValue | undefined ? string | LookupValue | undefined
    : T[K] extends LookupValue[] | undefined ? string[] | LookupValue[] | undefined
    : T[K];
};

// Helper Types for creating new records (lookup fields as plain strings for API)
export type CreatePatienten = StripLookup<Patienten['fields']>;
export type CreateTermine = StripLookup<Termine['fields']>;