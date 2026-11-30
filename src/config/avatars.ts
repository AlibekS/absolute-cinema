export type AvatarIconKey =
  | 'clapper'
  | 'film'
  | 'star'
  | 'popcorn'
  | 'rocket'
  | 'sparkles'
  | 'glasses'
  | 'flame';

export interface AvatarPreset {
  id: string;
  label: string;
  icon: AvatarIconKey;
  gradient: string;
  iconColor: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: 'clapper',
    label: 'Режиссёр',
    icon: 'clapper',
    gradient: 'from-[#E53935] to-[#8E1B1B]',
    iconColor: 'text-white',
  },
  {
    id: 'film',
    label: 'Кинолента',
    icon: 'film',
    gradient: 'from-sky-500 to-blue-800',
    iconColor: 'text-white',
  },
  {
    id: 'star',
    label: 'Критик',
    icon: 'star',
    gradient: 'from-amber-400 to-orange-700',
    iconColor: 'text-zinc-950',
  },
  {
    id: 'popcorn',
    label: 'Киноман',
    icon: 'popcorn',
    gradient: 'from-rose-500 to-red-800',
    iconColor: 'text-white',
  },
  {
    id: 'rocket',
    label: 'Фантаст',
    icon: 'rocket',
    gradient: 'from-cyan-500 to-slate-800',
    iconColor: 'text-white',
  },
  {
    id: 'sparkles',
    label: 'Аниме',
    icon: 'sparkles',
    gradient: 'from-emerald-500 to-teal-800',
    iconColor: 'text-white',
  },
  {
    id: 'glasses',
    label: 'Нуар',
    icon: 'glasses',
    gradient: 'from-zinc-600 to-zinc-900',
    iconColor: 'text-zinc-100',
  },
  {
    id: 'flame',
    label: 'Премьера',
    icon: 'flame',
    gradient: 'from-orange-500 to-red-700',
    iconColor: 'text-white',
  },
];

export function getAvatarPreset(avatarId?: string | null): AvatarPreset {
  return AVATAR_PRESETS.find((p) => p.id === avatarId) ?? AVATAR_PRESETS[0];
}
