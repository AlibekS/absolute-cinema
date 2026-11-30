import { useState } from 'react';
import {
  Clapperboard,
  Film,
  Flame,
  Glasses,
  Popcorn,
  Rocket,
  Sparkles,
  Star,
} from 'lucide-react';
import { getAvatarPreset, type AvatarIconKey } from '../config/avatars';

interface UserAvatarProps {
  avatarId?: string | null;
  avatarUrl?: string | null;
  displayName?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, { box: string; icon: string }> = {
  xs: { box: 'h-7 w-7 rounded-lg', icon: 'h-3.5 w-3.5' },
  sm: { box: 'h-9 w-9 rounded-xl', icon: 'h-4 w-4' },
  md: { box: 'h-12 w-12 rounded-2xl', icon: 'h-6 w-6' },
  lg: { box: 'h-16 w-16 rounded-2xl', icon: 'h-8 w-8' },
};

function renderAvatarIcon(icon: AvatarIconKey, className: string) {
  switch (icon) {
    case 'film':
      return <Film className={className} />;
    case 'star':
      return <Star className={`${className} fill-current`} />;
    case 'popcorn':
      return <Popcorn className={className} />;
    case 'rocket':
      return <Rocket className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'glasses':
      return <Glasses className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'clapper':
    default:
      return <Clapperboard className={className} />;
  }
}

function isSafeHttpsUrl(raw?: string | null): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function UserAvatar({
  avatarId,
  avatarUrl,
  displayName,
  size = 'sm',
  className = '',
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const preset = getAvatarPreset(avatarId === 'google' ? 'clapper' : avatarId);
  const { box, icon } = SIZE_CLASSES[size];

  const showGooglePhoto =
    avatarId === 'google' && isSafeHttpsUrl(avatarUrl) && !imgFailed;

  if (showGooglePhoto && avatarUrl) {
    return (
      <div
        className={`relative shrink-0 overflow-hidden border border-white/15 bg-[#141821] ${box} ${className}`}
      >
        <img
          src={avatarUrl}
          alt={displayName || 'Профиль'}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center border border-white/15 bg-gradient-to-br shadow-inner ${preset.gradient} ${preset.iconColor} ${box} ${className}`}
      aria-label={displayName || preset.label}
    >
      {renderAvatarIcon(preset.icon, icon)}
    </div>
  );
}
