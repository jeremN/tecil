export const KINDS = ['fond', 'style', 'source'] as const;
export type Kind = (typeof KINDS)[number];

export const STATUSES = ['open', 'done', 'ignored'] as const;
export type Status = (typeof STATUSES)[number];

/** Le passage visé : la citation, et ce qui l'entoure pour départager deux passages identiques. */
export interface Anchor {
  quote: string;
  before: string;
  after: string;
}

export interface Remark {
  id: string;
  docId: string;
  kind: Kind;
  body: string;
  anchor: Anchor;
  status: Status;
  createdAt: string;
  updatedAt: string;
}

export const isKind = (v: unknown): v is Kind => KINDS.includes(v as Kind);
export const isStatus = (v: unknown): v is Status => STATUSES.includes(v as Status);
