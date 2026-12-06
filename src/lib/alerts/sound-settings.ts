import { supabase } from "@/lib/supabase";
import { DEFAULT_CUSTOMER, DEFAULT_TEAM, SOUNDS } from "@/lib/alerts/sounds";

export type SoundSettings = { team_sound: string; customer_sound: string; team_volume: number; customer_volume: number };

export const DEFAULT_SOUND_SETTINGS: SoundSettings = {
  team_sound: DEFAULT_TEAM,
  customer_sound: DEFAULT_CUSTOMER,
  team_volume: 75,
  customer_volume: 30,
};

/** Se dispara al guardar en el panel para que las alertas de esta pestaña recarguen la configuración. */
export const SOUNDS_CHANGED_EVENT = "crj-sounds-changed";

export const TEAM_MUTE_KEY = "crj-team-mute"; // silencio solo en este dispositivo

const num = (v: unknown, d: number) => (typeof v === "number" && v >= 0 && v <= 100 ? v : d);
const known = (id: unknown, d: string) => (typeof id === "string" && SOUNDS.some((s) => s.id === id) ? id : d);

/** Lee la configuración pública. Si la migración aún no existe, se usan los valores por defecto. */
export async function fetchSoundSettings(): Promise<SoundSettings> {
  if (!supabase) return DEFAULT_SOUND_SETTINGS;
  const { data, error } = await supabase.from("alert_settings").select("*").eq("id", 1).maybeSingle();
  if (error || !data) return DEFAULT_SOUND_SETTINGS;
  return {
    team_sound: known(data.team_sound, DEFAULT_TEAM),
    customer_sound: known(data.customer_sound, DEFAULT_CUSTOMER),
    team_volume: num(data.team_volume, 75),
    customer_volume: num(data.customer_volume, 30),
  };
}

export const teamMuted = (): boolean => {
  try {
    return localStorage.getItem(TEAM_MUTE_KEY) === "1";
  } catch {
    return false;
  }
};