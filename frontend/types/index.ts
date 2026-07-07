export interface ContactMethod {
  id: number;
  type: "phone" | "email" | "telegram" | "instagram" | "other";
  value: string;
  label: string | null;
}

export type PlaceKind = "birth" | "study";

export interface Place {
  id: number;
  kind: PlaceKind;
  lat: number;
  lng: number;
  label: string;
}

export interface Person {
  id: number;
  name: string;
  avatar_path: string | null;
  birthday: string | null;
  notes: string;
  lat: number;
  lng: number;
  place_label: string;
  contacts: ContactMethod[];
  places: Place[];
  tag_ids: number[];
  created_at: string;
  updated_at: string;
}

export interface Tag {
  id: number;
  name: string;
  color: string;
}

export interface Connection {
  id: number;
  from_person_id: number;
  to_person_id: number;
  label: string | null;
  created_at: string;
}

export interface GeoResult {
  label: string;
  lat: number;
  lng: number;
}

export interface UserOut {
  id: number;
  email: string;
  name: string;
}
