export type PoseCostumeKind = 'pose' | 'costume';

export interface PoseCostumeVariant {
  id: string;
  angle: string;
  angleLabel: string;
  coverUrl: string;
}

export interface PoseCostumeGroup {
  key: string;
  kind: PoseCostumeKind;
  code: string;
  title: string;
  category: string;
  series: string;
  keywords: string;
  variants: PoseCostumeVariant[];
}

export interface PoseCostumeFileRecord {
  id: string;
  kind: PoseCostumeKind;
  code: string;
  title: string;
  category: string;
  series: string;
  seriesKey: string;
  keywords: string;
  angle: string;
  angleLabel: string;
  coverPath: string;
  originalPath: string;
}
